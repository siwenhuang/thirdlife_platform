import type pg from "pg";
import webpush from "web-push";
import {BallError} from "./baseball.ts";
type DB=Pick<pg.Pool,"query">;
type Kind="invite"|"mail"|"test";
export const pushSchema=[
  "create table if not exists tl_ball_vapid(id integer primary key, pub text not null, priv text not null)",
  "create table if not exists tl_ball_devices(endpoint text primary key, uid text references tl_accounts(uid), auth text not null, p256dh text not null, touched bigint not null, lastmail bigint not null default 0, lastinvite bigint not null default 0, lasttest bigint not null default 0)",
  "create index if not exists tl_ball_devices_owner on tl_ball_devices(uid)"
];
// 多個 Cloud Run 執行個體共用一組 VAPID 金鑰，前端只取得公開金鑰。
async function keys(db:DB){
  let row=(await db.query("select pub,priv from tl_ball_vapid where id=1")).rows[0];
  if(!row){
    const pair=webpush.generateVAPIDKeys();
    await db.query("insert into tl_ball_vapid(id,pub,priv) values(1,$1,$2) on conflict do nothing",[pair.publicKey,pair.privateKey]);
    row=(await db.query("select pub,priv from tl_ball_vapid where id=1")).rows[0];
  }
  return {publicKey:row.pub,privateKey:row.priv,subject:"https://thirdlifegame.app"};
}
function validEndpoint(value:unknown):value is string{
  if(typeof value!=="string"||value.length>1500||!value.startsWith("https://"))return false;
  try{
    const u=new URL(value);
    if(u.username||u.password||u.hash||u.port||u.href!==value||u.pathname.length<3)return false;
    return u.hostname==="fcm.googleapis.com"&&u.pathname.startsWith("/fcm/")||
      u.hostname==="updates.push.services.mozilla.com"&&u.pathname.startsWith("/wpush/")||
      /^([a-z0-9-]+\.)+push\.apple\.com$/.test(u.hostname)||
      /^([a-z0-9-]+\.)+notify\.windows\.com$/.test(u.hostname);
  }catch{return false}
}
export async function pushSettings(db:DB,uid:string,b:any,now:number){
  const {endpoint,auth,p256dh}=b;
  if(b.op==="pushInfo"){
    const k=await keys(db);
    const enabled=validEndpoint(endpoint)&&(await db.query("select uid from tl_ball_devices where endpoint=$1 and uid=$2",[endpoint,uid])).rows.length>0;
    return {key:k.publicKey,enabled};
  }
  if(!validEndpoint(endpoint))throw new BallError("此裝置的推播服務尚未支援");
  if(b.op==="pushOff"){
    await db.query("delete from tl_ball_devices where uid=$1 and endpoint=$2",[uid,endpoint]);
    return {enabled:false};
  }
  if(b.op==="pushTest"){
    const sent=await deliver(db,uid,"test",now,endpoint);
    if(!sent)throw new BallError("未送達推播服務，請稍候 15 秒再試或重新開啟通知");
    return {sent:true};
  }
  if(typeof auth!=="string"||typeof p256dh!=="string"||!/^[\w-]{22}$/.test(auth)||!/^[\w-]{87}$/.test(p256dh))
    throw new BallError("裝置訂閱資料不完整");
  try{webpush.generateRequestDetails({endpoint,keys:{auth,p256dh}},"{}",{vapidDetails:await keys(db)})}
  catch{throw new BallError("請重新訂閱推播")}
  await db.query("select uid from tl_accounts where uid=$1 for update",[uid]);
  const count=await db.query("select endpoint from tl_ball_devices where uid=$1 and endpoint<>$2 limit 6",[uid,endpoint]);
  if(count.rows.length>=6)throw new BallError("最多可啟用六台裝置");
  await db.query(`insert into tl_ball_devices(uid,endpoint,auth,p256dh,touched) values($1,$2,$3,$4,$5)
    on conflict(endpoint) do update set uid=excluded.uid,auth=excluded.auth,p256dh=excluded.p256dh,touched=excluded.touched`,[uid,endpoint,auth,p256dh,now]);
  return {enabled:true};
}
// 只在原交易成功後投遞。通知不含暱稱、私訊內容、帳號或房號。
export async function deliver(db:DB,uid:string,kind:Kind,now:number,endpoint?:string,send=webpush.sendNotification){
  const column=kind==="mail"?"lastmail":kind==="invite"?"lastinvite":"lasttest";
  const {rows}=await db.query(`update tl_ball_devices set ${column}=$1 where uid=$2 and ${column}<$3`+
    (endpoint?" and endpoint=$4":"")+" returning endpoint,p256dh,auth", [now,uid,now-15000,...(endpoint?[endpoint]:[])]);
  if(!rows.length)return 0;
  const vapidDetails=await keys(db);
  const results=await Promise.allSettled(rows.map(async r=>{
    if(!validEndpoint(r.endpoint))return false;
    try{
      await send({endpoint:r.endpoint,keys:{auth:r.auth,p256dh:r.p256dh}},JSON.stringify({kind}),
        {TTL:kind==="invite"?180:600,urgency:"high",timeout:3500,vapidDetails,topic:"baseball-"+kind});
      return true;
    }catch(e:any){
      if(e.statusCode===410||e.statusCode===404)await db.query("delete from tl_ball_devices where uid=$1 and endpoint=$2 and auth=$3",[uid,r.endpoint,r.auth]);
      return false;
    }
  }));
  return results.filter(x=>x.status==="fulfilled"&&x.value).length;
}
