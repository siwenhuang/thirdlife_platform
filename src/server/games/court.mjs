// The platform is the only HTTP listener exposed to Cloud Run. Godot stays on loopback.
// Same-instance players go directly to Godot. Only remote peers use the room bus.
import {createInterface} from "node:readline";
import { spawn } from "node:child_process";
import { randomBytes, createHmac, createCipheriv, createDecipheriv } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import WebSocket, {WebSocketServer} from "ws";

const id = () => randomBytes(16).toString("hex");
const validID = value => typeof value==="string" && /^[a-f0-9]{32}$/.test(value);
const validCode = code => typeof code==="string" && /^[1-9][0-9]{5}$/.test(code);
const roomChannel = code => "tl_basketball_room_"+code;
const replyChannel = worker => "tl_basketball_reply_"+worker;
const ttl = 52000;
const open = ws => ws.readyState===WebSocket.OPEN;

function launch(directory, port, die, rank) {
  const child=spawn(join(directory,"godot"),["--headless","--path",join(directory,"game"),"--script","res://server/run.gd"],{
    stdio:["ignore","pipe","inherit"], env:{HOME:"/tmp",PATH:process.env.PATH,COURT_PORT:String(port),LANG:"C.UTF-8"}
  });
  if(rank){
    let order=Promise.resolve();
    createInterface({input:child.stdout}).on("line",line=>{
      const m=/^COURT_RANK ([a-f0-9]{48}) (play|win|quit|cancel) ([0-5])$/.exec(line);
      if(!m)return;
      order=order.then(async()=>{
        for(let i=0;i<4;i++){
          try{await rank.event(m[1],m[2],Number(m[3]));return}
          catch{await new Promise(r=>setTimeout(r,250*(i+1)))}
        }
        console.error("Basketball settlement unavailable",m[1],m[2]);
      });
    });
  }
  const ready=new Promise((resolve,reject)=>{
    let log="";
    const timer=setTimeout(()=>{child.kill();reject(Error("court startup timeout"));},9500);
    child.stdout.on("data",chunk=>{
      log=(log+chunk).slice(-4096);
      if(log.includes("COURT_READY ")){clearTimeout(timer);resolve();}
    });
    const stop=()=>{clearTimeout(timer);reject(Error("court stopped"));die(child);};
    child.once("error",stop);
    child.once("exit",stop);
  });
  return {child,ready};
}

// One dedicated PostgreSQL connection per active process, no schema or stored matches.
// A session lock reserves the number. LISTEN routes visiting players to its owner.
// Keep controls and resume credentials opaque to other database listeners.
class RoomBus {
  constructor(url,worker,onMessage,fail) {
    this.worker=worker;
    this.onMessage=onMessage;
    this.fail=fail;
    this.queue=[];
    this.busy=false;
    this.closed=false;
    this.key=createHmac("sha256",url).update("thirdlife/basketball/relay/v1").digest();
    this.client=new pg.Client({connectionString:url,connectionTimeoutMillis:4500,query_timeout:5000,application_name:"tl_basketball"});
    this.client.on("error",()=>this.stop());
    this.client.on("end",()=>this.stop());
    this.client.on("notification",({channel,payload})=>{
      if(this.closed || !payload) return;
      try{
        const b=Buffer.from(payload,"base64");
        const d=createDecipheriv("aes-256-gcm",this.key,b.subarray(0,12));
        d.setAAD(Buffer.from(channel));
        d.setAuthTag(b.subarray(12,28));
        const packet=JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString());
        if(Array.isArray(packet))this.onMessage(channel,packet);
      }catch{ /* Ignore unrelated or invalid notifications. */ }
    });
    this.ready=this.client.connect().then(()=>this.client.query("LISTEN "+replyChannel(worker)));
    this.ready.catch(()=>this.stop());
  }
  async reserve(code){
    if(!validCode(code))return false;
    await this.ready;
    const result=await this.client.query("SELECT pg_try_advisory_lock(17489312, $1::int) AS ok",[code]);
    if(!result.rows[0].ok)return false;
    await this.client.query("LISTEN "+roomChannel(code));
    return true;
  }
  async release(code){
    if(this.closed || !validCode(code))return;
    await this.client.query("UNLISTEN "+roomChannel(code));
    await this.client.query("SELECT pg_advisory_unlock(17489312, $1::int)",[code]);
  }
  post(channel,msg){
    if(this.closed)return;
    if(this.queue.length>=512){this.stop();return;}
    const iv=randomBytes(12), c=createCipheriv("aes-256-gcm",this.key,iv);
    c.setAAD(Buffer.from(channel));
    const body=Buffer.concat([c.update(JSON.stringify(msg)),c.final()]);
    if(body.length>5700)return;
    this.queue.push([channel,Buffer.concat([iv,c.getAuthTag(),body]).toString("base64")]);
    if(!this.busy){this.busy=true;setImmediate(()=>this.flush());}
  }
  async flush(){
    try {
      while(!this.closed && this.queue.length){
        const batch=this.queue.splice(0,80);
        await this.client.query("SELECT pg_notify(c, v) FROM unnest($1::text[], $2::text[]) AS t(c,v)",
          [batch.map(p=>p[0]),batch.map(p=>p[1])]);
      }
    }catch{this.stop();}
    finally{this.busy=false;}
  }
  stop(){
    if(this.closed)return;
    this.closed=true;
    this.client.end().catch(()=>{});
    this.fail(this);
  }
}

