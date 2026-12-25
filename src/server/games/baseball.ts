// 私人打擊賽。每房一列，使用版本號避免跨 Cloud Run 執行個體互相覆寫。
import {BallError,advance,control,firstDuel,useSkill,publicDuel,type Duel} from "./showdown.ts";
import {equipped,grade, pitches, type Usage, type Gear} from "./ball-skills.ts";
export {BallError};
import type pg from "pg";
import { createHash, randomInt, randomUUID } from "node:crypto";
import { checkNickname } from "../rules.ts";

type Card = { gear?:Gear; name: string; number: number; level: number; skills: number[] };
type Seat = Card & Usage & { uid?:string;delta?:number; played?:boolean;walks?:number; key: string; departed?: boolean; previous?: Usage & {played?:boolean;walks?:number;id:string; scores:(number|null)[]}; seat: number; ready: boolean; seen: number; scores: (number | null)[] };
type Pitch = { kind: number; x: number; y: number; start: number };
type Match = { duel?:Duel; id: string; pitches: Pitch[]; end: number };
type Room = { innings?:boolean;solo?:boolean; squad?:boolean;war?:string[];clubs?:string[];guild?:string;ranked?:boolean;recorded?:boolean;versus?:boolean; players: Seat[]; match: Match | null };
const expiry = 30 * 60_000;
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const cpuNames = ["阿岳","小晴","阿勇","小嵐","阿海","小夏"];
const free = (r: Room, side: number) => [0,1,2].map(j => side*3+j).find(n => !r.players.some(p=>p.seat===n));
const roll = () => Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join("");
const blank = (): (number|null)[] => Array(5).fill(null);
const finished = (r: Room, now: number) => !!r.match && now >= r.match.end;

