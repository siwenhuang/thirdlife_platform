import {test} from "node:test";
import assert from "node:assert/strict";
import {newDb} from "pg-mem";
import {createStore} from "./store.ts";
import {atPlate,newGame,nextHalf,resolveField} from "./games/diamond.ts";

const player=()=>({scores:[] as number[],walks:0});
const play=(level=0,err:number|null=null)=>({at:100,points:0,name:"",level,err});
const zone={x:0,y:0,hbp:false};
test("兩好球後界外、滿壘保送、觸身球及滿貫砲",()=>{
 const g=newGame(true),b=player();
 nextHalf(g);
 for(const n of [0,0,1,1])atPlate(g,play(n),zone,b);
 assert.equal(g.strikes,2);
 g.bases.fill(true);
 for(let i=0;i<4;i++)atPlate(g,play(),{...zone,y:.95},b);
 assert.deepEqual(g.runs,[1,0]);assert.equal(g.strikes,0);
 atPlate(g,play(),{...zone,hbp:true},b);
 assert.equal(g.runs[0],2);
 const p=play(4,3),f=atPlate(g,p,zone,b)!;
 assert.ok(Number.isFinite(f.target));
 resolveField(g,f,p,b,true);
 assert.deepEqual(g.bases,[false,false,false]);assert.equal(g.runs[0],6);
 assert.equal(g.hits[0],1);assert.equal(g.lines[0],6);assert.equal(b.walks,2);
});
test("雙殺結束半局不計封殺得分，主隊領先免打三局下，平手可再見",()=>{
 const g=newGame(false),b=player(),p=play(2,6);
 g.half=4;g.outs=1;g.runs=[1,2];g.bases.fill(true);
 const f=atPlate(g,p,zone,b)!;f.base=2;
 resolveField(g,f,p,b,false);
 assert.ok(f.relay);assert.equal(g.outs,3);assert.equal(g.over,true);
 assert.deepEqual(g.runs,[1,2]);
 const home=newGame(false);home.half=5;home.bases[2]=true;
 const hit=play(3,3);
 resolveField(home,atPlate(home,hit,zone,b)!,hit,b,false);
 assert.ok(home.over);assert.deepEqual(home.runs,[0,1]);
});
async function room(solo:boolean){
 const {Pool}=newDb().adapters.createPg();
 const store=createStore(new Pool() as any);await store.init();
 let now=1800000000000,code="";
 const card={name:"一棒",number:7,level:1,skills:[1,1,1]};
 const rpc=(id:number,op:string,extra:any={})=>store.baseball(String(id).padStart(48,"0"),{code,op,card,...extra},()=>now) as Promise<any>;
 let r=await rpc(1,"create",{innings:true,solo});code=r.code;
 if(!solo){
  for(let i=1;i<=6;i++){
   if(i>1)await rpc(i,"join");
   await rpc(i,"ready",{ready:true});
  }
  r=await rpc(1,"start");
 }
 return {rpc,r,set:(t:number)=>{now=t}};
}
test("六人房從一局上到三局下，三振、換投、打序與平手重開",async()=>{
 const {rpc,r,set}=await room(false);
 let state=r;
 for(let half=0;half<6;half++){
  for(let strike=0;strike<9;strike++){
   const d=state.match.duel;
   assert.equal(d.diamond.half,half);assert.equal(d.diamond.outs,Math.floor(strike/3));
   assert.equal(d.batter,(half%2)*3+Math.floor(strike/3));
   assert.equal(d.pitcher,(1-half%2)*3+Math.floor(half/2));
   const id=state.players.findIndex((u:any)=>u.seat===d.pitcher)+1;
   const res=await rpc(id,"throw",{match:state.match.id,turn:d.turn,kind:0,x:0,y:0});
   const q=res.match.duel.ball;
   set(q.start+q.ms+1300);state=await rpc(1,"poll");
   set(state.match.duel.next);state=await rpc(1,"poll");
  }
 }
 assert.ok(state.finished);assert.deepEqual(state.match.duel.diamond.lines,[0,0,0,0,0,0]);
 const reset=await rpc(1,"again",{match:r.match.id});assert.equal(reset.match,null);
});
test("安打後兩隊獨立下達指令，搶壘被觸殺，單人可中途退場",async()=>{
 const {r,rpc,set}=await room(false);
 const cmd={match:r.match.id,turn:0};
 const start=await rpc(2,"throw",{...cmd,kind:0,x:0,y:0});
 const q=start.match.duel.ball;
 set(q.start+q.ms-78);
 const b=await rpc(1,"bat",{...cmd,x:0,y:0,t:q.ms-78,strong:false});
 const f=b.match.duel.field;assert.equal(f.kind,"hit");
 const field=(id:number,action:string,opts={})=>rpc(id,"field",{...cmd,action,...opts});
 const def=r.players.findIndex((u:any)=>u.seat===f.live.fielders[0].seat)+1;
 await field(1,"advance",{runner:0});
 await field(def,"move",f.live.stop);
 set(f.start+1750);await field(def,"catch");
 set(f.start+3100);
 const got=(await rpc(1,"poll")).match.duel.field.live;
 assert.equal(got.holder,0);assert.equal(got.runners[0].goal,2);
 const pass=await field(def,"throw",{base:2});
 assert.equal(pass.match.duel.field.live.pass.base,2);
 set(f.deadline+1);const g=(await rpc(1,"poll")).match.duel.diamond;
 assert.equal(g.outs,1);assert.equal(g.hits[0],1);
 const solo=await room(true);
 assert.equal(solo.r.match.duel.batter,0);
 assert.equal((await solo.rpc(1,"leave")).left,true);
});