export function attachCourt(server,{directory=join(process.cwd(),"court"),port=9024,url=process.env.DATABASE_URL,rank}={}) {
  if(!existsSync(join(directory,"godot")))return;
  const worker=id(), clients=new Map(), pipes=new Map(), owned=new Map();
  const wss=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:1024});
  let engine,bus,unused=0;
  function stopEngine(child){
    if(engine?.child!==child)return;
    engine=undefined;
    for(const pipe of pipes.values())pipe.socket.terminate();
    for(const [code] of owned)release(code);
  }
  function release(code){
    owned.delete(code);
    const active=bus;
    active?.release(code).catch(()=>active.stop());
  }
  function stopBus(prev){
    if(prev!==bus)return;
    bus=undefined;
    owned.clear();
    for(const c of clients.values())c.socket.close(1012);
    for(const p of pipes.values())p.socket.terminate();
    engine?.child.kill();
  }
  function deliver(route,type,text){
    const client=clients.get(route);
    if(!client || !open(client.socket))return;
    if(type==="close"){client.socket.close(1012);return;}
    if(client.socket.bufferedAmount>131072){client.socket.terminate();return;}
    client.last=Date.now();
    client.socket.send(text);
  }
  function routePacket(channel,[kind,from,route,text]){
    if(!validID(route)||!validID(from))return;
    if(channel===replyChannel(worker)){
      if(clients.get(route)?.remote)deliver(route,kind,text);
      return;
    }
    const code=channel.slice("tl_basketball_room_".length);
    if(!validCode(code)||!owned.has(code))return;
    if(kind==="open"){
      if(!pipes.has(route))connectGame(from,route,code,text).catch(()=>reply(from,route,"close",""));
      return;
    }
    const p=pipes.get(route);
    if(!p || p.from!==from || p.code!==code)return;
    if(kind==="close")p.socket.close(text===4000?4000:1000);
    else if(kind==="data" && open(p.socket))p.socket.send(text);
  }
  function reply(to,route,type,text){
    if(to===worker)deliver(route,type,text);
    else bus?.post(replyChannel(to),[type,worker,route,text]);
  }
  async function connectGame(from,route,code,first){
    if(pipes.size>=84){reply(from,route,"close","");return;}
    engine??=launch(directory,port,stopEngine,rank);
    await engine.ready;
    if(from===worker&&!clients.has(route))return;
    const socket=new WebSocket("ws://127.0.0.1:"+port+"/court",{handshakeTimeout:3500,perMessageDeflate:false,maxPayload:8192});
    const pipe={from,code,socket};
    pipes.set(route,pipe);
    let setup;
    socket.on("error",()=>socket.terminate());
    socket.once("open",()=>socket.send(first));
    socket.on("message",data=>{
      const text=data.toString();
      if(text.startsWith('["welcome",')){
        const number=JSON.parse(text)[1];
        if(!validCode(number))return socket.terminate();
        pipe.code=number;
        if(!code){
          setup=(async()=>{
            if(owned.has(number) || (bus && !await bus.reserve(number)))throw Error("duplicate code");
            owned.set(number,Date.now());
            const hello=JSON.parse(first);
            if(hello[0]==="rank")await rank.publish(hello[3][0],number);
          })();
        }
      }
      const forward=()=>reply(from,route,"data",text);
      if(setup)setup.then(forward).catch(()=>socket.close(4000));
      else forward();
    });
    socket.once("close",()=>{
      pipes.delete(route);
      if(owned.has(pipe.code))owned.set(pipe.code,Date.now());
      reply(from,route,"close","");
    });
  }
  async function enter(c,text){
    let first;
    try{first=JSON.parse(text);}catch{return c.socket.close(1008);}
    if(!Array.isArray(first)||first.length!==4||!["enter","queue"].includes(first[0])||(first[2]!==""&&!validCode(first[2])))return c.socket.close(1008);
    c.code=first[2];
    if(first[0]==="queue"){
      const data=rank&&first[1]===4&&typeof first[3]==="string"&&await rank.claim(first[3],c.code);
      if(!data){c.socket.send(JSON.stringify(["reject","配對已過期，請重新排隊"]));c.socket.close();return}
      text=JSON.stringify(["rank",4,c.code,data]);
    }else if(first[1]!==4||!(Array.isArray(first[3])||typeof first[3]==="string")){
      c.socket.close(1008);return;
    }
    if(url){
      bus??=new RoomBus(url,worker,routePacket,stopBus);
      await bus.ready;
    }
    if(!open(c.socket))return;
    c.remote=Boolean(bus&&c.code&&!owned.has(c.code));
    if(c.remote){
      bus.post(roomChannel(c.code),["open",worker,c.route,text]);
      const at=c.last;
      setTimeout(()=>{
        if(open(c.socket)&&c.last===at){
          c.socket.send(JSON.stringify(["reject","找不到房間，請確認六位數房號"]));
          c.socket.close();
        }
      },3500).unref();
    }else await connectGame(worker,c.route,c.code,text);
  }
  wss.on("connection",socket=>{
    const route=id();
    const c={route,socket,code:null,remote:false,last:Date.now(),start:Date.now(),packets:0};
    clients.set(route,c);
    socket.on("error",()=>socket.terminate());
    socket.on("message",(data,binary)=>{
      if(Date.now()-c.start>=1000){c.packets=0;c.start=Date.now();}
      if(binary||++c.packets>150)return socket.close(1008);
      const text=data.toString();
      if(c.code===null){enter(c,text).catch(()=>socket.close(1012));return;}
      // Only the authenticated gateway can introduce an internal ranked entry.
      if(!text.startsWith("~")){
        try{if(!["key","move","leave","loaded","ready","fill","start","again","seat"].includes(JSON.parse(text)?.[0]))return}
        catch{return}
      }
      if(c.remote)bus?.post(roomChannel(c.code),["data",worker,route,text]);
      else {
        const p=pipes.get(route);
        if(p&&open(p.socket))p.socket.send(text);
      }
    });
    socket.once("close",status=>{
      clients.delete(route);
      if(c.remote)bus?.post(roomChannel(c.code),["close",worker,route,status]);
      else pipes.get(route)?.socket.close(status===4000?4000:1000);
    });
  });
  server.on("upgrade",(req,socket,head)=>{
    if(req.url!=="/games/basketball/court"||req.method!=="GET"||clients.size>=84)return socket.destroy();
    const origin=req.headers.origin;
    if(origin && origin!=="https://thirdlifegame.app" && origin!=="https://"+req.headers.host && !(process.env.DEV_AUTH==="1" && origin==="http://"+req.headers.host))return socket.destroy();
    wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws));
  });
  const sweep=setInterval(()=>{
    const now=Date.now();
    for(const [code,last] of owned){
      if(now-last>ttl && ![...pipes.values()].some(p=>p.code===code))release(code);
    }
    for(const c of clients.values())if(now-c.last>17000)c.socket.terminate();
    if(pipes.size || clients.size || owned.size)unused=0;
    else if(++unused>=8){bus?.stop();engine?.child.kill();}
  },5000);
  sweep.unref();
  server.once("close",()=>{clearInterval(sweep);engine?.child.kill();bus?.stop();});
}