function parseGear(g:any):Gear|undefined {
  if(g===undefined)return undefined; // 舊版球員卡
  const legal=(v:unknown,n:number)=>Number.isSafeInteger(v)&&Number(v)>=0&&Number(v)<n;
  const xp=(v:any,n:number)=>Array.isArray(v)&&v.length===n&&v.every(x=>legal(x,25));
  if(!g||!xp(g.px,9)||!xp(g.bx,3)||!legal(g.focus,9)||!legal(g.signature,9)||g.signature<6||
      !legal(g.bat,3)||typeof g.title!=="string"||g.title.length>8)throw new BallError("技能資料有誤");
  const {paths,stars,kit}=g;
  const levels=[...g.px,...g.bx];
  if(kit!==undefined&&(!Array.isArray(kit)||kit.length!==3||!kit.every(v=>legal(v,3)))||
     paths!==undefined&&(!Array.isArray(paths)||paths.length!==2||!paths.every(v=>legal(v,3)))||
     stars!==undefined&&(!Array.isArray(stars)||stars.length!==12||!stars.every((v,i)=>legal(v,4)&&(!v||levels[i]===24))))
    throw new BallError("技能路線或突破進度有誤");
  const title=checkNickname(g.title);
  if(g.title&&!title.ok)throw new BallError("必殺球名稱有誤");
  return {paths,stars,kit,px:g.px,bx:g.bx,focus:g.focus,signature:g.signature,title:title.ok?title.value:"",bat:g.bat};
}
export function card(b: any): Card {
  const nick = checkNickname(b?.name);
  if (!nick.ok) throw new BallError(nick.reason);
  const { number, level, skills } = b;
  if (!Number.isInteger(number) || number<0 || number>99 || !Number.isInteger(level) || level<1 || level>99 ||
      !Array.isArray(skills) || skills.length!==3 || skills.some(x=>!Number.isInteger(x)||x<0||x>5) ||
      skills.reduce((sum,x)=>sum+x,0)>level+2) throw new BallError("球員配點有誤，請重新分配");
  return {name:nick.value, number, level, skills,gear:parseGear(b.gear)};
}
function player(key:string, seat:number, data:unknown, now:number):Seat {
  return {...card(data),key,seat,ready:false,seen:now,scores:blank()};
}
function swing(p:Seat, m:Match, b:any, now:number) {
  const {n,x,y,t,strong} = b;
  if (m.id!==b.match || !Number.isInteger(n) || n<0 || n>=5 || ![x,y,t].every(Number.isFinite) ||
      Math.abs(x)>1 || Math.abs(y)>1 || typeof strong!=="boolean") throw new BallError("這一球已結束");
  if (p.scores[n]!==null) return false;
  const pitch=m.pitches[n], lag=now-pitch.start-t;
  if (now<pitch.start || t<0 || t>1400 || lag < -220 || lag > 1800 || now>=m.end) throw new BallError("出棒逾時，這球不計分");
  p.scores[n]=grade(equipped(p.skills,p.gear),pitch,{x,y,t,strong},0,useSkill(p,b.skill)).points;
  return true;
}
function kickoff(r:Room, now:number) {
  if(r.ranked){
    if(r.players.length!==6||new Set(r.players.map(p=>p.uid)).size!==6||r.players.some(p=>!p.uid||!p.gear))
      throw new BallError("排位需要六個不同的第三人生帳號與完整球員卡");
    // 排位只保留選項，避免匯入的養成數值左右排名。
    for(const p of r.players){
      p.skills=[3,3,3];p.level=7;
      p.gear={...p.gear!,quality:undefined,px:Array(9).fill(8),bx:Array(3).fill(8),stars:Array(12).fill(0)};
    }
    r.recorded=false;
  }
  if(!r.players.every(p=>p.ready)) throw new BallError("請等所有球員準備");
  for(let seat=0;seat<6;seat++){
    if(r.players.some(p=>p.seat===seat))continue;
    r.players.push({key:"",seat,name:cpuNames[seat],number:80+seat,level:1,skills:[1,1,1],seen:now,ready:true,
      scores:Array.from({length:5},()=>[0,0,0,100,100,100,200,200,500][randomInt(9)])});
  }
  if(r.versus){
    for(const p of r.players){p.scores=r.innings?[]:[null,null];p.walks=0;p.played=false}
    r.match={id:randomUUID(),pitches:[],duel:firstDuel(r.players,now,r.innings,r.solo),end:Number.MAX_SAFE_INTEGER};
    return;
  }
  const pitches=Array.from({length:5},(_,i)=>({kind:i?randomInt(3):0,x:i?randomInt(-77,78)/100:0,
    y:i?randomInt(-77,78)/100:0,start:now+6300+i*5200}));
  r.match={id:randomUUID(),pitches,end:pitches[4].start+3550};
}
function retire(r:Room,p:Seat){
  r.players=r.players.filter(q=>q!==p);
  // 結算後保留本局個人與團隊分數，真人順序決定新房主。
  if(r.match)r.players.push({...p,key:"",departed:true,previous:undefined});
}
function view(r:Room, code:string, key:string, rev:number, now:number) {
  const m=r.match;
  const duel=m?.duel?publicDuel(m.duel,r.players,now):undefined;
  if(duel?.field&&!duel.field.settled){
    const f=duel.field;
    const seat=r.players.find(q=>q.key===key)!.seat;
    duel.field=Math.floor(seat/3)===f.side?{...f,base:undefined}:{...f,extra:undefined};
  }
  return {code, rev, now, innings:!!r.innings,solo:!!r.solo, squad:!!r.squad,war:!!r.war,clubs:r.clubs,guild:!!r.guild, ranked:!!r.ranked, versus:!!r.versus,
    match:duel?{...m,duel}:m, finished:finished(r,now),
    players:r.players.map(({key:k,uid,seen,scores,previous,...p},i)=>({
      ...p,me:k===key,host:i===0,bot:!k&&!p.departed,previous:k===key?previous:undefined,online:!k||now-seen<32_000,
      scores:scores.map((v,j)=>!k && m && !m.duel && now<m.pitches[j].start+pitches[m.pitches[j].kind].ms?null:v)
    }))};
}
export function seatKey(secret:unknown){
  if(typeof secret!=="string"||!/^[0-9a-f]{48}$/.test(secret))throw new BallError("請重新開啟大廳",401);
  return createHash("sha256").update(secret).digest("hex");
}
export function practiceRoom(guild:string,uid:string,key:string,data:unknown,now:number,quality:number[]){
  const host=player(key,0,data,now);host.uid=uid;
  if(host.gear)host.gear.quality=quality;
  const room:Room={guild,versus:true,players:[host],match:null};
  return {code:roll(),body:JSON.stringify(room)};
}
export function makeAutoRoom(rows:{uid:string;seatkey:string;body:string}[],now:number,squad=false,war?:string[],clubs?:string[]){
  const players=rows.map((r,i)=>({...player(r.seatkey,squad?i:[0,3,4,1,2,5][i],JSON.parse(r.body),now),uid:r.uid,ready:true}));
  const room:Room={squad,war,clubs,ranked:true,versus:true,players,match:null};
  kickoff(room,now);
  room.match!.duel!.due+=5000;
  return {code:roll(),body:JSON.stringify(room)};
}
export function baseballRooms(db: Pick<pg.Pool,"query">) {
  // 比賽結束先寫入房間，再整場一次寫六筆。若執行個體中斷，下次請求可安全重試。
  async function record(r:Room,code:string){
    if(!r.ranked||r.recorded||!r.match)return;
    const total=[0,0];
    for(const p of r.players)for(const score of p.scores)total[p.seat<3?0:1]+=score??0;
    const args:(string|number|boolean|null)[]=[];
    const tuples=r.players.map(p=>{
      const side=p.seat<3?0:1,win=Math.sign(total[side]-total[1-side]);
      p.delta=win>0&&!p.played?0:win*20;
      const fields=[r.match!.id,p.uid!,p.delta,Number(win>0),Number(win<0),
        p.scores.filter(x=>x!==null&&x>0).length-(p.walks??0),p.scores.filter(x=>x===500).length,r.match!.end,!!p.played,r.war?.[side]??null];
      return "("+fields.map(x=>"$"+args.push(x)).join(",")+")";
    });
    await db.query("insert into tl_baseball_results (game,uid,delta,won,lost,hits,hr,ended,active,war_guild) values "+tuples.join(",")+" on conflict (game,uid) do nothing",args);
    if(r.war){
      const result=Math.sign(total[0]-total[1]);
      await db.query(`insert into tl_ball_wars(game,guild,ended,points,title) values ($1,$2,$3,$4,$7),($1,$5,$3,$6,$8)
        on conflict (game,guild) do nothing`,[r.match.id,r.war[0],r.match.end,result>0?3:result===0?1:0,r.war[1],result<0?3:result===0?1:0,r.clubs?.[0]??null,r.clubs?.[1]??null]);
    }
    if(r.squad)await db.query("update tl_baseball_line set room=null,ready=false,seen=$1 where room=$2",[r.match.end,code]);
    else await db.query("delete from tl_baseball_line where room=$1",[code]);
    r.recorded=true;
  }
  return async (secret:unknown, b:any, clock:()=>number,uid?:string,quality?:number[]) => {
    const key=seatKey(secret),op=b?.op;
    // 稀有度由會員獎勵帳本提供，房間不接受球員卡自行宣告的品階。
    const dress=<T extends Card>(p:T)=>{
      if(quality&&p.gear)p.gear.quality=quality;
      return p;
    };
    const now=clock();
    if(op==="create"){
      const ranked=b.ranked===true;
      if(ranked&&!uid)throw new BallError("排位請先登入第三人生",401);
      const r:Room={ranked,versus:ranked||b.versus===true,players:[{...dress(player(key,0,b.card,now)),uid:ranked?uid:undefined}],match:null};
      if(!ranked&&b.innings===true){
        r.innings=r.versus=true;
        if(b.solo===true){r.solo=r.players[0].ready=true;kickoff(r,now)}
      }
      await db.query("delete from tl_baseball_rooms where touched < $1",[now-expiry]);
      const recent=await db.query("select code from tl_baseball_rooms where creator=$1 and touched>$2 limit 8",[key,now-60000]);
      if(recent.rows.length>=8)throw new BallError("請稍後再開房",429);
      for(let i=0;i<4;i++){
        const code=roll();
        const insert=await db.query("insert into tl_baseball_rooms(code,creator,rev,touched,body) values ($1,$2,1,$3,$4) on conflict do nothing returning code",[code,key,now,JSON.stringify(r)]);
        if(insert.rows[0])return view(r,code,key,1,now);
      }
      throw new BallError("請再試一次",409);
    }
    const code=b?.code;
    if(typeof code!=="string"||!/^[A-Z2-9]{6}$/.test(code))throw new BallError("請輸入六碼房號");
    for(let attempt=0;attempt<10;attempt++){
      const {rows:[row]}=await db.query("select rev,body from tl_baseball_rooms where code=$1 and touched>$2",[code,now-expiry]);
      if(!row)throw new BallError("找不到房間，可能已過期",404);
      const r:Room=JSON.parse(row.body);
      if(r.ranked&&!uid)throw new BallError("排位請先登入第三人生",401);
      if(r.guild&&!uid)throw new BallError("球隊練習請先登入",401);
      if(r.guild&&["join","ready","start"].includes(op)){
        if(!uid||!(await db.query("select uid from tl_baseball_members where uid=$1 and code=$2",[uid,r.guild])).rows.length)
          throw new BallError("這是球隊練習房，請先加入球隊",403);
      }
      let dirty=false;
      if(r.ranked&&finished(r,now)&&!r.recorded){
        await record(r,code);dirty=true;
      }
      if(!r.match||finished(r,now)){
        for(const q of r.players){
          if(q.key&&q.key!==key&&now-q.seen>=65000){retire(r,q);dirty=true}
        }
      }
      let p=r.players.find(p=>p.key===key);
      if((r.ranked||r.guild)&&p&&p.uid!==uid)throw new BallError("請使用原本參賽的帳號",403);
      if(op==="join"&&!p){
        if((r.ranked||r.guild)&&r.players.some(q=>q.uid===uid))throw new BallError("同一帳號只能佔一個席位");
        if(r.match)throw new BallError("球賽已開始，請等房主重開");
        const side=r.versus?Number(r.players.filter(q=>q.seat<3).length>r.players.length/2):b.side===1?1:0;
        const seat=free(r,side)??free(r,1-side);
        if(seat===undefined)throw new BallError("六個位置都滿了");
        p=dress(player(key,seat,b.card,now));if(r.ranked||r.guild)p.uid=uid;r.players.push(p);dirty=true;
      }
      if(!p)throw new BallError("已離開球房，請重新加入",403);
      if(now-p.seen>=12000){p.seen=now;dirty=true}
      if(r.match?.duel)dirty=advance(r.match,r.players,now)||dirty;
      if(r.ranked&&finished(r,now)&&!r.recorded&&(op==="leave"||op==="again"))
        throw new BallError("正在結算排位，請稍後再試");
      if(op==="leave"){
        if(!r.solo&&r.match&&!finished(r,now))throw new BallError("比賽中請留在球場");
        retire(r,p);dirty=true;
      }else if(op==="start"||op==="again"){
        if(r.squad)throw new BallError("請回小隊重新配對");
        if(p!==r.players[0])throw new BallError("只有房主可以操作",403);
        if(op==="start"){
          if(r.match)throw new BallError("已經開賽");
          if(r.players.some(q=>now-q.seen>32000))throw new BallError("請等待離線球員重連或釋出席位");
          kickoff(r,now);
        }else{
          if(!r.match||!finished(r,now)||r.match.id!==b.match)throw new BallError("比賽尚未結束");
          r.players=r.players.filter(q=>q.key);
          for(const q of r.players){
            q.previous={id:r.match.id,scores:q.scores,walks:q.walks,played:q.played,gear:q.gear,thrown:q.thrown,activated:q.activated};
            delete q.delta;delete q.thrown;delete q.activated;delete q.played;q.walks=0;q.ready=false;q.scores=blank();
          }
          r.match=null;
          if(r.solo){p.ready=true;kickoff(r,now)}
        }
        dirty=true;
      }else if(r.match?.duel&&["cheer","throw","bat","strike","field"].includes(op)){
        dirty=control(r.match,r.players,p,b,now)||dirty;
      }else if(op==="swing"&&r.match&&!r.match.duel){
        dirty=swing(p,r.match,b,now)||dirty;
      }else if(op==="ready"||op==="switch"||op==="profile"){
        if(r.match)throw new BallError("已開賽，球員資料已鎖定");
        if(op==="switch"){
          const seat=free(r,p.seat<3?1:0);
          if(seat===undefined)throw new BallError("對面已經滿隊了");
          p.seat=seat;p.ready=false;
        }else if(op==="ready"){
          if(b.ready===true&&b.card?.gear)Object.assign(p,dress(card(b.card)));
          p.ready=b.ready===true;
        }
        else {Object.assign(p,dress(card(b.card)));p.ready=false}
        dirty=true;
      }else if(op!=="poll"&&op!=="join")throw new BallError("操作無效");
      if(!dirty)return view(r,code,key,row.rev,now);
      const saved=r.players.some(q=>q.key)?
        await db.query("update tl_baseball_rooms set rev=rev+1, body=$1,touched=$2 where code=$3 and rev=$4 returning rev",[JSON.stringify(r),now,code,row.rev]):
        await db.query("delete from tl_baseball_rooms where code=$1 and rev=$2 returning rev",[code,row.rev]);
      if(!saved.rows.length)continue;
      if(r.ranked&&finished(r,now)&&!r.recorded){
        await record(r,code);
        const marked=await db.query("update tl_baseball_rooms set rev=rev+1,body=$1 where code=$2 and rev=$3 returning rev",[JSON.stringify(r),code,row.rev+1]);
        if(!marked.rows.length)continue;
        return view(r,code,key,row.rev+2,now);
      }
      if(op==="leave")return {left:true};
      return view(r,code,key,row.rev+1,now);
    }
    throw new BallError("球房忙碌，請再試一次",409);
  };
}
