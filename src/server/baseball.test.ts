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
