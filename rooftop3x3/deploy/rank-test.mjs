import assert from "node:assert/strict";
import {createServer} from "node:http";
import {once} from "node:events";
import {resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import pg from "pg";
import {attachCourt} from "../../src/server/games/court.mjs";
import {createStore} from "../../src/server/store.ts";
const url=process.env.COURT_TEST_DB;
assert.ok(url?.includes("@127.0.0.1:"));
const db=new pg.Pool({connectionString:url});
const store=createStore(db), rank=store.courtRank;
const servers=[],clients=[];
const until=async(fn,label)=>{
  for(let i=0;i<300;i++){if(await fn())return;await delay(50)}
  throw Error(label);
};
const ids=Array.from({length:6},(_,i)=>"court-test"+i);
async function line(uid,action="poll"){return rank.queue(uid,action,1,Date.now())}
function enter(d,i){
  const ws=new WebSocket("ws://127.0.0.1:"+servers[i%2].address().port+"/games/basketball/court");
  const peer={ws};clients.push(peer);
  ws.onopen=()=>ws.send(JSON.stringify(["queue",4,d.room,d.ticket]));
  ws.onmessage=({data})=>{
    const a=JSON.parse(data);
    if(a[0]==="ping")ws.send("~"+a[1]);
    if(a[0]==="welcome"){assert.equal(a[4],true);peer.room=a[1];peer.id=a[2]}
    if(a[0]==="start"){
      assert.equal(a[2].length,6);
      assert.ok(a[2].every(m=>m.ready&&!m.bot&&m.growth[3][0]===1));
      ws.send(JSON.stringify(["loaded",a[1]]));
    }
    if(a[0]==="go")peer.live=true;
    if(a[0]==="reject")peer.reason=a[1];
  };
  return peer;
}
try{
  await store.init();
  for(const [i,uid] of ids.entries()){
    await db.query("insert into tl_accounts(uid,nickname,created_at,last_at) values($1,$1,now(),now())",[uid]);
    await store.courtCareer.save(uid,{owner:uid,rev:0,profile:{version:1,nick:"試"+i,number:20+i,role:i%5,hair:0,skill:0,
      games:0,wins:0,learned:[0],mastery:[0,0,0],builds:Array(5).fill([0,0,0,0,0,0]),paths:Array(3).fill([0,0]),kit:[1,2,1,6,0,0]}},Date.now());
  }
  for(const port of [9141,9142]){
    const s=createServer();attachCourt(s,{directory:resolve("rooftop3x3/build/bundle"),port,url,rank});
    s.listen(0,"127.0.0.1");await once(s,"listening");servers.push(s);
  }
  assert.equal((await line(ids[0],"join")).count,1);
  assert.equal((await line(ids[0],"join")).count,1);
  assert.equal((await line(ids[0],"cancel")).state,"idle");
  for(const uid of ids)await line(uid,"join");
  const leader=await line(ids[0]);assert.equal(leader.state,"ready");
  const first=enter(leader,0);
  await until(()=>first.room,"leader never received room");
  assert.equal(await rank.claim(leader.ticket,""),null);
  for(let i=1;i<6;i++){
    const entry=await line(ids[i]);assert.equal(entry.room,first.room);enter(entry,i);
  }
  await until(()=>clients.every(c=>c.live),"not all players reached tip-off");
  assert.equal(new Set(clients.map(c=>c.id)).size,6);
  clients[4].ws.send('["leave"]');
  await until(async()=> (await rank.summary(ids[4])).points===975,"forfeit settlement");
  for(const uid of ids)if(uid!==ids[4])assert.equal((await rank.summary(uid)).points,1000);
  console.log("PASS: six unique accounts matched across two gateways, assigned seats, loaded gear, auto-started and settled a forfeit");
  for(const uid of ids)await line(uid,"join");
  const {rows:[g]}=await db.query("select gid,squad from tl_court_games where finished is null");
  await rank.event(g.gid,"play",0);
  await Promise.all([rank.event(g.gid,"win",0),rank.event(g.gid,"win",0)]);
  for(const [i,uid] of JSON.parse(g.squad).entries()){
    const stats=await rank.summary(uid);
    assert.equal(stats.points,(uid===ids[4]?975:1000)+(i<3?20:-20));
  }
  console.log("PASS: two identical settlement events credited exactly once");
}finally{
  for(const {ws} of clients)ws.close();
  for(const s of servers)s.close();
  await db.end();
}
