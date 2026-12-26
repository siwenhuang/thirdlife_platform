import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bases,dist,duration,input,project,simulate,startLive} from './games/in-play.ts';
import {atPlate,newGame,resolveField} from './games/diamond.ts';

const live=(kind:'ground'|'hit'|'fly'='ground')=>startLive(kind,.63,1,3,[true,false,false],[4,-1,-1],0,[0,1,2,3,4,5]);
test('各守自己的野手，限制移動速度，未持球不可傳壘',()=>{
 const s=live(),[a,b]=s.fielders;
 const original={...a},other={...b};
 assert.equal(new Set(s.fielders.map(p=>p.spot)).size,3);
 assert.ok(!input(s,0,{action:'throw',base:1}));
 assert.ok(!input(s,3,{action:'move',x:1,y:2}));
 assert.ok(!input(s,0,{action:'move',x:NaN,y:2}));
 assert.ok(input(s,0,{action:'move',x:900,y:900}));
 simulate(s,100);
 assert.equal(Math.round(dist(a,original)*10),164);
 assert.deepEqual(b,other);assert.ok(input(s,0,{action:'stop'}));
 const stopped={...a};simulate(s,1750);assert.deepEqual(a,stopped);
 assert.equal(s.holder,-1)
});
test('滾地球先傳二壘再轉傳一壘，兩次封殺',()=>{
 const s=live();
 input(s,0,{action:'move',...s.stop});
 simulate(s,1300);input(s,0,{action:'catch'});
 simulate(s,2225);assert.equal(s.holder,0);
 assert.ok(!input(s,1,{action:'throw',base:2}));
 assert.ok(!input(s,0,{action:'throw',base:0}));
 assert.ok(input(s,0,{action:'throw',base:2}));
 assert.ok(!input(s,0,{action:'throw',base:1}));
 simulate(s,2900);assert.equal(s.outs,1);
 assert.ok(input(s,0,{action:'throw',base:1}));
 simulate(s,4000);assert.equal(s.outs,2);
 assert.ok(s.runners.every(r=>r.out))
});
test('隊友補位後由隊友轉傳，投球者不能隔空控制',()=>{
 const s=live();
 input(s,0,{action:'move',...s.stop});input(s,1,{action:'move',...bases[2]});
 simulate(s,1750);input(s,0,{action:'catch'});
 simulate(s,2250);input(s,0,{action:'throw',base:2});simulate(s,3000);
 assert.equal(s.holder,1);assert.ok(!input(s,0,{action:'throw',base:1}));
 assert.ok(input(s,1,{action:'throw',base:1}))
});
test('飛球接殺，提早收手則漏接，落地仍能撿球',()=>{
 for(const early of [false,true]){
  const s=live('fly');
  input(s,0,{action:'move',...s.stop});
  simulate(s,early?250:2150);input(s,0,{action:'catch'});
  const preview=project(s,3250);assert.ok(s.t<3000);
  simulate(s,2800);simulate(s,3250);assert.deepEqual(s,preview);
  assert.equal(s.flyOut,!early);
  if(early){assert.equal(s.holder,-1);input(s,0,{action:'catch'});assert.equal(s.holder,0);assert.equal(s.outs,0)}
  else{assert.equal(s.outs,1);assert.equal(s.runners[0].pos,1);assert.equal(s.done,true)}
 }
});
test('跑者不能越權，可停步、繼續、折返，每人每球限衝刺一次',()=>{
 const s=live('hit');
 const act=(action:string,seat=4)=>input(s,seat,{action,runner:1});
 assert.ok(!act('halt',3));
 simulate(s,1500);act('halt');const r=s.runners[0],pos=r.pos;
 simulate(s,1850);assert.equal(r.pos,pos);
 act('back');simulate(s,2200);assert.ok(r.pos<pos);
 act('advance');assert.equal(r.goal,2);
 assert.ok(act('dash'));assert.ok(!act('dash'));
 simulate(s,4500);assert.equal(r.pos,2);
 act('advance');simulate(s,5100);act('back');simulate(s,6000);
 assert.equal(r.pos,2);assert.equal(s.runners[1].pos,1);
 simulate(s,duration);assert.ok(!act('advance'))
});
test('保送與安打傳遞跑者席次，下一棒可分別控制',()=>{
 const g=newGame(false);
 const q={x:0,y:0,hbp:true},card={seat:0,scores:[] as number[]};
 const p={points:0,err:null,level:0,name:'',at:0};
 atPlate(g,p,q,card);assert.deepEqual(g.owners,[0,-1,-1]);
 p.level=3;card.seat=1;
 const f=atPlate(g,p,{...q,hbp:false},card)!;
 const s=f.live=startLive('hit',.6,0,1,g.bases,g.owners,0,[0,1,3]);
 simulate(s,duration);resolveField(g,f,p,card,false);
 assert.deepEqual(g.owners,[1,0,-1]);assert.equal(g.hits[0],1);
 assert.deepEqual(g.bases,[true,true,false])
});
test('深遠安打衝刺可搶二壘，一般速度會被觸殺',()=>{
 for(const sprint of [true,false]){
  const s=startLive('hit',-.74,0,0,[],[],0,[0]);
  simulate(s,900);input(s,0,{action:'advance',runner:0});
  if(sprint)input(s,0,{action:'dash',runner:0});
  simulate(s,duration);assert.equal(s.runners[0].out,!sprint);
  if(sprint)assert.equal(s.runners[0].pos,2)
 }
});
test('單人賽等待操作後才補位，手動移動會取消代接',()=>{
 const s=startLive('ground',.6,1,3,[],[],0,[0]);
 s.assist=true;simulate(s,2000);assert.equal(s.cpu,false);
 const ai=project(s,4000);assert.equal(ai.outs,1);
 simulate(s,2050);input(s,0,{action:'move',x:80,y:225});
 simulate(s,4000);assert.equal(s.cpu,false);assert.equal(s.holder,-1)
});

