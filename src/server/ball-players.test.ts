import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

import * as field from './games/in-play.ts';

const source=readFileSync('site/assets/baseball/players.js','utf8');
test('球員圖集載入前沿用原畫面，投球出手前後使用正確隊色與動作',async()=>{
 const frames=Array.from({length:35},(_,n)=>[n*15,0,13,20,6,18,1,0,0,0]);
 const clips={back:['mound',frames],bat:['plate',frames],runAway:['field',frames],lead:['field',frames],squat:['field',frames],runField:['field',frames]};
 const env={Image:class{complete=true;naturalWidth=600},URLSearchParams,location:{search:''},
   fetch:async()=>({json:async()=>({engine:'Blender 3.4',clips})})};
 const player=runInNewContext(source+';BallPlayers',env);
 const draws:any[][]=[];
 const ctx=new Proxy({drawImage:(...args:any[])=>draws.push(args)} as Record<string,any>,{get:(o,k:string)=>o[k]??(()=>{})});
 assert.equal(player.draw(ctx,'back',0,true,0,0,1),false);
 await new Promise(r=>setImmediate(r));
 assert.equal(player.studio,false);assert.equal(player.engine(),'Blender 3.4');
 assert.equal(player.draw(ctx,'back',player.pitch(-1),true,0,0,1),true);
 assert.ok(player.draw(ctx,'back',player.pitch(0),true,0,0,1));
 assert.match(draws[0][0].src,/mound-red/);
 assert.equal(draws[0][1],25*15);assert.equal(draws[1][1],26*15);
 assert.ok(player.field(ctx,0,0,1,false,600,true,9,{runner:true,away:true}));
 assert.match(draws[2][0].src,/field-blue/);
 assert.ok(player.field(ctx,0,0,1,true,800,false,9,{runner:true}));
 assert.ok(player.field(ctx,0,0,1,true,800,false,9,{catcher:true}));
 assert.ok(player.field(ctx,0,0,1,false,800,true,9,{}));
 assert.ok(player.draw(ctx,'bat',player.swing(210),false,0,0,1));
 assert.equal(player.swing(730),0);
 assert.ok(!player.draw(ctx,'missing',0,true,0,0,1))
});

test('揮棒到收棒單向播放，接觸點和回位時間固定',()=>{
 const code=source+';BallPlayers';
 const env={Image:class{},URLSearchParams,location:{search:'?model=1'},fetch:()=>new Promise(()=>{})};
 const p=runInNewContext(code,env);
 assert.equal(p.swing(-100),0);
 assert.equal(Math.round(p.swing(100)*36),10);
 for(let i=1;i<730;i++)assert.ok(p.swing(i)>=p.swing(i-1));
 assert.equal(p.swing(730),0)
});

