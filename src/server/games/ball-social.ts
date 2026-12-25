import {badge} from "./ball-mail.ts";
import type pg from "pg";
import {BallError} from "./baseball.ts";
type DB=Pick<pg.Pool,"query">;

export const socialSchema=[
  "create table if not exists tl_ball_presence(uid text primary key references tl_accounts(uid), seen bigint not null, playing boolean not null)",
  "alter table tl_ball_invites add column if not exists sent bigint not null default 0",
  "create index if not exists tl_ball_notify on tl_ball_invites(recipient,sent)",
  "create table if not exists tl_ball_chat(id bigserial primary key, guild text not null references tl_baseball_guilds(code) on delete cascade, author text not null references tl_accounts(uid), stamp bigint not null, body text not null, nonce text not null, unique(author,nonce))",
  "create index if not exists tl_ball_chat_feed on tl_ball_chat(guild,id)",
  "create index if not exists tl_ball_chat_limit on tl_ball_chat(author,stamp)",
  "alter table tl_baseball_results add column if not exists war_guild text",
  "alter table tl_ball_wars add column if not exists title text"
];

export async function invitations(db:DB,uid:string,now:number){
  const {rows}=await db.query(`select s.id,s.guild,a.nickname,i.sent from tl_ball_invites i
    join tl_ball_squads s on s.id=i.squad join tl_accounts a on a.uid=s.leader
    join tl_baseball_line q on q.uid=s.leader
    left join tl_baseball_members m on m.uid=i.recipient
    where i.recipient=$1 and i.sent>$2 and q.seen>$2 and q.squad=i.squad
    and q.room is null and s.queued is null and a.banned=false
    and (s.guild is null or s.guild=m.code) order by i.sent desc`,[uid,now-180000]);
  return rows.map(r=>({id:r.id,war:!!r.guild,name:r.nickname,sent:Number(r.sent)}));
}

export async function heartbeat(db:DB,uid:string,now:number,playing:boolean){
  await db.query(`insert into tl_ball_presence(uid,seen,playing) values($1,$2,$3)
    on conflict(uid) do update set seen=excluded.seen,playing=excluded.playing`,[uid,now,playing]);
  return {invites:playing?[]:await invitations(db,uid,now)};
}

export async function friends(db:DB,uid:string,now:number){
  const {rows}=await db.query(`select f.sender,f.recipient,f.accepted,a.nickname,p.seen,p.playing,q.room,q.squad,s.queued,q.seen as queued_at
    from tl_ball_friends f join tl_accounts a on a.uid=case when f.sender=$1 then f.recipient else f.sender end
    left join tl_ball_presence p on p.uid=a.uid left join tl_baseball_line q on q.uid=a.uid
    left join tl_ball_squads s on s.id=q.squad
    where (f.sender=$1 or f.recipient=$1) and a.banned=false order by a.nickname`,[uid]);
  return rows.map(r=>{
    if(!r.accepted)return {name:r.nickname,status:r.sender===uid?"sent":"received"};
    const presence=!r.seen||Number(r.seen)<now-30000?"offline":r.playing||r.room?"playing":
      r.queued||!r.squad&&r.queued_at&&Number(r.queued_at)>=now-18000?"searching":r.squad?"party":"online";
    return {name:r.nickname,status:"friend",presence};
  });
}

export async function guildChat(db:DB,uid:string,b:any,now:number){
  // 發言鎖定自己的會員列，避免多分頁同時送出，亦與退會互斥。
  const {rows:[m]}=await db.query("select code,joined from tl_baseball_members where uid=$1"+(b.op==="say"?" for update":""),[uid]);
  if(!m||m.code!==b.guild)throw new BallError("公會成員已變更，請重開聊天室",403);
  if(b.op==="say"){
    const body=typeof b.text==="string"?b.text.normalize("NFC").trim().replace(/\s+/gu," "):"";
    if(!body||[...body].length>140||/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(body))throw new BallError("請輸入 1～140 字的訊息");
    if(typeof b.nonce!=="string"||!/^[a-f0-9]{24}$/.test(b.nonce))throw new BallError("請重新送出訊息");
    const {rows:[last]}=await db.query("select stamp,nonce from tl_ball_chat where author=$1 order by stamp desc limit 1",[uid]);
    if(last&&last.nonce!==b.nonce&&now-Number(last.stamp)<2000)throw new BallError("發言間隔為 2 秒，請稍候",429);
    await db.query("insert into tl_ball_chat(guild,author,stamp,body,nonce) values($1,$2,$3,$4,$5) on conflict(author,nonce) do nothing",[m.code,uid,now,body,b.nonce]);
  }
  const {rows}=await db.query(`select c.id,c.stamp,c.body,c.author,a.nickname,s.item from tl_ball_chat c
    join tl_accounts a on a.uid=c.author join tl_baseball_members m on m.code=c.guild and m.uid=$1
    left join tl_ball_style s on s.uid=c.author where c.guild=$2 and c.stamp>=m.joined and a.banned=false order by c.id desc limit 50`,[uid,m.code]);
  return {messages:rows.reverse().map(r=>({id:String(r.id),time:Number(r.stamp),text:r.body,name:r.nickname,badge:badge(r.item),me:r.author===uid}))};
}

// 結算依出賽時的隊伍，轉隊或解散不會改變歷史名次。並列時依勝場與隊名排序。
export async function warRanks(db:DB,start:number,end:number){
  const {rows}=await db.query(`select w.guild,coalesce(max(w.title),max(g.title),'已解散球隊') as club_name,
    count(*) as games,sum(w.points) as score,sum(case when w.points=3 then 1 else 0 end) as wins
    from tl_ball_wars w left join tl_baseball_guilds g on g.code=w.guild
    where w.ended >= $1 and w.ended < $2 group by w.guild
    order by score desc,wins desc,club_name,w.guild`,[start,end]);
  return rows.map(r=>({code:r.guild,title:r.club_name,games:Number(r.games),wins:Number(r.wins),points:Number(r.score)}));
}
