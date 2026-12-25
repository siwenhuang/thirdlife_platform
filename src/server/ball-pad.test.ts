import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const asset=(file:string)=>readFileSync('site/assets/baseball/'+file,'utf8');
function controller(){
 const calls:string[]=[];
 const pad={id:'test',index:1,connected:true,mapping:'standard',axes:[0,0],buttons:Array.from({length:17},()=>({pressed:false}))};
 let mode='pitch';
 const events:Record<string,()=>void>={};
 const env={
  navigator:{getGamepads:()=>[null,pad]},
  document:{hidden:false,getElementById:()=>({}),addEventListener(){}},
  window:{addEventListener:(s:string,f:()=>void)=>{events[s]=f}},
  screen:'',cv:{style:{}},aim:{x:0,y:0},strong:false,
  Club:{visible:()=>false,live:()=>true,toggle:()=>calls.push('skill')},
  Versus:{padMode:()=>mode,cycle:(step:number)=>calls.push('cycle'+step),
    choose:(s:string)=>calls.push(s),action:()=>calls.push('fire')}
 };
 const reader=runInNewContext(asset('gamepad.js')+';BallPad',env);
 const frame=(...buttons:number[])=>{
  pad.buttons.forEach((b,i)=>b.pressed=buttons.includes(i));reader.poll()
 };
 frame();
 return {env,calls,pad,events,frame,set:(value:string)=>{mode=value}};
}
test('手把熱插拔、焦點切換和長按都不會誤投，死區與精準瞄準保留方向',()=>{
 const {pad,frame,calls,env,events,set}=controller();
 pad.axes=[.08,.01];frame();assert.equal(env.aim.x,0);
 pad.axes=[.71,-.71];frame(0);frame(0);assert.ok(env.aim.x<-.99&&env.aim.y<-.99);
 frame(6);assert.ok(env.aim.x>-.5&&env.aim.x<-.4);
 set('bat');frame();assert.ok(env.aim.x>.99);
 events.blur();frame(0);events.focus();frame(0);
 pad.connected=false;frame();pad.connected=true;frame(0);
 assert.deepEqual(calls,['fire']);
 frame();frame(0);assert.equal(calls.length,2);
 pad.mapping='';frame();frame(0);assert.equal(calls.length,2);
});
test('手把按位置切換投打、跑壘、傳球與六人亂鬥',()=>{
 const {frame,calls,env,set}=controller();
 function press(i:number){frame(i);frame()}
 press(5);press(2);press(7);
 set('bat');press(2);press(3);press(0);assert.ok(env.strong);
 set('run');press(0);press(1);
 set('defend');for(const i of [1,3,2,0,15,12,14,13])press(i);
 set('fight');for(const i of [4,0,2,1,3])press(i);
 set('wait');press(0);
 assert.deepEqual(calls,['cycle1','hbp','fire','skill','fire','run','hold',
  'base1','base2','base3','base4','base1','base2','base3','base4','cycle-1','m0','m1','m2','m3']);
});
test('滑鼠左鍵直接投球，右鍵、觸控拖曳及點擊框外不會投出，離手後座標固定',()=>{
 const source=asset('index.html');
 const input=source.slice(source.indexOf('cv.onpointermove='),source.indexOf('const localGame=true'));
 for(const [w,h] of [[1280,720],[390,844]]){
  let locked=false;
  const throws:{x:number;y:number}[]=[];
  const env={w,h,Image:class{},s:{fight:false},screen:'',p:null,aim:{x:0,y:0},clamp:(x:number)=>Math.min(1,Math.max(-1,x)),
   cv:{style:{},setPointerCapture(){}} as any,
   Club:{visible:()=>false,live:()=>true},
   Versus:{pitching:()=>true,marked:()=>false,padMode:()=>'pitch',location:()=>locked?{}:null,
    action:()=>{throws.push({...env.aim});locked=true}}
  };
  const {x,y,rx,ry}=runInNewContext(asset('mound.js')+'\n'+input+'\nMound.layout()',env);
  const click=(a:number,b:number,button=0,pointerType='mouse')=>env.cv.onpointerdown({button,pointerType,clientX:x+rx*a,clientY:y+ry*b});
  click(.5,.6,2); click(1.1,.8); click(.5,.7,0,'touch');
  assert.equal(throws.length,0);
  click(.75,-.4);click(-.6,.9);
  assert.equal(throws.length,1);
  assert.ok(Math.abs(throws[0].x+.75)<1e-8&&Math.abs(throws[0].y+.4)<1e-8);
  assert.equal(env.aim.x,throws[0].x);
 }
});
