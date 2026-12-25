import type pg from "pg";
import {randomBytes} from "node:crypto";
import {BallError,card,makeAutoRoom,seatKey} from "./baseball.ts";

type DB=Pick<pg.Pool,"query">;
export const squadSchema=[
  "alter table tl_baseball_line add column if not exists squad text",
  "alter table tl_baseball_line add column if not exists ready boolean not null default false",
  "create index if not exists tl_ball_roster on tl_baseball_line(squad)",
  "create table if not exists tl_ball_squads(id text primary key, leader text unique not null, guild text, queued bigint)",
  "create table if not exists tl_ball_invites(squad text references tl_ball_squads(id) on delete cascade, recipient text, primary key(squad,recipient))",
  "create table if not exists tl_ball_friends(sender text references tl_accounts(uid),recipient text references tl_accounts(uid),accepted boolean not null default false,primary key(sender,recipient))",
  "create index if not exists tl_ball_inbox on tl_ball_friends(recipient)",
  "create table if not exists tl_ball_wars(game text, guild text, ended bigint not null, points int not null, primary key(game,guild))",
  "create index if not exists tl_ball_season_wars on tl_ball_wars(ended)"
];

export async function warBoard(db:DB,start:number){
  const {rows}=await db.query(`select g.title, count(*) as games,sum(w.points) as score,
    sum(case when w.points=3 then 1 else 0 end) as wins
    from tl_ball_wars w join tl_baseball_guilds g on g.code=w.guild
    where w.ended >= $1 group by g.title order by score desc,wins desc,g.title limit 20`,[start]);
  return rows.map(r=>({title:r.title,games:Number(r.games),wins:Number(r.wins),points:Number(r.score)}));
}

async function disband(db:DB,id:string){
  await db.query("delete from tl_baseball_line where squad=$1",[id]);
  await db.query("delete from tl_ball_squads where id=$1",[id]);
}
async function reset(db:DB,id:string){
  await db.query("update tl_ball_squads set queued=null where id=$1",[id]);
  await db.query("update tl_baseball_line set ready=false where squad=$1",[id]);
}
// 單排與三排在同一個交易鎖內競爭唯一席位。失聯先取消準備，再釋出小隊席位。
export async function lockLine(db:DB,now:number){
  await db.query("select id from tl_baseball_gate where id=1 for update");
  await db.query("delete from tl_baseball_line where squad is null and ((room is null and seen<$1) or (room is not null and seen<$2))",[now-18000,now-1800000]);
  const {rows}=await db.query(`select q.uid,q.squad,q.seen,q.room,s.leader from tl_baseball_line q
    join tl_ball_squads s on s.id=q.squad where
    (q.room is null and ((q.ready=true and q.seen<$1) or q.seen<$2)) or (q.room is not null and q.seen<$3)`,[now-18000,now-180000,now-1800000]);
  for(const r of rows){
    if(r.room||r.leader===r.uid&&r.seen<now-180000)await disband(db,r.squad);
    else{
      await reset(db,r.squad);
      if(r.seen<now-180000)await db.query("delete from tl_baseball_line where uid=$1",[r.uid]);
    }
  }
}

