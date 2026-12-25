import {newDb} from "pg-mem";
import {test} from "node:test";
import assert from "node:assert/strict";
import {createStore} from "./store.ts";
import {equipped,pitchStats} from "./games/ball-skills.ts";
const now=Date.UTC(2026,11,31,15,59,59);
const key=(i:number)=>String(i).padStart(48,"0");
const gear={kit:[1,1,2],px:Array(9).fill(24),bx:[24,24,24],title:"星光",focus:7,signature:7,bat:1,quality:Array(6).fill(3)};
const card={gear,name:"球員小林",skills:[5,4,2],level:10,number:23};
async function setup(){
  const {Pool}=newDb().adapters.createPg();
  const pool=new Pool(),store=createStore(pool as any);
  await store.init();
  for(let i=1;i<=7;i++)await store.createAccount("id"+i,"","球員"+i,now);
  const act=(i:number,op:string,more:any={},at=now)=>store.ballLeague.act("id"+i,{op,...more},at,key(i)) as Promise<any>;
  const load=(i:number,at=now)=>store.ballLeague.load("id"+i,at);
  const log=(i:number,time:number,active=true)=>pool.query("insert into tl_baseball_results(game,uid,delta,won,lost,hits,hr,ended,active) values($1,$2,20,1,0,2,1,$3,$4)",["test"+time,"id"+i,time,active]);
  return {store,act,load,log};
}
test("每日與月賽依台灣午夜重置，限參賽戰績、可領上季結算，獎章不可重領或超支",async()=>{
  const {act,load,log}=await setup();
  const before=await load(1);
  assert.equal(before.day,"2026-12-31");
  await assert.rejects(act(1,"claim",{id:before.missions[1].id}),/未完成/);
  const id=before.missions[0].id;
  const res=await Promise.allSettled([act(1,"claim",{id,amount:999}),act(1,"claim",{id})]);
  assert.equal(res.filter(x=>x.status==="fulfilled").length,1);
  assert.equal((await load(1)).medals,10);
  await act(1,"upgrade",{item:0,from:0});
  await assert.rejects(act(1,"upgrade",{item:0,from:0}),/確認/);
  await assert.rejects(act(1,"upgrade",{item:1,from:0}),/不足/);
  assert.deepEqual((await load(1)).quality,[1,0,0,0,0,0]);
  await log(1,now-1,false);await log(1,now);
  const current=await load(1);
  assert.equal(current.games,1);assert.equal(current.missions[2].value,2);
  await act(1,"claim",{id:current.rewards[0].id});
  const next=await load(1,now+1000);
  assert.equal(next.month,"2027-01");assert.equal(next.games,0);assert.equal(next.missions[1].value,0);
  assert.equal(next.missions[0].claimed,false);
  await assert.rejects(act(1,"claim",{id},now+1000),/過期/);
  const final=next.rewards.at(-1)!;
  assert.match(final.label,/結算/);
  assert.equal((await act(1,"claim",{id:final.id},now+1000)).medals,90);
  assert.equal((await load(2)).medals,0);
});
test("球隊邀請、重複入隊、隊長移交與最後一人離開，貢獻從加入後計算",async()=>{
  const {act,load,log}=await setup();
  await assert.rejects(act(1,"found",{name:"<script>"}),/隊名/);
  const {guild}=await act(1,"found",{name:"海風隊"});
  const code=guild.code;
  await log(2,now-20);
  await act(2,"join",{code},now+10);
  await assert.rejects(act(2,"found",{name:"高手隊"}),/限加入/);
  await log(2,now+12);
  const info=await load(2,now+20);
  assert.equal(info.guild?.members.length,2);assert.equal(info.guild?.members[1].hits,2);
  assert.ok(!JSON.stringify(info).includes("id2"));
  await act(1,"leave",{code});
  assert.equal((await load(2)).guild?.members[0].captain,true);
  await act(2,"leave",{code});await assert.rejects(act(3,"join",{code}),/找不到/);
});
test("配對取消、逾時、同帳號限一席，六個會員共用一間已開賽的排位房",async()=>{
  const {act,store,log}=await setup();
  assert.equal((await act(1,"queue",{card})).waiting,1);
  assert.equal((await act(1,"cancel")).cancelled,true);
  assert.equal((await act(1,"check")).expired,true);
  await act(7,"queue",{card});
  assert.equal((await act(7,"check",{},now+19000)).expired,true);
  await log(1,now);
  for(let i=1;i<=5;i++)assert.equal((await act(i,"queue",{card})).waiting,i);
  await assert.rejects(store.ballLeague.act("id1",{op:"queue",card},now,key(7)),/分頁/);
  const {code}=await act(6,"queue",{card});
  assert.match(code,/^[A-Z2-9]{6}$/);
  const ids=new Set();
  for(let i=1;i<=6;i++){
    assert.equal((await act(i,"check")).code,code);
    const r=await store.baseball(key(i),{op:"join",code},()=>now,"id"+i) as any;
    assert.ok(r.ranked);assert.equal(r.players.filter((p:any)=>p.bot).length,0);
    assert.equal(r.players[0].gear.quality,undefined);
    assert.equal(r.players.filter((p:any)=>p.me).length,1);ids.add(r.match.id);
  }
  assert.equal(ids.size,1);assert.equal((await act(7,"queue",{card})).waiting,1);
});
test("一般對戰只承認伺服器品階，強化裝備生效",async()=>{
  const {store}=await setup();
  const a=await store.baseball(key(1),{op:"create",card},()=>now) as any;
  assert.equal(a.players[0].gear.quality,undefined);
  const b=await store.baseball(key(2),{op:"create",card},()=>now,"id2",[3,0,2,0,0,1]) as any;
  const g=b.players[0].gear;
  assert.deepEqual(equipped([0,0,0],g),[3.25,0,0]);
  assert.equal(pitchStats(0,g).speed,158);
});

test("公會練習房同隊免房號共用，非隊員取得房號仍不能進房",async()=>{
  const {act,store}=await setup();
  const {guild}=await act(1,"found",{name:"海風隊"});
  await act(2,"join",{code:guild.code});
  const {code}=await act(1,"practice",{card});
  assert.equal((await act(2,"practice",{card})).code,code);
  const join=(i:number)=>store.baseball(key(i),{op:"join",code,card},()=>now,"id"+i) as Promise<any>;
  await assert.rejects(join(3),/球隊/);
  const room=await join(2);
  assert.equal(room.guild,true);assert.equal(room.ranked,false);assert.equal(room.players.length,2);
  assert.equal(JSON.stringify(room).includes(guild.code),false);
});