test('動作展示支援細節圖集，切換、暫停、慢放、逐格和倒退都能定位',async()=>{
 const frames=Array.from({length:12},(_,i)=>[i,1,2,3,1,2,1,0,0,0,4,5]);
 const data={engine:'Blender',clips:{model:['studio',frames],reach:['field',frames]},detail:{reach:['review',frames]}};
 const calls:string[]=[];
 let fades=0;
 const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}}),fillRect:()=>{fades++},drawImage:(im:{src:string})=>calls.push(im.src)} as Record<string,any>,{get:(o,k:string)=>o[k]??(()=>{})});
 const obj=()=>({children:[] as any[],append(b:any){this.children.push(b)},dataset:{} as any,setAttribute(){},getContext:()=>ctx});
 const nodes=new Map<string,any>();
 const get=(key:string)=>{if(!nodes.has(key))nodes.set(key,obj());return nodes.get(key)};
 let frame:(time:number)=>void=()=>{};
 const env={Image:class{complete=true;naturalWidth=600},URLSearchParams,location:{search:'?model=1'},
  fetch:async()=>({json:async()=>data}),matchMedia:()=>({matches:false}),history:{replaceState(){}},Club:{shirtNo:()=>7},
  requestAnimationFrame:(f:typeof frame)=>{frame=f},$:get,document:{addEventListener(){},createElement:obj}};
 runInNewContext(source+'\n'+readFileSync('site/assets/baseball/studio.js','utf8')+';playerStudio()',env);
 await new Promise(r=>setImmediate(r));
 frame(0);
 assert.match(calls.at(-1)!,/studio-blue/);
 get('playerModes').children.find((b:any)=>b.dataset.key==='reach').onclick();
 frame(16);
 assert.match(calls.at(-1)!,/review-blue/);
 get('playerColor').onclick();get('playerSpeed').onclick();frame(32);
 assert.equal(get('playerSpeed').textContent,'0.5×');
 assert.match(calls.at(-1)!,/review-red/);
 get('playerNext').onclick();frame(1200);assert.equal(get('playerReadout').textContent,'2 / 22');
 get('playerPrev').onclick();frame(1400);assert.equal(get('playerReadout').textContent,'1 / 22');
 get('playerPrev').onclick();frame(1600);assert.equal(get('playerReadout').textContent,'22 / 22');
 get('playerTime').value=11;get('playerTime').oninput();frame(1800);assert.equal(get('playerReadout').textContent,'12 / 22');
 get('playerZoom').onclick();frame(1900);
 assert.equal(get('playerZoom').textContent,'全景');assert.equal(fades,1);
 assert.equal(get('playerReadout').textContent,'12 / 22');
 get('playerZoom').onclick();frame(2000);
 assert.equal(get('playerZoom').textContent,'近看');assert.equal(fades,1)
});

test('鏡頭跟球時觸控仍命中落點，鍵盤可撲接，衝刺抵壘播放滑壘再起身',()=>{
 let now=10000,move:any,drawn:any[]=[];
 const events:any={},nodes:any={},noop=()=>{};
 const get=(k:string)=>nodes[k]??={};
 const cv={getBoundingClientRect:()=>({left:0,top:0})};
 let camera=[0,0],scale=[1,1],first=false;
 const ctx=new Proxy({
  fillRect(){first=true},
  translate(x:number,y:number){if(first)camera=[x,y]},
  scale(x:number,y:number){if(first){scale=[x,y];first=false}}
 } as any,{get:(o,k)=>o[k]??noop});
 const env={cv,c:ctx,w:1200,h:750,Date:{now:()=>now},window:{addEventListener:noop},
  document:{getElementById:get,addEventListener:(name:string,f:any)=>events[name]=f},
  reduced:{matches:false},clamp:(v:number)=>Math.min(1,Math.max(0,v)),baseball:noop,line:noop,oval:noop,
  BallField:{...field,input:(s:field.Live,seat:number,b:any)=>{if(b.action==='move')move=b;return field.input(s,seat,b)}},
  BallPlayers:{count:()=>29,frameData:noop},DiamondView:{park:{naturalWidth:800},player:(...args:any[])=>drawn.push(args.at(-1))}};
 const ui=runInNewContext(readFileSync('site/assets/baseball/field.js','utf8')+';FieldControl',env);
 const click=(f:string)=>get('fieldUI').onclick({target:{closest:()=>({dataset:{f}})}});
 const step=(ms:number)=>{now+=ms;drawn=[];ui.tick()};
 ui.practice(noop);click('fly');click('begin');step(1650);
 const {drop}=field.startLive('fly',-.48,1,3,[false,false,false],[],0,[0]);
 assert.ok(scale[0]>1.5);
 events.pointerdown({target:cv,type:'pointerdown',button:0,stopImmediatePropagation:noop,
   clientX:camera[0]+(drop.x-400)*scale[0],clientY:camera[1]+(drop.y-225)*scale[1]});
 assert.ok(field.dist(drop,move)<1e-6);
 step(1000);
 events.keydown({type:'keydown',code:'KeyX',stopImmediatePropagation:noop,preventDefault:noop});
 step(300);assert.ok(drawn.some(a=>a.action==='dive'));
 step(50);assert.match(get('fieldTip').textContent,/高飛接殺/);
 click('run');click('begin');step(1750);click('dash');step(700);
 assert.ok(drawn.some(a=>a.action==='slide'));
 step(900);assert.ok(!drawn.some(a=>a.action==='slide'))
});
