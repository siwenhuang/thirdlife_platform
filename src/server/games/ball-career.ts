import type pg from "pg";
import { BallError, card } from "./baseball.ts";

// 自訂球員卡與排位紀錄分表。匯入與存檔都不能設定排位分或排位戰績。
export const careerSchema = [
  `create table if not exists tl_baseball_profiles (
    uid text primary key references tl_accounts(uid), rev integer not null, profile text not null, saved bigint not null)`,
  `create table if not exists tl_baseball_results (
    game text not null, uid text not null references tl_accounts(uid), delta integer not null,
    won integer not null, lost integer not null, hits integer not null, hr integer not null,
    primary key(game,uid))`,
  "create index if not exists tl_baseball_by_player on tl_baseball_results(uid)"
];

function profile(raw:any) {
  const values=[raw?.xp,raw?.games,raw?.hits,raw?.hr];
  if(!values.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1e8)||raw.hr>raw.hits||
     !Array.isArray(raw.awards)||raw.awards.length>24||!raw.awards.every((x:unknown)=>typeof x==="string"&&/^[\w-]{1,64}$/.test(x)))
    throw new BallError("球員經驗或戰績資料有誤");
  const {name,number,skills,gear}=card({...raw,level:Math.min(99,1+Math.floor(raw.xp/100))});
  if(!gear)throw new BallError("請更新球員卡");
  return {name,number,skills,gear,xp:raw.xp,games:raw.games,hits:raw.hits,hr:raw.hr,awards:raw.awards};
}

export function ballCareer(db:Pick<pg.Pool,"query">){
  const stats=`select a.nickname as nickname, sum(r.delta) as points, count(*) as games,
    sum(r.won) as wins, sum(r.lost) as losses, sum(r.hits) as hits, sum(r.hr) as hr
    from tl_baseball_results r join tl_accounts a on a.uid=r.uid where a.banned=false`;
  const row=(r:any)=>({
    nickname:r.nickname,rating:1000+Number(r.points),games:Number(r.games),wins:Number(r.wins),
    losses:Number(r.losses),draws:Number(r.games)-Number(r.wins)-Number(r.losses),hits:Number(r.hits),hr:Number(r.hr)
  });
  return {
    async leaderboard(sort:string){
      const order=sort==="hr"?"hr desc,":sort==="hits"?"hits desc,":sort==="wins"?"wins desc,":"";
      const {rows}=await db.query(stats+" group by a.uid,a.nickname order by "+order+"points desc, games desc, a.nickname asc limit 50");
      return rows.map(row);
    },
    async load(uid:string,nickname:string){
      const {rows:[p]}=await db.query("select * from tl_baseball_profiles where uid=$1",[uid]);
      const {rows:[r]}=await db.query(stats+" and r.uid=$1 group by a.uid,a.nickname",[uid]);
      return {uid,nickname,rev:p?.rev??0,profile:p?JSON.parse(p.profile):null,saved:Number(p?.saved??0),
        record:row(r??{nickname,points:0,games:0,wins:0,losses:0,hits:0,hr:0})};
    },
    async save(uid:string,b:any,now:number){
      if(b?.owner!==uid)throw new BallError("登入帳號已變更，請重新載入",403);
      if(!Number.isSafeInteger(b.rev)||b.rev<0)throw new BallError("請先載入雲端球員");
      const data=JSON.stringify(profile(b.profile));
      const {rows}=b.rev===0
        ? await db.query("insert into tl_baseball_profiles(uid,rev,profile,saved) values ($1,1,$2,$3) returning rev",[uid,data,now]).catch(err=>{if(err.code==="23505")return {rows:[]};throw err})
        : await db.query("update tl_baseball_profiles set rev=rev+1,profile=$2,saved=$3 where uid=$1 and rev=$4 returning rev",[uid,data,now,b.rev]);
      if(!rows.length)throw new BallError("另一台裝置已更新，請選擇要保留的球員",409);
      return {rev:rows[0].rev,saved:now};
    }
  };
}
