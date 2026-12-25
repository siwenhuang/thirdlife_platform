import {equipped,grade,rank,pitchStats,batBoost,grow,type Gear} from "./games/ball-skills.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { newDb } from "pg-mem";
import { createStore } from "./store.ts";

async function setup(versus=false){
 const {Pool}=newDb().adapters.createPg();
 const db=new Pool();
 const s=createStore(db as any);await s.init();
 let now=1800000000000;
 const card={name:"測試打者",number:7,level:1,skills:[1,1,1]};
 const call=async (id:number,op:string,extra:any={})=>s.baseball(id.toString(16).padStart(48,"0"),{op,card,...extra},()=>now) as Promise<any>;
 const room=await call(1,"create",{versus});
 return {code:room.code,at:(n:number)=>{now=n},room,play:(i:number,op:string,b:any={})=>call(i,op,{code:room.code,...b})}
}
test("棒球大廳：六人搶位、滿隊、認人、換隊、開賽與重開",async()=>{
 const {play,room,at}=await setup();
 assert.equal(room.players[0].host,true);
 assert.equal(room.players[0].key,undefined);
 const joined=await play(2,"join");assert.equal(joined.players[1].seat,1);
 await play(2,"switch");assert.equal((await play(2,"join")).players.length,2);
 await Promise.all([3,4,5,6].map(i=>play(i,"join")));
 const r=await play(1,"poll");assert.equal(r.players.length,6);
 assert.equal(new Set(r.players.map((q:any)=>q.seat)).size,6);
 await assert.rejects(play(7,"join"),/滿/);
 await assert.rejects(play(7,"poll"),/離開/);
 await assert.rejects(play(2,"start"),/房主/);
 await assert.rejects(play(1,"start"),/準備/);
 await assert.rejects(play(2,"switch"),/滿/);
 await Promise.all([1,2,3,4,5,6].map(i=>play(i,"ready",{ready:true})));
 const start=await play(1,"start");
 assert.equal(start.match.pitches.length,5);
 assert.deepEqual((await play(5,"join")).match,start.match);
 await assert.rejects(play(2,"profile"),/鎖定/);
 await assert.rejects(play(1,"again"),/結束/);
 const swing={match:start.match.id,n:0,x:0,y:0,t:785,strong:false};
 await assert.rejects(play(2,"swing",swing),/逾時/);
 at(start.match.pitches[0].start+800);
 await Promise.all([1,2,3,4,5,6].map(i=>play(i,"swing",swing)));
 const check=await play(2,"swing",{...swing,x:1});
 assert.ok(check.players.every((p:any)=>p.scores[0]===500));
 await assert.rejects(play(2,"swing",{...swing,n:1,x:9}),/結束/);
 at(start.match.end+100);assert.equal((await play(1,"poll")).finished,true);
 const again=await play(1,"again",{match:start.match.id});
 assert.equal(again.match,null);assert.ok(again.players.every((p:any)=>!p.ready&&p.scores.every((x:any)=>x===null)));
});
test("棒球大廳：配點限制、房主交接、閒置與電腦補位",async()=>{
 const {play,room,at}=await setup();
 await assert.rejects(play(2,"join",{card:{name:"玩家",level:1,skills:[5,5,5],number:10}}),/配點/);
 await assert.rejects(play(2,"join",{card:{name:"<script>"}}),/暱稱/);
 await play(2,"join");await play(3,"join");await play(1,"leave");
 assert.equal((await play(2,"poll")).players[0].host,true);
 at(room.now+68000);
 const rest=await play(3,"poll");assert.equal(rest.players.length,1);assert.equal(rest.players[0].host,true);
 await play(3,"ready",{ready:true});
 const match=await play(3,"start");
 assert.equal(match.players.filter((p:any)=>p.bot).length,5);
 assert.ok(match.players.every((p:any)=>p.scores.every((v:any)=>v===null)));
 at(match.match.end+1);
 assert.ok((await play(3,"poll")).players.slice(1).every((p:any)=>p.scores.every(Number.isInteger)));
 at(room.now+2100000);await assert.rejects(play(3,"poll"),/過期/);
});
test("棒球大廳：結算後離房仍保留比分與房主交接，再戰保留個人結算",async()=>{
 const {play,at}=await setup();
 await play(2,"join");await play(1,"ready",{ready:true});await play(2,"ready",{ready:true});
 const {match}=await play(1,"start");
 at(match.pitches[0].start+785);
 for(const i of [1,2])await play(i,"swing",{match:match.id,n:0,x:0,y:0,t:785,strong:false});
 at(match.end+500);await play(1,"leave");
 const result=await play(2,"poll");
 assert.equal(result.players[0].host,true);
 assert.equal(result.players.find((q:any)=>q.departed).scores[0],500);
 const next=await play(2,"again",{match:match.id});
 assert.equal(next.players.length,1);assert.equal(next.players[0].previous.scores[0],500);
 assert.equal((await play(3,"join")).players[0].previous,undefined);
});