async function contacts(db:DB,uid:string){
  const {rows}=await db.query(`select f.sender,f.recipient,f.accepted,a.nickname from tl_ball_friends f
    join tl_accounts a on a.uid=case when f.sender=$1 then f.recipient else f.sender end
    where (f.sender=$1 or f.recipient=$1) and a.banned=false order by a.nickname`,[uid]);
  return rows.map(r=>({name:r.nickname,status:r.accepted?"friend":r.sender===uid?"sent":"received"}));
}
async function contact(db:DB,uid:string,b:any,mine:any){
  const {rows:[other]}=await db.query("select uid from tl_accounts where lower(nickname)=lower($1) and banned=false",[String(b.name??"").trim().normalize("NFC")]);
  if(!other||uid===other.uid)throw new BallError("請輸入其他會員的完整平台暱稱");
  const pair=[uid,other.uid];
  const {rows:[link]}=await db.query("select * from tl_ball_friends where (sender=$1 and recipient=$2) or (sender=$2 and recipient=$1)",pair);
  if(b.op==="invite"){
    if(!mine||mine.leader!==uid||mine.queued||mine.room)throw new BallError("請由小隊長在配對前邀請");
    const {rows:[peer]}=await db.query("select code from tl_baseball_members where uid=$1",[other.uid]);
    if(mine.guild?peer?.code!==mine.guild:!link?.accepted)throw new BallError(mine.guild?"只能邀請同公會成員":"請先成為好友");
    const members=await roster(db,mine.squad);
    if(members.length>=3||members.some(r=>r.uid===other.uid))throw new BallError("已在隊內或小隊已滿");
    await db.query("insert into tl_ball_invites(squad,recipient) values($1,$2) on conflict do nothing",[mine.squad,other.uid]);
  }else if(b.op==="request"){
    if(link)throw new BallError("已是好友或已有邀請");
    for(const id of pair){
      const list=await db.query("select sender from tl_ball_friends where sender=$1 or recipient=$1 limit 100",[id]);
      if(list.rows.length>=100)throw new BallError("好友與申請已達上限 100 人");
    }
    await db.query("insert into tl_ball_friends(sender,recipient) values($1,$2)",pair);
  }else if(b.op==="accept"){
    if(!link||link.recipient!==uid||link.accepted)throw new BallError("沒有待接受的好友邀請");
    await db.query("update tl_ball_friends set accepted=true where sender=$2 and recipient=$1",pair);
  }else{
    if(!link)throw new BallError("好友名單已更新");
    await db.query("delete from tl_ball_friends where sender=$1 and recipient=$2",[link.sender,link.recipient]);
    await db.query("delete from tl_ball_invites where (recipient=$1 and squad in (select id from tl_ball_squads where leader=$2)) or (recipient=$2 and squad in (select id from tl_ball_squads where leader=$1))",pair);
  }
}
async function roster(db:DB,id:string){
  return (await db.query(`select q.*,a.nickname,a.banned,m.code as membership from tl_baseball_line q
    join tl_accounts a on a.uid=q.uid left join tl_baseball_members m on m.uid=q.uid
    where q.squad=$1 order by q.entered,q.uid`,[id])).rows;
}
async function current(db:DB,uid:string){
  return (await db.query(`select q.*,s.leader,s.guild,s.queued from tl_baseball_line q
    left join tl_ball_squads s on q.squad=s.id where q.uid=$1`,[uid])).rows[0];
}
function eligible(players:any[],guild:string|null,now:number){
  return players.length===3&&players.every(p=>p.ready&&!p.room&&!p.banned&&p.seen>=now-18000&&(!guild||guild===p.membership));
}
async function pairTeams(db:DB,mine:any,now:number){
  const team=await roster(db,mine.squad);
  if(!eligible(team,mine.guild,now))throw new BallError("請等三名符合資格的隊員在線並準備完成");
  const {rows}=await db.query(`select * from tl_ball_squads where queued is not null and id<>$1 and `+
    (mine.guild?"guild is not null and guild<>$2":"guild is null")+" order by queued,id",mine.guild?[mine.squad,mine.guild]:[mine.squad]);
  for(const other of rows){
    const rivals=await roster(db,other.id);
    if(!eligible(rivals,other.guild,now)){await reset(db,other.id);continue}
    const war=mine.guild?[other.guild,mine.guild]:undefined;
    const titles=war?(await db.query("select code,title from tl_baseball_guilds where code in ($1,$2)",war)).rows:[];
    const names=war?.map(code=>titles.find(t=>t.code===code).title);
    const {code,body}=makeAutoRoom([...rivals,...team],now,true,war,names);
    await db.query("delete from tl_baseball_rooms where touched<$1",[now-1800000]);
    await db.query("insert into tl_baseball_rooms(code,creator,rev,touched,body) values($1,$2,1,$3,$4)",[code,rivals[0].seatkey,now,body]);
    await db.query("update tl_baseball_line set room=$1,seen=$2,ready=false where squad in ($3,$4)",[code,now,mine.squad,other.id]);
    await db.query("update tl_ball_squads set queued=null where id in ($1,$2)",[mine.squad,other.id]);
    await db.query("delete from tl_ball_invites where squad in ($1,$2)",[mine.squad,other.id]);
    return;
  }
  await db.query("update tl_ball_squads set queued=$1 where id=$2",[now,mine.squad]);
}

