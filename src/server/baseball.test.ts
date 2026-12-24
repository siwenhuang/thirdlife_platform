import { test } from "node:test";
import assert from "node:assert/strict";
import { newDb } from "pg-mem";
import { createStore } from "./store.ts";

async function setup(){
 const {Pool}=newDb().adapters.createPg();
 const db=new Pool();
 const s=createStore(db as any);await s.init();
 let now=1800000000000;
 const card={name:"測試打者",number:7,level:1,skills:[1,1,1]};
 const call=async (id:number,op:string,extra:any={})=>s.baseball(id.toString(16).padStart(48,"0"),{op,card,...extra},()=>now) as Promise<any>;
 const room=await call(1,"create");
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