async function group(count=6){
 const g=await setup(true);
 for(let i=2;i<=count;i++)await g.play(i,"join");
 for(let i=1;i<=count;i++)await g.play(i,"ready",{ready:true});
 const start=await g.play(1,"start");
 const bySeat=(seat:number)=>start.players.findIndex((p:any)=>p.seat===seat)+1;
 const act=(seat:number,op:string,turn:number,b:any={})=>g.play(bySeat(seat),op,{turn,match:start.match.id,...b});
 return {...g,start,act}
}
test("真人投打：個人控制、應援、九種球路、技能次數與兩輪結算",async()=>{
 const {play,at,start,act}=await group();
 assert.equal(start.versus,true);
 assert.equal(start.players[1].seat,3);
 let r=start;
 const kinds=[6,7,8,3,4,5,0,1,2,3,4,5];
 const ms=[785,870,1000,965,842,813,712,876,1040];
 const bats=Array(6).fill(0),arms=Array(6).fill(0);
 for(const [turn,kind] of kinds.entries()){
   const {pitcher,batter}=r.match.duel;
   assert.equal(turn,r.match.duel.turn);
   bats[batter]++;arms[pitcher]++;
   const opt={kind,x:.35,y:-.42,hbp:false};
   if(turn===0){
     await assert.rejects(act(batter,"throw",0,opt),/投球/);
     await assert.rejects(act(pitcher,"throw",0,{...opt,kind:9}),/落點/);
     await assert.rejects(act(pitcher,"throw",0,{...opt,hbp:true}),/技能球/);
     await assert.rejects(act(pitcher,"swing",0,opt),/操作無效/);
     await act(4,"cheer",turn);await act(4,"cheer",turn);
   }
   if(turn===6)await assert.rejects(act(pitcher,"throw",turn,{...opt,kind:7}),/技能球/);
   r=await act(pitcher,"throw",turn,opt);
   const ball=r.match.duel.ball;
   assert.equal(ball.kind,kind);
   if(!turn)assert.equal(ball.boost,5);
   const shot={...opt,strong:true,t:ms[kind]};
   await assert.rejects(act(batter,"bat",turn,shot),/逾時/);
   at(ball.start+ms[kind]+45);
   await assert.rejects(act(pitcher,"bat",turn,shot),/揮棒/);
   r=await act(batter,"bat",turn,shot);
   assert.equal(r.match.duel.play.points,500);
   await assert.rejects(act(batter,"bat",turn,shot),/揮棒/);
   at(r.match.duel.next+1);
   r=await play(1,"poll");
 }
 assert.equal(r.finished,true);assert.deepEqual(bats,[2,2,2,2,2,2]);assert.deepEqual(arms,bats);
 assert.ok(r.players.every((p:any)=>p.scores.join(",")==="500,500"&&p.played));
 const next=await play(1,"again",{match:start.match.id});
 assert.equal(next.versus,true);assert.equal(next.match,null);
});
test("觸身球：六人同時交手、冷卻、格擋、閃避、斷線重返與原比分續賽",async()=>{
 const {act,play,at}=await group();
 const opt={kind:0,hbp:true,x:0,y:0};
 const ball=(await act(0,"throw",0,opt)).match.duel.ball;
 at(ball.start+786);const hbp=await play(1,"poll");
 const begin=hbp.match.duel.fight.start;
 assert.equal(hbp.players[1].scores[0],100);assert.equal(hbp.players[1].walks,1);
 assert.equal(hbp.match.duel.fight.actions,undefined);
 at(begin+50);
 await assert.rejects(act(0,"strike",0,{target:1,move:0}),/目標/);
 await Promise.all([0,1,2,3,4,5].map((seat)=>act(seat,"strike",0,{target:(seat+3)%6,move:[0,1,0,2,2,3][seat]})));
 const spam=await act(0,"strike",0,{target:5,move:1});
 assert.equal(spam.match.duel.fight.fighters[0].move,0);
 at(begin+670);const view=await play(2,"join");
 assert.deepEqual(view.match.duel.fight.fighters.map((a:any)=>a.hp),[89,100,100,100,71,100]);
 assert.deepEqual((await play(5,"poll")).match.duel.fight,view.match.duel.fight);
 at(begin+12001);
 const done=await play(1,"poll");assert.equal(done.match.duel.fight.winner,0);
 await assert.rejects(act(0,"strike",0,{target:3,move:1}),/已結束/);
 at(done.match.duel.next+5);
 const resume=await play(1,"poll");
 assert.equal(resume.match.duel.turn,1);assert.equal(resume.players[1].scores[0],100);
 await assert.rejects(act(0,"strike",0,{target:3,move:0}),/換人/);
 const red=await act(3,"throw",1,opt);at(red.match.duel.ball.start+900);
 const fight=await play(1,"poll");at(fight.match.duel.next+1);await play(1,"poll");
 await assert.rejects(act(1,"throw",2,opt),/觸身球/);
});
test("投手逾時代投，電腦打擊、出拳、補位和真人放過一球",async()=>{
 const {start,at,play,act}=await group(1);
 const r=await act(0,"throw",0,{kind:2,x:0,y:0,hbp:true});
 at(r.match.duel.ball.start+1000);
 const f=(await play(1,"poll")).match.duel.fight;
 at(f.start+8000);const state=(await play(1,"poll")).match.duel.fight;
 assert.ok(state.fighters.slice(1).every((q:any)=>q.move>=0));
 at(f.start+15000);
 let next=await play(1,"poll");
 for(let i=1;i<7;i++){
   at(next.match.duel.due+1);
   const pitch=await play(1,"poll");
   at(pitch.match.duel.ball.start+2400);
   const hit=await play(1,"poll");
   assert.ok(hit.match.duel.play);
   if(i===1)assert.equal(hit.match.duel.play.name,"未出棒");
   at(hit.match.duel.next+1);next=await play(1,"poll");
 }
 assert.equal(start.players.length,6);
});

