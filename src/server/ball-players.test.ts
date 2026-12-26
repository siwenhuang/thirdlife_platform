import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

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