test('撲接有伸展時機，能接到一般手套搆不到的飛球，起身前不能再移動',()=>{
 for(const [at,offset,success] of [[2650,48,true],[2650,55,false],[2450,48,false],[2825,48,false]] as const){
  const s=live('fly'),d=s.fielders[0];
  simulate(s,at);d.x=s.stop.x-offset;d.y=s.stop.y;
  assert.ok(input(s,0,{action:'dive'}));
  assert.equal(d.left,false);
  assert.ok(!input(s,0,{action:'move',x:800,y:150}));
  assert.ok(!input(s,0,{action:'catch'}));
  assert.ok(!input(s,0,{action:'dive'}));
  const view=project(s,3050);
  assert.equal(view.flyOut,success);
  assert.equal(s.t,at);
  assert.deepEqual(view,simulate(s,3050))
 }
 const s=live('fly');
 simulate(s,2650);Object.assign(s.fielders[0],{x:s.stop.x-48,y:s.stop.y});
 input(s,0,{action:'catch'});assert.ok(!simulate(s,3050).flyOut)
});

test('滾地球撲接後有起身時間，解鎖才能傳球，攻方不能冒充守方',()=>{
 const s=live();
 simulate(s,2600);
 Object.assign(s.fielders[0],{x:s.stop.x+49,y:s.stop.y});
 assert.ok(!input(s,3,{action:'dive',runner:0}));
 assert.ok(input(s,0,{action:'dive'}));
 assert.equal(s.fielders[0].left,true);
 simulate(s,2850);assert.equal(s.holder,-1);
 simulate(s,2875);assert.equal(s.holder,0);
 simulate(s,3275);assert.ok(!input(s,0,{action:'throw',base:2}));
 simulate(s,3300);assert.ok(input(s,0,{action:'throw',base:2}));
 assert.ok(!input(s,0,{action:'dive'}))
});

test('跑壘記錄抵壘時間供滑壘回位，停步及途中經過一壘不會提早判定',()=>{
 const s=startLive('hit',.7,0,0,[false,false,false],[-1,-1,-1],0,[0,3]);
 const r=s.runners[0];
 input(s,0,{action:'advance',runner:0});
 simulate(s,3500);assert.equal(r.safe,1);assert.equal(r.arrived,undefined);
 input(s,0,{action:'halt',runner:0});simulate(s,3750);assert.equal(r.arrived,undefined);
 input(s,0,{action:'dash',runner:0});simulate(s,6000);
 assert.equal(r.pos,2);assert.ok(r.arrived&&r.arrived<=6000);
 input(s,0,{action:'advance',runner:0});simulate(s,6100);assert.equal(r.arrived,undefined)
});