const loadout=(bat=0):Gear=>({px:[0,0,0,0,0,0,0,15,0],bx:[0,0,0],bat,focus:7,signature:7,title:"流星雨"});
const rookie=(gear:Gear)=>({name:"小海",number:19,skills:[1,1,1],level:1,gear});
test("投手養成：九種球各別成長，必殺球加成、升級門檻與上限",()=>{
 const gear=loadout();
 assert.deepEqual([0,2,3,7,8,14,15,23,24].map(rank),[1,1,2,2,3,3,4,4,5]);
 const upgraded=grow(gear,{gear,thrown:[3,7],activated:true});
 assert.equal(upgraded.px[3],1);assert.equal(upgraded.px[7],18);
 assert.equal(gear.px[7],15);assert.deepEqual(upgraded.bx,[2,0,0]);
 for(let i=0;i<9;i++){
   const base=pitchStats(i),trained=pitchStats(i,{...gear,px:Array(9).fill(24)});
   assert.ok(trained.speed>base.speed&&trained.ms<base.ms);
   if(i!==0)assert.ok(trained.bend>base.bend);
 }
 assert.equal(pitchStats(7,gear).label,"流星雨");
 assert.equal(pitchStats(7,gear).speed,135);
 assert.equal(pitchStats(7,{...gear,signature:6}).speed,134);
 assert.equal(grow({...gear,px:Array(9).fill(23)},{thrown:[7]}).px[7],24);
});
test("打者三招分別改變碰球、時機和長打，沒有發動時維持原判定",()=>{
 const hit=(y:number,t:number,gear?:Gear)=>grade([0,0,0],{x:0,y:0,kind:0},{x:0,y,t,strong:false},0,gear).points;
 assert.deepEqual([hit(.6,785),hit(.6,785,loadout(0))],[0,100]);
 assert.deepEqual([hit(0,925),hit(0,925,loadout(1))],[0,100]);
 assert.deepEqual([hit(.16,785),hit(.16,785,loadout(2))],[200,500]);
 const trained={...loadout(1),bx:[0,24,0]};
 assert.ok(hit(0,945,trained)>hit(0,945,loadout(1)));
});
test("真人房：禁止異常技能，套用投手自己的必殺球及打者自己的技能",async()=>{
 const {play,at}=await setup(true);
 const gear=loadout();
 for(const change of [{px:[1]},{px:Array(9).fill(25)},{signature:3},{paths:[1]},{paths:[2,3]},{paths:[1.5,1]},
   {stars:[1]},{stars:Array(12).fill(1)},{stars:Array(12).fill(-1)},{title:"<b>"},{bat:5},{focus:-1}]){
  await assert.rejects(play(2,"join",{card:rookie({...gear,...change})}),/技能|名稱/);
 }
 await play(2,"join",{card:rookie(loadout(1))});
 await play(1,"ready",{ready:true,card:rookie(gear)});await play(2,"ready",{ready:true});
 const match=(await play(1,"start")).match.id;
 const thrown=await play(1,"throw",{turn:0,match,kind:7,x:0,y:0,ms:99});
 const ball=thrown.match.duel.ball;
 assert.equal(ball.ms,Math.round(876*131/135));assert.equal(ball.label,"流星雨");
 assert.deepEqual(thrown.players[0].thrown,[7]);
 assert.deepEqual((await play(2,"poll")).match.duel.ball,ball);
 at(ball.start+ball.ms+150);
 const hit=await play(2,"bat",{turn:0,match,t:ball.ms+150,x:0,y:0,strong:false,skill:true,bat:2});
 assert.equal(hit.match.duel.play.points,100);assert.equal(hit.match.duel.play.skill,1);
 const again=await play(2,"join");assert.equal(again.players[1].activated,true);
 assert.equal(again.players[0].activated,undefined);
});
test("五球賽：技能只扣一次，重送與重連不重置，再戰結算保留舊配備",async()=>{
 const {play,at}=await setup();
 await play(1,"ready",{ready:true,card:rookie(loadout(2))});
 const {match}=await play(1,"start");
 const shot={n:0,x:0,y:.17,t:785,strong:false,skill:true,match:match.id};
 at(match.pitches[0].start+790);
 const first=await play(1,"swing",shot);
 assert.equal(first.players[0].scores[0],500);assert.equal(first.players[0].activated,true);
 assert.equal((await play(1,"swing",shot)).rev,first.rev);
 at(match.pitches[1].start+800);
 await assert.rejects(play(1,"swing",{...shot,n:1}),/只能使用一次/);
 await play(1,"swing",{...shot,n:1,skill:false});
 at(match.end+1);
 const next=(await play(1,"again",{match:match.id})).players[0];
 assert.equal(next.previous.activated,true);assert.equal(next.previous.gear.bat,2);
 assert.equal(next.activated,undefined);
});

