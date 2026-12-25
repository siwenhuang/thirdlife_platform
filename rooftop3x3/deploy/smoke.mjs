import assert from "node:assert/strict";
import {setTimeout as wait} from "node:timers/promises";
const endpoint = process.argv[2].replace(/^http/,"ws") + "/court";
const clients=[];
const until=async (fn,reason)=>{
  for(let i=0;i<600;i++){ if(fn()) return; await wait(25); }
  throw Error("timeout: "+reason);
};
async function connect(code,index,token){
  const ws=new WebSocket(process.argv[3] && (index % 2 === 1 || token) ? process.argv[3].replace(/^http/,"ws")+"/court" : endpoint);
  ws.onerror=e=>console.error("WebSocket error",index,e.message);
  const c={ws,index,send:(...data)=>ws.send(JSON.stringify(data))};
  clients.push(c);
  ws.onopen=()=>c.send("enter",4,code,token||["Player"+index,20+index,index%5,index%4,index%3,1,[2,[1,1,0,0,1,1],[2,0]]]);
  ws.onmessage=e=>{
    const [kind,...v]=JSON.parse(e.data);
    if(kind==="ping") ws.send("~"+v[0]);
    if(kind==="reject"){
      if(c.leaving && (v[0]==="已離開房間" || v[0].startsWith("房主離開"))){
        c.closedByHost=true;
        ws.close();
        return;
      }
      throw Error("denied: "+v[0]);
    }
    if(kind==="welcome") [c.code,c.id,c.token]=v;
    if(kind==="room") [c.epoch,c.members,,c.away]=v;
    if(kind==="start"){c.roster=v[1];c.epoch=v[0];c.send("loaded",v[0]);}
    if(kind==="frame"||kind==="restore"){
      const f=Buffer.from(v[kind==="frame"?1:4],"base64");
      c.tick=f.readFloatLE(0);
      c.x=Array.from({length:6},(_,i)=>f.readFloatLE(4*(34+25*i)));
      if(kind==="restore"){
        assert.deepEqual(v[1][0].growth,[2,[1,1,0,0,1,1],[2,0]]);
        c.restored=true;
      }
    }
  };
  await until(()=>c.token,"welcome "+index);
  return c;
}
try{
  const host=await connect("",0);
  assert.match(host.code,/^[1-9][0-9]{5}$/);
  for(let i=1;i<6;i++)await connect(host.code,i);
  await until(()=>clients.every(c=>c.members?.filter(Boolean).length===6),"six seats");
  for(const c of clients)for(const m of c.members)assert.deepEqual(m.growth,[2,[1,1,0,0,1,1],[2,0]]);
  for(const c of clients)c.send("ready",c.epoch,true);
  await until(()=>host.members.every(m=>m.ready),"ready");
  host.send("start",host.epoch);
  await until(()=>clients.every(c=>c.tick>0),"first frame");
  const slot=host.members.findIndex(m=>m.id===clients[1].id);
  const x=host.x[slot];
  clients[1].send("move",host.epoch,1,[1,0],clients[1].tick);
  await until(()=>clients.every(c=>c.x[slot]>x+.1),"remote movement");
  host.ws.close();
  const other=clients[1];
  await until(()=>other.away?.includes(host.id),"host offline");
  const frozen=other.tick;
  await wait(300);
  assert.equal(other.tick,frozen);
  const back=await connect(host.code,0,host.token);
  await until(()=>back.restored&&back.tick>frozen&&other.tick>frozen,"resume");
  assert.equal(back.id,host.id);
  console.log("PASS: all six builds synchronized and restored");
  for(const c of clients)c.leaving=true;
  back.send("leave");
  await until(()=>clients.slice(1,6).every(c=>c.closedByHost),"host closed the room");
  console.log("PASS: all five guests received the closure notice");
  const solo=await connect("",0);
  await until(()=>solo.members,"practice roster");
  solo.send("ready",solo.epoch,true);
  solo.send("fill",solo.epoch);
  await until(()=>solo.tick>0,"mixed play");
  assert.equal(solo.roster.filter(x=>x.bot).length,5);
  assert.equal(solo.roster[0].id,solo.id);
  solo.leaving=true;
  solo.send("leave");
  console.log("PASS: optional computer players and one human");
  console.log("PASS: six sockets, remote movement, frozen clock, creator resume at original seat");
}finally{
  for(const c of clients)c.ws.close();
}