export const squadOps=["squad","form","enter","exit","prepare","search","stop","invite","decline","request","accept","remove"];
export async function squad(db:DB,uid:string,secret:unknown,b:any,now:number){
  const key=seatKey(secret);
  // 閒置頁輪詢不佔用全平台配對鎖。需要清掉逾時席位時才重新讀取並鎖定。
  let mine=b.op==="squad"?await current(db,uid):null;
  const expired=mine?.squad&&!mine.room&&(await roster(db,mine.squad)).some(p=>
    p.seen<now-180000||(p.ready&&p.seen<now-18000));
  if(b.op!=="squad"||expired||mine&&(!mine.squad||mine.room&&mine.seen<now-1800000)){
    await lockLine(db,now);
    mine=await current(db,uid);
  }
  if(mine&&!mine.squad)throw new BallError("請先結束單人配對");
  if(mine&&mine.seatkey!==key)throw new BallError("已在其他分頁組隊，請回原分頁或等待席位釋出",409);
  if(mine?.room)return {code:mine.room};
  const {rows:[club]}=await db.query("select g.code,g.title from tl_baseball_members m join tl_baseball_guilds g on g.code=m.code where m.uid=$1",[uid]);
  if(["request","accept","remove","invite"].includes(b.op))await contact(db,uid,b,mine);
  else if(b.op==="decline")await db.query("delete from tl_ball_invites where squad=$1 and recipient=$2",[b.id,uid]);
  else if(b.op==="form"||b.op==="enter"){
    if(mine)throw new BallError("請先退出目前的小隊");
    let id=String(b.id??"").trim().toUpperCase();
    const profile=card(b.card);
    if(!profile.gear)throw new BallError("請先更新球員卡");
    if(b.op==="form"){
      if(b.war&&!club)throw new BallError("公會戰需要先加入球隊公會");
      id=randomBytes(4).toString("hex").toUpperCase();
      await db.query("insert into tl_ball_squads(id,leader,guild) values($1,$2,$3)",[id,uid,b.war?club.code:null]);
    }else{
      const {rows:[s]}=await db.query("select * from tl_ball_squads where id=$1",[id]);
      if(!s)throw new BallError("小隊不存在或已解散");
      if(s.guild&&s.guild!==club?.code)throw new BallError("公會戰限同公會隊員");
      if((await roster(db,id)).length>=3)throw new BallError("小隊已滿");
      await reset(db,id);
    }
    await db.query("insert into tl_baseball_line(uid,seatkey,body,entered,seen,squad) values($1,$2,$3,$4,$4,$5)",[uid,key,JSON.stringify(profile),now,id]);
    await db.query("delete from tl_ball_invites where recipient=$1",[uid]);
  }else if(b.op!=="squad"){
    if(!mine||mine.squad!==b.id)throw new BallError("小隊已變更，請重新確認");
    if(b.op==="exit"){
      if(mine.leader===uid)await disband(db,mine.squad);
      else{
        await reset(db,mine.squad);
        await db.query("delete from tl_baseball_line where uid=$1",[uid]);
      }
    }else if(b.op==="prepare"){
      if(b.ready===true){
        if((await roster(db,mine.squad)).length!==3)throw new BallError("請等三人到齊");
        const profile=card(b.card);
        if(!profile.gear)throw new BallError("請先更新球員卡");
        await db.query("update tl_baseball_line set ready=true,body=$1,seen=$2 where uid=$3",[JSON.stringify(profile),now,uid]);
      }else await reset(db,mine.squad);
    }else if(b.op==="stop")await reset(db,mine.squad);
    else if(b.op==="search"){
      if(mine.leader!==uid||mine.queued)throw new BallError("請由小隊長開始配對");
      await pairTeams(db,mine,now);
    }
  }
  if(b.op!=="squad")mine=await current(db,uid);
  if(mine?.room)return {code:mine.room};
  let party=null;
  if(mine){
    const touched=await db.query("update tl_baseball_line set seen=$1 where uid=$2 and squad=$3 and seatkey=$4 returning room",[now,uid,mine.squad,key]);
    if(touched.rows[0]?.room)return {code:touched.rows[0].room};
    if(!touched.rows.length)throw new BallError("小隊已變更，重新整理中",409);
    if(b.op==="squad")mine=await current(db,uid);
    const players=await roster(db,mine.squad);
    party={id:mine.squad,war:!!mine.guild,leader:mine.leader===uid,queued:!!mine.queued,
      players:players.map(p=>({name:p.nickname,me:p.uid===uid,leader:p.uid===mine.leader,ready:p.ready,online:p.seen>=now-18000}))};
  }
  const invitations=await db.query(`select s.id,s.guild,a.nickname from tl_ball_invites i
    join tl_ball_squads s on i.squad=s.id join tl_accounts a on a.uid=s.leader where i.recipient=$1`,[uid]);
  const peers=club?await db.query("select a.nickname from tl_baseball_members m join tl_accounts a on a.uid=m.uid where m.code=$1 and m.uid<>$2 and a.banned=false order by a.nickname",[club.code,uid]):{rows:[]};
  const invited=party?.leader?(await db.query("select a.nickname from tl_ball_invites i join tl_accounts a on i.recipient=a.uid where i.squad=$1",[party.id])).rows:[];
  return {party,club:club?.title,peers:peers.rows.map(r=>r.nickname),friends:await contacts(db,uid),sent:invited.map(r=>r.nickname),
    invites:invitations.rows.map(r=>({id:r.id,war:!!r.guild,name:r.nickname}))};
}
