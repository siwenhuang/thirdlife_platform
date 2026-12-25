import {randomBytes} from "node:crypto";
import type pg from "pg";
import {CourtError,courtProfile} from "./court-career.ts";

export const rankSchema=[
  `create table if not exists tl_court_rank(uid text primary key references tl_accounts(uid), points integer not null default 1000,
    wins integer not null default 0, losses integer not null default 0, delta integer not null default 0)`,
  `create table if not exists tl_court_games(gid text primary key, squad text not null, room text not null default '',
    expires bigint not null, outcome integer, finished bigint)`,
  `create table if not exists tl_court_queue(uid text primary key references tl_accounts(uid), ticket text unique not null,
    joined bigint not null, touched bigint not null, gid text, seat integer, used boolean not null default false, card text not null)`,
  "create index if not exists tl_court_queue_game on tl_court_queue(gid)"
];
const id=()=>randomBytes(24).toString("hex");
type Pool=Pick<pg.Pool,"connect"|"query">;
type Row={uid:string;points:number;joined:string};
function balance(rows:Row[]){
  const oldest=rows[0];
  const near=rows.slice(1).sort((a,b)=>Math.abs(a.points-oldest.points)-Math.abs(b.points-oldest.points)).slice(0,5);
  let best=Infinity, result:string[]=[];
  for(let i=0;i<4;i++)for(let j=i+1;j<5;j++){
    const a=[oldest,near[i],near[j]],b=near.filter(x=>!a.includes(x));
    const total=(team:Row[])=>team.reduce((sum,r)=>sum+r.points,0);
    const gap=Math.abs(total(a)-total(b));
    if(gap<best){best=gap;result=[...a,...b].map(x=>x.uid)}
  }
  return result;
}
function card(raw:string){
  const p=courtProfile(JSON.parse(raw));
  const lv=1+Math.min(19,Math.floor((p.games*60+p.wins*25+(p.games?40:0))/100));
  return [p.nick,p.number,p.role,p.hair,p.skill,p.mastery[p.skill],[lv,p.builds[p.role],p.paths[p.skill],p.kit]];
}
export function courtRank(db:Pool){
  async function atomic<T>(fn:(c:pg.PoolClient)=>Promise<T>){
    const c=await db.connect();
    try{
      await c.query("begin");
      await c.query("select pg_advisory_xact_lock(17489313,1)");
      const r=await fn(c);
      await c.query("commit");return r;
    }catch(err){await c.query("rollback");throw err}
    finally{c.release()}
  }
  async function summary(uid:string){
    const {rows:[r]}=await db.query("select points,wins,losses,delta from tl_court_rank where uid=$1",[uid]);
    return r??{points:1000,wins:0,losses:0,delta:0};
  }
  return {
    summary,
    async queue(uid:string,action:string,rev:number,now:number){
      if(!["join","poll","cancel"].includes(action))throw new CourtError("未知的配對操作");
      return atomic(async c=>{
        await c.query("delete from tl_court_queue where gid is null and touched<$1",[now-20000]);
        await c.query("delete from tl_court_queue where gid in (select gid from tl_court_games where finished is null and expires<$1)",[now]);
        if(action==="cancel"){
          await c.query("delete from tl_court_queue where uid=$1 and gid is null",[uid]);
        }
        if(action==="join"){
          const {rows:[p]}=await c.query("select rev,profile from tl_basketball_profiles where uid=$1",[uid]);
          if(!p||p.rev!==rev)throw new CourtError("請先載入最新的雲端球員",409);
          await c.query("insert into tl_court_rank(uid) values($1) on conflict(uid) do nothing",[uid]);
          await c.query("insert into tl_court_queue(uid,ticket,joined,touched,card) values($1,$2,$3,$3,$4) on conflict(uid) do nothing",
            [uid,id(),now,JSON.stringify(card(p.profile))]);
        }
        const {rows:[line]}=await c.query("update tl_court_queue set touched=$2 where uid=$1 returning gid",[uid,now]);
        if(!line)return {state:"idle"};
        const {rows:waiting}=await c.query<Row>(`select q.uid,q.joined,r.points from tl_court_queue q join tl_court_rank r on r.uid=q.uid
          join tl_accounts a on a.uid=q.uid where q.gid is null and not a.banned order by q.joined,q.uid limit 60`);
        if(!line.gid&&waiting.length>=6){
          const teams=balance(waiting),gid=id();
          await c.query("insert into tl_court_games(gid,squad,expires) values($1,$2,$3)",[gid,JSON.stringify(teams),now+90000]);
          for(let i=0;i<6;i++)await c.query("update tl_court_queue set gid=$2,seat=$3 where uid=$1",[teams[i],gid,i]);
        }
        const {rows:[match]}=await c.query(`select q.seat,q.ticket,q.used,g.room from tl_court_queue q
          join tl_court_games g on g.gid=q.gid where q.uid=$1`,[uid]);
        if(!match)return {state:"waiting",count:Math.min(5,waiting.length)};
        if(match.used)return {state:"active"};
        if(match.seat!==0&&!match.room)return {state:"forming",count:6};
        return {state:"ready",room:match.room,ticket:match.ticket};
      });
    },
    // Only the WebSocket gateway can consume an assignment. The client supplies no roster or result.
    async claim(ticket:string,room:string){
      if(!/^[a-f0-9]{48}$/.test(ticket))return null;
      const {rows:[row]}=await db.query(`update tl_court_queue q set used=true from tl_court_games g,tl_accounts a
        where q.gid=g.gid and q.uid=a.uid and not a.banned and q.ticket=$1 and not q.used and g.expires>$2
        and g.finished is null and g.room=$3 and ((q.seat=0 and $3='') or (q.seat>0 and $3<>''))
        returning q.gid,q.seat,q.card`,[ticket,Date.now(),room]);
      return row?[row.gid,row.seat,JSON.parse(row.card)]:null;
    },
    async publish(gid:string,room:string){
      const r=await db.query("update tl_court_games set room=$2 where gid=$1 and room='' and finished is null returning gid",[gid,room]);
      if(!r.rows.length)throw Error("assignment expired");
    },
    async event(gid:string,event:string,value:number){
      if(!/^[a-f0-9]{48}$/.test(gid)||!["play","win","quit","cancel"].includes(event)||!Number.isInteger(value)||value<0||value>5||event==="win"&&value>1)return;
      return atomic(async c=>{
        const {rows:[g]}=await c.query("select * from tl_court_games where gid=$1 and finished is null for update",[gid]);
        if(!g||Number(g.expires)<Date.now())return;
        if(event==="play"){
          await c.query("update tl_court_games set expires=$2,outcome=-1 where gid=$1",[gid,Date.now()+1200000]);return;
        }
        if(event!=="cancel"&&g.outcome!==-1)return;
        const ids:string[]=JSON.parse(g.squad);
        for(let i=0;i<6;i++){
          if(event==="cancel"||event==="quit"&&i!==value)continue;
          const won=event==="win"&&Math.floor(i/3)===value;
          await c.query(`update tl_court_rank set delta=greatest(-points,$2::int),points=greatest(0,points+$2::int),
            wins=wins+$3,losses=losses+$4 where uid=$1`,[ids[i],won?20:event==="quit"?-25:-20,+won,+!won]);
        }
        await c.query("update tl_court_games set outcome=$2,finished=$3 where gid=$1",[gid,event==="win"?value:event==="quit"?10+value:20,Date.now()]);
        await c.query("delete from tl_court_queue where gid=$1",[gid]);
      });
    }
  };
}
