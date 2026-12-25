import {mailSchema,mail,shop,clubLevel,order,unread} from "./ball-mail.ts";
import {pushSchema,pushSettings,deliver} from "./ball-push.ts";
import {socialSchema,heartbeat,guildChat,warRanks} from "./ball-social.ts";
import {squad,squadOps,squadSchema,lockLine} from "./ball-squad.ts";
import type pg from "pg";
import {randomBytes} from "node:crypto";
import {BallError, card, makeAutoRoom, practiceRoom, seatKey} from "./baseball.ts";
import {upgradeCosts, division} from "./ball-skills.ts";
import {checkNickname} from "../rules.ts";

type Pool=Pick<pg.Pool,"query"|"connect">;
type Db=Pick<pg.Pool,"query">;
export const leagueSchema=[
  "alter table tl_baseball_results add column if not exists ended bigint not null default 0",
  "alter table tl_baseball_results add column if not exists active boolean not null default false",
  "create index if not exists tl_baseball_season on tl_baseball_results(uid,ended)",
  "create table if not exists tl_baseball_prizes(uid text references tl_accounts(uid), source text, amount int not null, primary key(uid,source))",
  "create table if not exists tl_baseball_guilds(code text primary key, title text unique not null, captain text not null, room text)",
  "create table if not exists tl_baseball_members(uid text primary key references tl_accounts(uid), code text not null references tl_baseball_guilds(code), joined bigint not null)",
  "create index if not exists tl_baseball_team on tl_baseball_members(code)",
  "create table if not exists tl_baseball_gate(id int primary key)",
  "insert into tl_baseball_gate(id) values(1) on conflict do nothing",
  "create table if not exists tl_baseball_line(uid text primary key, seatkey text unique not null, body text not null, entered bigint not null, seen bigint not null, room text)",
  ...squadSchema,...socialSchema,...mailSchema,...pushSchema
];
async function transaction<T>(pool:Pool,run:(db:pg.PoolClient)=>Promise<T>){
  const db=await pool.connect();
  try{
    await db.query("begin");
    const result=await run(db);
    await db.query("commit");
    return result;
  }catch(err:any){
    await db.query("rollback");
    if(err.code==="23505")throw new BallError("資料已更新或名稱已使用，請重新整理",409);
    throw err;
  }finally{db.release()}
}
const offset=8*3600000;
function period(now:number){
  const date=new Date(now+offset),y=date.getUTCFullYear(),m=date.getUTCMonth();
  const day=date.toISOString().slice(0,10),start=Date.UTC(y,m,1)-offset,prev=Date.UTC(y,m-1,1)-offset;
  return {day,month:day.slice(0,7),start,prev,previous:new Date(prev+offset).toISOString().slice(0,7),midnight:Date.UTC(y,m,date.getUTCDate())-offset};
}
export async function inventory(db:Db,uid:string){
  const {rows}=await db.query("select source,amount from tl_baseball_prizes where uid=$1",[uid]);
  const quality=Array<number>(6).fill(0);
  let medals=0;
  const claimed=new Set<string>();
  for(const r of rows){
    medals+=r.amount;
    const parts=r.source.split("/");
    if(parts[0]==="gear")quality[Number(parts[1])]++;
    else claimed.add(r.source);
  }
  return {medals,quality,claimed};
}
async function progress(db:Db,uid:string,now:number){
  const {day,month,start,prev,previous,midnight}=period(now);
  const {rows}=!uid?{rows:[]}:await db.query("select won,hits,delta,ended,active,war_guild from tl_baseball_results where uid=$1 and ended >= $2 and ended <= $3",[uid,prev,now]);
  const current=rows.filter(r=>r.ended>=start),season=current.filter(r=>r.active);
  const daily=season.filter(r=>r.ended>=midnight),last=rows.filter(r=>r.ended<start);
  const sum=(list:any[],key:string)=>list.reduce((n,r)=>n+r[key],0);
  const {medals,quality,claimed}=uid?await inventory(db,uid):{medals:0,quality:Array(6).fill(0),claimed:new Set<string>()};
  const goal=(id:string,label:string,value:number,target:number,amount:number)=>({id,label,value,target,amount,claimed:claimed.has(id)});
  const missions=[
    goal(day+"/visit","每日報到",1,1,10),
    goal(day+"/play","參與並完成一場排位",daily.length,1,15),
    goal(day+"/hits","排位累積兩支安打",sum(daily,"hits"),2,20)
  ];
  const rewards=[
    goal(month+"/win","本季首勝",sum(season,"won"),1,30),
    goal(month+"/three","完成三場排位",season.length,3,40),
    goal(month+"/ten","完成十場排位",season.length,10,80)
  ];
  const rating=1000+sum(last,"delta");
  if(last.some(r=>r.active))rewards.push(goal(previous+"/final",previous+" 結算 · "+division(rating),1,1,
    rating>=1400?160:rating>=1250?120:rating>=1100?90:rating>=950?60:40));
  const wars=season.filter(r=>r.war_guild);
  const warRewards=[
    goal(month+"/war1","公會戰出賽一場",wars.length,1,20),
    goal(month+"/war3","公會戰累積三勝",sum(wars,"won"),3,60)
  ];
  const teams=new Set(last.filter(r=>r.active&&r.war_guild).map(r=>r.war_guild));
  if(teams.size){
    const ranks=await warRanks(db,prev,start);
    const i=ranks.findIndex(r=>teams.has(r.code));
    if(i>=0)warRewards.push(goal(previous+"/warFinal",previous+" · "+ranks[i].title+" 第 "+(i+1)+" 名",1,1,
      i===0?200:i<3?150:i<10?100:50));
  }
  return {shop:await shop(db,uid,claimed),day,month,medals,quality,missions,rewards,warRewards,games:season.length,wins:sum(season,"won"),rating:1000+sum(current,"delta")};
}
async function guild(db:Db,uid:string,now:number){
  const {rows:[team]}=await db.query("select g.code,g.title,g.captain from tl_baseball_guilds g join tl_baseball_members m on g.code=m.code where m.uid=$1",[uid]);
  if(!team)return null;
  const {rows}=await db.query(`select a.nickname, m.uid, m.joined, sum(r.won) as wins, sum(r.hits) as hits
    from tl_baseball_members m join tl_accounts a on a.uid=m.uid
    left join tl_baseball_results r on r.uid=m.uid and r.active=true and r.ended>=m.joined and r.ended >= $2
    where m.code=$1 group by a.nickname,m.uid,m.joined order by m.joined,m.uid`,[team.code,period(now).start]);
  return {...await clubLevel(db,team.code),code:team.code,title:team.title,members:rows.map(r=>({
    name:r.nickname,captain:r.uid===team.captain,me:r.uid===uid,wins:Number(r.wins||0),hits:Number(r.hits||0)
  }))};
}
async function practice(db:Db,uid:string,secret:unknown,b:any,now:number){
  const key=seatKey(secret);
  const {rows:[member]}=await db.query("select code from tl_baseball_members where uid=$1 for update",[uid]);
  if(!member)throw new BallError("請先加入一支球隊");
  const {rows:[team]}=await db.query("select * from tl_baseball_guilds where code=$1 for update",[member.code]);
  if(team.room){
    const {rows:[saved]}=await db.query("select body from tl_baseball_rooms where code=$1 and touched>$2",[team.room,now-1800000]);
    if(saved&&JSON.parse(saved.body).guild===team.code)return {code:team.room};
  }
  const {quality}=await inventory(db,uid);
  const {code,body}=practiceRoom(team.code,uid,key,b.card,now,quality);
  await db.query("insert into tl_baseball_rooms(code,creator,rev,touched,body) values($1,$2,1,$3,$4)",[code,key,now,body]);
  await db.query("update tl_baseball_guilds set room=$1 where code=$2",[code,team.code]);
  return {code};
}
async function membership(db:Db,uid:string,b:any,now:number){
  const {rows:[mine]}=await db.query("select code from tl_baseball_members where uid=$1",[uid]);
  if(b.op==="leave"){
    if(!mine||mine.code!==b.code)throw new BallError("球隊已變更，請重新整理");
    const {rows:[team]}=await db.query("select * from tl_baseball_guilds where code=$1 for update",[mine.code]);
    await db.query("delete from tl_baseball_members where uid=$1",[uid]);
    if(team.captain===uid){
      const {rows:[next]}=await db.query("select uid from tl_baseball_members where code=$1 order by joined,uid limit 1",[mine.code]);
      if(next)await db.query("update tl_baseball_guilds set captain=$1 where code=$2",[next.uid,mine.code]);
      else await db.query("delete from tl_baseball_guilds where code=$1",[mine.code]);
    }
    return;
  }
  if(mine)throw new BallError("每人限加入一支球隊");
  let code=String(b.code??"").trim().toUpperCase();
  if(b.op==="found"){
    const name=checkNickname(b.name);
    if(!name.ok)throw new BallError("隊名請使用 2～12 個中文字、英數或底線，避開保留名稱");
    code=randomBytes(4).toString("hex").toUpperCase();
    await db.query("insert into tl_baseball_guilds(code,title,captain) values($1,$2,$3)",[code,name.value,uid]);
  }else{
    const {rows}=await db.query("select code from tl_baseball_guilds where code=$1 for update",[code]);
    if(!rows.length)throw new BallError("找不到這個球隊邀請碼");
    const count=await db.query("select uid from tl_baseball_members where code=$1",[code]);
    if(count.rows.length>=30)throw new BallError("這支球隊已滿 30 人");
  }
  await db.query("insert into tl_baseball_members(uid,code,joined) values($1,$2,$3)",[uid,code,now]);
}