test("技能樹：分支加成只套用在必殺球與發動的打者技",()=>{
 const g={...loadout(1),paths:[1,1],bx:[0,24,0]};
 for(const [xp,bonus] of [[0,1],[8,2],[24,3]]){
  g.px[7]=xp;
  const fast=pitchStats(7,g),base=pitchStats(7,{...g,paths:undefined});
  assert.equal(fast.speed,base.speed+bonus);
  assert.equal(fast.pressure,xp===24?8:0);
  const bend=pitchStats(7,{...g,paths:[2,1]});
  assert.equal(bend.lateRead,xp===24);
  assert.ok(bend.bend>base.bend);
 }
 assert.deepEqual(pitchStats(6,g),pitchStats(6));
 const fast={kind:7,x:0,y:0,...pitchStats(7,g)};
 const swing={x:0,y:0,strong:false,t:fast.ms+151};
 assert.equal(grade([0,0,0],fast,swing).level,0);
 assert.equal(grade([0,0,0],{...fast,pressure:0},swing).level,1);
 assert.ok(grade([0,0,0],fast,swing,0,g).points>0);
 assert.equal(batBoost(g).window,82);
 const power=batBoost({...g,paths:[0,2]});
 assert.equal(power.radius,.04);assert.equal(power.power,.045);
});
test("突破：滿級後每場每招至多一次，換裝與重複出手不會覆蓋其他進度",()=>{
 const g={...loadout(),px:Array(9).fill(24),bx:[24,24,24]};
 const first=grow(g,{thrown:[7,7,1,1],activated:true});
 assert.deepEqual(first.stars,[0,1,0,0,0,0,0,1,0,1,0,0]);
 const second=grow({...first,focus:6,bat:1},{gear:g,activated:false});
 assert.deepEqual(second.stars,[0,1,0,0,0,0,0,2,0,1,0,0]);
 assert.equal(first.stars[7],1);
 const max=grow(grow(second,{gear:g,activated:true}),{gear:g,activated:true});
 assert.equal(max.stars[7],3);assert.equal(max.stars[9],3);
 assert.ok(pitchStats(7,max).speed>pitchStats(7,g).speed);
 assert.ok(batBoost({...max,bat:0}).radius>batBoost(g).radius);
 const fresh=grow({...g,px:Array(9).fill(23),bx:[22,0,0]},{thrown:[7],activated:true});
 assert.deepEqual(fresh.stars,Array(12).fill(0));
});
test("真人房：伺服器以開賽配備決定突破與天賦，舊版球員可同場打擊",async()=>{
 const {play}=await setup(true);
 const gear={...loadout(),px:Array(9).fill(24),paths:[1,0],stars:[0,0,0,0,0,0,0,3,0,0,0,0]};
 await play(2,"join",{card:rookie(loadout())});
 await play(1,"ready",{ready:true,card:rookie(gear)});await play(2,"ready",{ready:true});
 const match=(await play(1,"start")).match.id;
 const {ball}=(await play(1,"throw",{turn:0,match,kind:7,x:0,y:0,pressure:0,speed:200})).match.duel;
 assert.equal(ball.speed,140);assert.equal(ball.pressure,8);
 assert.deepEqual((await play(2,"poll")).match.duel.ball,ball);
});

