import type pg from "pg";
import {randomUUID} from "node:crypto";
import {BallError} from "./baseball.ts";
type DB=Pick<pg.Pool,"query">;

export const mailSchema=[
  "alter table tl_ball_friends add column if not exists channel text",
  "create unique index if not exists tl_ball_channel on tl_ball_friends(channel)",
  "create table if not exists tl_ball_mail(id bigserial primary key, channel text not null, author text not null references tl_accounts(uid), recipient text not null references tl_accounts(uid), stamp bigint not null, body text not null, nonce text not null, unread boolean not null default true, unique(author,nonce))",
  "create index if not exists tl_ball_mail_thread on tl_ball_mail(channel,id)",
  "create index if not exists tl_ball_mail_unread on tl_ball_mail(recipient,unread)",
  "create index if not exists tl_ball_mail_rate on tl_ball_mail(author,stamp)",
  "create table if not exists tl_ball_style(uid text primary key references tl_accounts(uid), item text not null)"
];
export const styles=[
  {id:"sun",icon:"☀",name:"夏日新秀",level:1,price:10},
  {id:"bolt",icon:"ϟ",name:"閃電快投",level:2,price:25},
  {id:"moon",icon:"☾",name:"夜場狙擊手",level:3,price:40},
  {id:"ace",icon:"♠",name:"王牌終結者",level:5,price:60},
  {id:"star",icon:"✪",name:"滿貫英雄",level:7,price:80},
  {id:"crown",icon:"♛",name:"傳奇隊魂",level:10,price:120}
];
export function badge(item:string){
  const style=styles.find(s=>s.id===item);
  return style?style.icon+" "+style.name:"";
}
export async function clubLevel(db:DB,code:string){
  const {rows:[r]}=await db.query("select count(*) as games,sum(points) as points from tl_ball_wars where guild=$1",[code]);
  const xp=Number(r.games)*20+Number(r.points??0)*10;
  return {xp,level:Math.min(10,1+Math.floor(xp/100))};
}
export async function shop(db:DB,uid:string,claimed:Set<string>){
  const row=uid?(await db.query("select item from tl_ball_style where uid=$1",[uid])).rows[0]:null;
  return styles.map(s=>({...s,owned:claimed.has("shop/"+s.id),equipped:row?.item===s.id}));
}
// 與裝備共用獎章帳本，呼叫端已在交易內鎖定會員。
export async function order(db:DB,uid:string,b:any,medals:number,claimed:Set<string>){
  const item=styles.find(s=>s.id===b.item);
  if(!item)throw new BallError("找不到商品");
  const key="shop/"+item.id;
  if(b.op==="buy"){
    const {rows:[member]}=await db.query("select code from tl_baseball_members where uid=$1",[uid]);
    if(!member)throw new BallError("請先加入公會");
    if(claimed.has(key))throw new BallError("已擁有此稱號",409);
    if((await clubLevel(db,member.code)).level<item.level)throw new BallError("公會等級不足");
    if(medals<item.price)throw new BallError("獎章不足");
    await db.query("insert into tl_baseball_prizes(uid,source,amount) values($1,$2,$3)",[uid,key,-item.price]);
  }else if(!claimed.has(key))throw new BallError("尚未擁有此稱號");
  await db.query("insert into tl_ball_style(uid,item) values($1,$2) on conflict(uid) do update set item=excluded.item",[uid,b.op==="hideStyle"?"":item.id]);
}

export async function unread(db:DB,uid:string){
  const {rows}=await db.query(`select a.nickname,count(*) as n from tl_ball_mail t
    join tl_ball_friends f on f.channel=t.channel join tl_accounts a on a.uid=t.author
    where t.recipient=$1 and t.unread=true and f.accepted=true and a.banned=false group by a.nickname`,[uid]);
  return rows.map(r=>({name:r.nickname,count:Number(r.n)}));
}
export async function mail(db:DB,uid:string,b:any,now:number){
  const {rows:[target]}=await db.query("select uid,nickname from tl_accounts where lower(nickname)=lower($1) and banned=false",[String(b.name??"").trim()]);
  if(!target||target.uid===uid)throw new BallError("僅能和雙向好友私訊",403);
  if(b.op==="dmSend")await db.query("select uid from tl_accounts where uid=$1 for update",[uid]);
  const {rows:[link]}=await db.query(`select * from tl_ball_friends where accepted=true and
    ((sender=$1 and recipient=$2) or (sender=$2 and recipient=$1)) for update`,[uid,target.uid]);
  if(!link)throw new BallError("僅能和雙向好友私訊",403);
  // 移除後即使重新加好友，也不會重新打開之前的對話。
  if(!link.channel){
    link.channel=randomUUID();
    await db.query("update tl_ball_friends set channel=$1 where sender=$2 and recipient=$3",[link.channel,link.sender,link.recipient]);
  }
  let delivery:string|undefined;
  if(b.op==="dmSend"){
    if(b.channel!==link.channel)throw new BallError("好友資料已變更，請重新開啟私訊",409);
    const body=typeof b.text==="string"?b.text.normalize("NFC").trim().replace(/\s+/gu," "):"";
    if(!body||[...body].length>200||/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(body))throw new BallError("請輸入 1～200 字訊息");
    if(typeof b.nonce!=="string"||!/^[a-f0-9]{24}$/.test(b.nonce))throw new BallError("請重新送出訊息");
    const {rows:[last]}=await db.query("select stamp,nonce from tl_ball_mail where author=$1 order by stamp desc limit 1",[uid]);
    if(last&&last.nonce!==b.nonce&&now-Number(last.stamp)<1500)throw new BallError("發言太快，請稍候",429);
    const added=await db.query("insert into tl_ball_mail(channel,author,recipient,stamp,body,nonce) values($1,$2,$3,$4,$5,$6) on conflict(author,nonce) do nothing returning id",[link.channel,uid,target.uid,now,body,b.nonce]);
    if(added.rowCount)delivery=target.uid;
  }
  const {rows}=await db.query(`select t.id,t.author,t.stamp,t.body,t.unread,a.nickname,s.item from tl_ball_mail t
    join tl_accounts a on a.uid=t.author left join tl_ball_style s on s.uid=t.author
    where t.channel=$1 order by t.id desc limit 50`,[link.channel]);
  if(rows.some(r=>r.unread&&r.author!==uid))await db.query("update tl_ball_mail set unread=false where channel=$1 and recipient=$2 and unread=true and id<=$3",[link.channel,uid,rows[0].id]);
  return {delivery,data:{channel:link.channel,messages:rows.reverse().map(r=>({id:String(r.id),time:Number(r.stamp),name:r.nickname,text:r.body,me:r.author===uid,badge:badge(r.item)}))}};
}