// 鎖定同一列，讓不同 Cloud Run 執行個體也只會為同一批六人建立一間房。
async function match(db:Db,uid:string,secret:unknown,b:any,now:number){
  const key=seatKey(secret);
  await lockLine(db,now);
  const {rows:[self]}=await db.query("select * from tl_baseball_line where uid=$1",[uid]);
  if(self?.squad)throw new BallError("請先離開三人小隊");
  if(self&&self.seatkey!==key)throw new BallError("此帳號已在其他分頁配對，請回原分頁或等候配對逾時",409);
  if(self?.room)return {code:self.room};
  if(b.op==="cancel"){
    await db.query("delete from tl_baseball_line where uid=$1",[uid]);return {cancelled:true};
  }
  if(!self){
    if(b.op!=="queue")return {expired:true};
    const c=card(b.card);
    if(!c.gear)throw new BallError("請先更新球員卡");
    await db.query("insert into tl_baseball_line(uid,seatkey,body,entered,seen) values($1,$2,$3,$4,$4)",[uid,key,JSON.stringify(c),now]);
  }else await db.query("update tl_baseball_line set seen=$1 where uid=$2",[now,uid]);
  const {rows}=await db.query(`select q.* from tl_baseball_line q join tl_accounts a on a.uid=q.uid
    where q.room is null and q.squad is null and a.banned=false order by q.entered,q.uid limit 6`);
  if(rows.length<6)return {waiting:rows.length,since:Number(self?.entered??now)};
  const rating=await db.query("select uid,sum(delta) as points from tl_baseball_results where uid in ($1,$2,$3,$4,$5,$6) group by uid",rows.map(r=>r.uid));
  const scores=new Map(rating.rows.map(r=>[r.uid,Number(r.points)]));
  rows.sort((a,b)=>(scores.get(b.uid)??0)-(scores.get(a.uid)??0));
  const {code,body}=makeAutoRoom(rows,now);
  await db.query("delete from tl_baseball_rooms where touched<$1",[now-1800000]);
  await db.query("insert into tl_baseball_rooms(code,creator,rev,touched,body) values($1,$2,1,$3,$4)",[code,rows[0].seatkey,now,body]);
  await db.query("update tl_baseball_line set room=$1, seen=$2 where uid in ($3,$4,$5,$6,$7,$8)",[code,now,...rows.map(r=>r.uid)]);
  return rows.some(r=>r.uid===uid)?{code}:{waiting:1,since:now};
}