test("排位限定六個獨立帳號，統一能力，賽後按隊伍計分且重連不重複",async()=>{
 const {Pool}=newDb().adapters.createPg();
 const db=new Pool(),store=createStore(db as any);await store.init();
 let now=1800000000000,code="";
 for(let i=1;i<=6;i++)await store.createAccount("private"+i,"test"+i+"@invalid.test","球員"+i,now);
 const gear={...loadout(),kit:[2,1,1]};
 const call=async(id:number,op:string,more:any={},uid="private"+id):Promise<any>=>
   store.baseball(id.toString(16).padStart(48,"0"),{op,code,card:rookie(gear),...more},()=>now,uid);
 const host=await call(1,"create",{ranked:true});code=host.code;
 assert.equal(host.versus,true);
 assert.ok(!JSON.stringify(host).includes("private"));
 await assert.rejects(call(2,"join",{},"private1"),/席位/);
 await assert.rejects(call(1,"poll",{},"private2"),/原本/);
 await call(1,"ready",{ready:true});
 await assert.rejects(call(1,"start"),/六個/);
 for(let i=2;i<=6;i++){await call(i,"join");await call(i,"ready",{ready:true})}
 let room=await call(1,"start");
 assert.deepEqual(room.players[0].skills,[3,3,3]);
 assert.equal(room.players[0].gear.px[7],8);
 const id=(seat:number)=>room.players.findIndex((p:any)=>p.seat===seat)+1;
 for(let turn=0;turn<12;turn++){
   const {pitcher,batter}=room.match.duel;
   const info={turn,match:room.match.id,x:0,y:0};
   const {ball}=(await call(id(pitcher),"throw",{...info,kind:0})).match.duel;
   assert.equal(ball.speed,152);
   now=ball.start+ball.ms;
   const result=await call(id(batter),"bat",{...info,strong:false,t:ball.ms,x:batter<3?0:1});
   now=result.match.duel.next+1;
   room=await call(1,"poll");
 }
 assert.equal(room.finished,true);
 assert.equal(room.players[0].delta,20);assert.equal(room.players[1].delta,-20);
 for(let i=1;i<=6;i++)await call(i,"poll");
 await call(1,"again",{match:room.match.id});
 for(const sort of ["rating","hr","wins","hits"]){
   const top=await store.ballCareer.leaderboard(sort);
   assert.equal(top.length,6);assert.equal(top[0].rating,1020);
   assert.equal(top[0].wins,1);assert.equal(top[0].hr,2);
   assert.equal(top[5].rating,980);assert.equal(top[5].losses,1);
   assert.ok(!JSON.stringify(top).includes("private"));
 }
 const me=await store.ballCareer.load("private1","球員1");
 assert.equal(me.record.rating,1020);
});

test("球棒、手套和護腕影響對戰數值，卸下後恢復原能力",()=>{
 const g={...loadout(),kit:[1,2,1]},skills=[1,2,3];
 assert.deepEqual(equipped(skills,g),[2,2,4]);
 assert.deepEqual(equipped(skills),[1,2,3]);
 assert.deepEqual(equipped(skills,{...g,kit:[2,1,2]}),[2,3,3]);
 assert.ok(pitchStats(7,g).bend>pitchStats(7,loadout()).bend);
 assert.equal(pitchStats(0,g).bend,1);
 assert.equal(pitchStats(7,{...g,kit:[0,1,0]}).speed,137);
});