export function ballLeague(pool:Pool){
  async function load(uid:string,now:number){
    const state=await progress(pool,uid,now);
    const wars=(await warRanks(pool,period(now).start,now+1)).slice(0,20).map(({code,...row})=>row);
    return {...state,wars,guild:uid?await guild(pool,uid,now):null};
  }
  async function act(uid:string,b:any,now:number,secret?:unknown){
    if(b?.op==="pulse")return {...await heartbeat(pool,uid,now,b.playing===true),unread:await unread(pool,uid)};
    if(b?.op==="pushTest")return pushSettings(pool,uid,b,now);
    if(["pushInfo","pushOn","pushOff"].includes(b?.op))return transaction(pool,db=>pushSettings(db,uid,b,now));
    if(b?.op==="dm"||b?.op==="dmSend"){
      const result=await transaction(pool,db=>mail(db,uid,b,now));
      if(result.delivery)await deliver(pool,result.delivery,"mail",now).catch(()=>0);
      return result.data;
    }
    if(b?.op==="chat"||b?.op==="say")return transaction(pool,db=>guildChat(db,uid,b,now));
    if(squadOps.includes(b?.op)){
      let recipient="";
      const result=await transaction(pool,db=>squad(db,uid,secret,b,now,target=>{recipient=target}));
      if(recipient)await deliver(pool,recipient,"invite",now).catch(()=>0);
      return result;
    }
    if(b?.op==="practice")return transaction(pool,db=>practice(db,uid,secret,b,now));
    if(["queue","check","cancel"].includes(b?.op))
      return transaction(pool,db=>match(db,uid,secret,b,now));
    await transaction(pool,async db=>{
      if(b?.op==="leave"){
        await lockLine(db,now);
        const active=await db.query("select s.id from tl_ball_squads s join tl_baseball_line q on q.squad=s.id where q.uid=$1 and s.guild is not null",[uid]);
        if(active.rows.length)throw new BallError("請先離開公會戰小隊");
      }
      await db.query("select uid from tl_accounts where uid=$1 for update",[uid]);
      if(["found","join","leave"].includes(b?.op))return membership(db,uid,b,now);
      if(["buy","wear","hideStyle"].includes(b?.op)){
        const {medals,claimed}=await inventory(db,uid);
        return order(db,uid,b,medals,claimed);
      }
      const info=await progress(db,uid,now);
      let amount:number,id:string;
      if(b?.op==="claim"){
        const task=[...info.missions,...info.rewards,...info.warRewards].find(t=>t.id===b.id);
        if(!task||task.value<task.target)throw new BallError("任務未完成或已過期");
        if(task.claimed)throw new BallError("已領取這份獎勵",409);
        amount=task.amount;id=task.id;
      }else if(b?.op==="upgrade"){
        const i=b.item;
        if(!Number.isInteger(i)||i<0||i>5||info.quality[i]!==b.from||b.from>=upgradeCosts.length)
          throw new BallError("請重新確認裝備等級");
        amount=-upgradeCosts[b.from];
        if(info.medals+amount<0)throw new BallError("獎章不足，請先完成任務");
        id="gear/"+i+"/"+b.from;
      }else throw new BallError("無效的聯盟操作");
      await db.query("insert into tl_baseball_prizes(uid,source,amount) values($1,$2,$3)",[uid,id,amount]);
    });
    return load(uid,now);
  }
  return {act,load,quality:async(uid:string)=>(await inventory(pool,uid)).quality};
}
