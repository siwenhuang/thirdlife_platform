import {newDb} from "pg-mem";
import {test} from "node:test";
import assert from "node:assert/strict";
import {createStore} from "./store.ts";
import {equipped,pitchStats} from "./games/ball-skills.ts";
const now=Date.UTC(2026,11,31,15,59,59);
const key=(i:number)=>String(i).padStart(48,"0");
const gear={kit:[1,1,2],px:Array(9).fill(24),bx:[24,24,24],title:"星光",focus:7,signature:7,bat:1,quality:Array(6).fill(3)};
const card={gear,name:"球員小林",skills:[5,4,2],level:10,number:23};
async function setup(){
  const {Pool}=newDb().adapters.createPg();
  const pool=new Pool(),store=createStore(pool as any);
  await store.init();
  for(let i=1;i<=7;i++)await store.createAccount("id"+i,"","球員"+i,now);
  const act=(i:number,op:string,more:any={},at=now)=>store.ballLeague.act("id"+i,{op,...more},at,key(i)) as Promise<any>;
  const load=(i:number,at=now)=>store.ballLeague.load("id"+i,at);
  const log=(i:number,time:number,active=true)=>pool.query("insert into tl_baseball_results(game,uid,delta,won,lost,hits,hr,ended,active) values($1,$2,20,1,0,2,1,$3,$4)",["test"+time,"id"+i,time,active]);
  return {store,act,load,log,pool};
}
test("每日與月賽依台灣午夜重置，限參賽戰績、可領上季結算，獎章不可重領或超支",async()=>{
  const {act,load,log}=await setup();
  const before=await load(1);
  assert.equal(before.day,"2026-12-31");
  await assert.rejects(act(1,"claim",{id:before.missions[1].id}),/未完成/);
  const id=before.missions[0].id;
  const res=await Promise.allSettled([act(1,"claim",{id,amount:999}),act(1,"claim",{id})]);
  assert.equal(res.filter(x=>x.status==="fulfilled").length,1);
  assert.equal((await load(1)).medals,10);
  await act(1,"upgrade",{item:0,from:0});
  await assert.rejects(act(1,"upgrade",{item:0,from:0}),/確認/);
  await assert.rejects(act(1,"upgrade",{item:1,from:0}),/不足/);
  assert.deepEqual((await load(1)).quality,[1,0,0,0,0,0]);
  await log(1,now-1,false);await log(1,now);
  const current=await load(1);
  assert.equal(current.games,1);assert.equal(current.missions[2].value,2);
  await act(1,"claim",{id:current.rewards[0].id});
  const next=await load(1,now+1000);
  assert.equal(next.month,"2027-01");assert.equal(next.games,0);assert.equal(next.missions[1].value,0);
  assert.equal(next.missions[0].claimed,false);
  await assert.rejects(act(1,"claim",{id},now+1000),/過期/);
  const final=next.rewards.at(-1)!;
  assert.match(final.label,/結算/);
  assert.equal((await act(1,"claim",{id:final.id},now+1000)).medals,90);
  assert.equal((await load(2)).medals,0);
});
test("球隊邀請、重複入隊、隊長移交與最後一人離開，貢獻從加入後計算",async()=>{
  const {act,load,log}=await setup();
  await assert.rejects(act(1,"found",{name:"<script>"}),/隊名/);
  const {guild}=await act(1,"found",{name:"海風隊"});
  const code=guild.code;
  await log(2,now-20);
  await act(2,"join",{code},now+10);
  await assert.rejects(act(2,"found",{name:"高手隊"}),/限加入/);
  await log(2,now+12);
  const info=await load(2,now+20);
  assert.equal(info.guild?.members.length,2);assert.equal(info.guild?.members[1].hits,2);
  assert.ok(!JSON.stringify(info).includes("id2"));
  await act(1,"leave",{code});
  assert.equal((await load(2)).guild?.members[0].captain,true);
  await act(2,"leave",{code});await assert.rejects(act(3,"join",{code}),/找不到/);
});
test("配對取消、逾時、同帳號限一席，六個會員共用一間已開賽的排位房",async()=>{
  const {act,store,log}=await setup();
  assert.equal((await act(1,"queue",{card})).waiting,1);
  assert.equal((await act(1,"cancel")).cancelled,true);
  assert.equal((await act(1,"check")).expired,true);
  await act(7,"queue",{card});
  assert.equal((await act(7,"check",{},now+19000)).expired,true);
  await log(1,now);
  for(let i=1;i<=5;i++)assert.equal((await act(i,"queue",{card})).waiting,i);
  await assert.rejects(store.ballLeague.act("id1",{op:"queue",card},now,key(7)),/分頁/);
  const {code}=await act(6,"queue",{card});
  assert.match(code,/^[A-Z2-9]{6}$/);
  const ids=new Set();
  for(let i=1;i<=6;i++){
    assert.equal((await act(i,"check")).code,code);
    const r=await store.baseball(key(i),{op:"join",code},()=>now,"id"+i) as any;
    assert.ok(r.ranked);assert.equal(r.players.filter((p:any)=>p.bot).length,0);
    assert.equal(r.players[0].gear.quality,undefined);
    assert.equal(r.players.filter((p:any)=>p.me).length,1);ids.add(r.match.id);
  }
  assert.equal(ids.size,1);assert.equal((await act(7,"queue",{card})).waiting,1);
});
test("一般對戰只承認伺服器品階，強化裝備生效",async()=>{
  const {store}=await setup();
  const a=await store.baseball(key(1),{op:"create",card},()=>now) as any;
  assert.equal(a.players[0].gear.quality,undefined);
  const b=await store.baseball(key(2),{op:"create",card},()=>now,"id2",[3,0,2,0,0,1]) as any;
  const g=b.players[0].gear;
  assert.deepEqual(equipped([0,0,0],g),[3.25,0,0]);
  assert.equal(pitchStats(0,g).speed,158);
});

test("公會練習房同隊免房號共用，非隊員取得房號仍不能進房",async()=>{
  const {act,store}=await setup();
  const {guild}=await act(1,"found",{name:"海風隊"});
  await act(2,"join",{code:guild.code});
  const {code}=await act(1,"practice",{card});
  assert.equal((await act(2,"practice",{card})).code,code);
  const join=(i:number)=>store.baseball(key(i),{op:"join",code,card},()=>now,"id"+i) as Promise<any>;
  await assert.rejects(join(3),/球隊/);
  const room=await join(2);
  assert.equal(room.guild,true);assert.equal(room.ranked,false);assert.equal(room.players.length,2);
  assert.equal(JSON.stringify(room).includes(guild.code),false);
});

test("好友需本人接受，邀請、拒絕、移除與小隊碼不揭露平台識別碼",async()=>{
  const {act}=await setup();
  const name="球員2";
  await assert.rejects(act(1,"request",{name:"球員1"}),/其他會員/);
  const list=await act(1,"request",{name});
  assert.deepEqual(list.friends,[{name,status:"sent"}]);
  await assert.rejects(act(1,"accept",{name}),/沒有/);
  const a=await act(1,"form",{card});
  await assert.rejects(act(1,"invite",{name}),/好友/);
  const b=await act(2,"accept",{name:"球員1"});
  assert.equal(b.friends[0].status,"friend");
  await act(1,"invite",{name});
  const c=await act(2,"squad");
  assert.equal(c.invites[0].id,a.party.id);
  assert.ok(!JSON.stringify(c).includes("id1"));
  await act(2,"decline",{id:a.party.id});
  assert.deepEqual((await act(2,"squad")).invites,[]);
  await act(1,"invite",{name});
  await act(1,"remove",{name});
  assert.deepEqual((await act(2,"squad")).friends,[]);
  assert.deepEqual((await act(2,"squad")).invites,[]);
});

async function trio(act:Awaited<ReturnType<typeof setup>>["act"],i:number,war=false){
  const id=(await act(i,"form",{card,war})).party.id;
  for(let n=i+1;n<=i+2;n++)await act(n,"enter",{id,card});
  for(let n=i;n<=i+2;n++)await act(n,"prepare",{id,card,ready:true});
  return id;
}
test("三排與單排隔離，三人整隊對戰且可重新連線，禁止代排、換隊與重開",async()=>{
  const {act,store}=await setup();
  const id=await trio(act,1);
  await assert.rejects(act(1,"queue",{card}),/三人/);
  await assert.rejects(act(4,"enter",{id,card}),/已滿/);
  await assert.rejects(act(2,"search",{id}),/小隊長/);
  assert.equal((await act(7,"queue",{card})).waiting,1);
  assert.ok((await act(1,"search",{id})).party.queued);
  const other=await trio(act,4);
  const {code}=await act(4,"search",{id:other});
  for(let i=1;i<=6;i++){
    assert.equal((await act(i,"squad")).code,code);
    const r=await store.baseball(key(i),{op:"join",code},()=>now,"id"+i) as any;
    assert.equal(r.squad,true);assert.equal(r.war,false);
    assert.equal(r.players.find((p:any)=>p.me).seat<3,i<=3);
    assert.ok(!JSON.stringify(r).includes(id));
  }
  await assert.rejects(store.baseball(key(1),{op:"again",code},()=>now,"id1"),/重新配對/);
  assert.equal((await act(7,"check")).waiting,1);
});
test("小隊可取消、逾時會撤銷準備，隊員離開停止配對，隊長退出解散",async()=>{
  const {act}=await setup();
  const id=await trio(act,1);
  await act(1,"search",{id});
  assert.equal((await act(3,"stop",{id})).party.queued,false);
  await assert.rejects(act(1,"search",{id}),/三名/);
  for(let n=1;n<=3;n++)await act(n,"prepare",{id,card,ready:true});
  await act(1,"search",{id});
  assert.equal((await act(2,"squad",{},now+19000)).party.queued,false);
  await act(3,"exit",{id},now+20000);
  assert.equal((await act(1,"squad",{},now+21000)).party.players.length,2);
  await act(1,"exit",{id},now+22000);
  assert.equal((await act(2,"squad",{},now+22000)).party,null);
});
test("公會戰只配不同公會，個人和團體結算各一次，跨月清榜，賽後保留小隊",async()=>{
  const {act,load,store}=await setup();
  await assert.rejects(act(1,"form",{card,war:true}),/公會/);
  for(const i of [1,4]){
    const {guild}=await act(i,"found",{name:i===1?"台中隊":"台北隊"});
    for(let n=i+1;n<=i+2;n++)await act(n,"join",{code:guild.code});
  }
  const id=await trio(act,1,true);
  await assert.rejects(act(7,"enter",{id,card}),/同公會/);
  await assert.rejects(act(1,"leave",{code:(await load(1)).guild!.code}),/公會戰/);
  await act(1,"search",{id});
  const other=await trio(act,4,true);
  const {code}=await act(4,"search",{id:other});
  let t=now;
  const poll=()=>store.baseball(key(1),{op:"poll",code},()=>t,"id1") as Promise<any>;
  let r=await poll();
  assert.ok(r.war);assert.ok(!JSON.stringify(r).includes((await load(1)).guild!.code));
  for(let i=0;i<80&&!r.finished;i++){t+=10000;r=await poll()}
  assert.ok(r.finished);
  await poll();
  const board=(await load(1,t)).wars;
  assert.equal(board.length,2);assert.ok(board.every(x=>x.games===1));
  assert.ok(board[0].points===3||board[0].points===1);
  assert.equal((await load(2,Date.UTC(2027,1,1))).wars.length,0);
  assert.equal((await act(1,"squad",{},t)).party.id,id);
});

test("同一公會的兩支小隊不能互刷，公會戰和一般三排互不配對",async()=>{
  const {act}=await setup();
  const {guild}=await act(1,"found",{name:"東區隊"});
  for(let i=2;i<=6;i++)await act(i,"join",{code:guild.code});
  const id=await trio(act,1,true);
  await act(1,"search",{id});
  const war=await trio(act,4,true);
  assert.equal((await act(4,"search",{id:war})).party.queued,true);
  await act(4,"exit",{id:war});
  const normal=await trio(act,4,false);
  assert.equal((await act(4,"search",{id:normal})).party.queued,true);
  assert.equal((await act(1,"squad")).party.queued,true);
  assert.equal((await act(1,"squad",{},now+181000)).party,null);
});

test("只有雙向好友可看到即時狀態，30 秒後離線；過期、已滿或婉拒的邀請不再通知",async()=>{
  const {act}=await setup();
  const status=async(at=now)=>(await act(1,"squad",{},at)).friends[0].presence;
  await act(2,"pulse");
  await act(1,"request",{name:"球員2"});
  assert.equal(await status(),undefined);
  await act(2,"accept",{name:"球員1"});
  assert.equal(await status(),"online");
  await act(2,"pulse",{playing:true});
  assert.equal(await status(),"playing");
  assert.equal(await status(now+31000),"offline");
  await act(2,"pulse");
  const id=(await act(2,"form",{card})).party.id;
  assert.equal(await status(),"party");
  await act(2,"invite",{name:"球員1"});
  const notification=(await act(1,"pulse")).invites[0];
  assert.deepEqual(notification,{name:"球員2",id,war:false,sent:now});
  assert.deepEqual((await act(1,"pulse",{},now+181000)).invites,[]);
  await act(1,"decline",{id});
  assert.deepEqual((await act(1,"pulse")).invites,[]);
  await act(2,"invite",{name:"球員1"});
  for(const n of [3,4])await act(n,"enter",{id,card});
  assert.deepEqual((await act(1,"pulse")).invites,[]);
  for(const n of [2,3,4])await act(n,"prepare",{id,card,ready:true});
  await act(2,"search",{id});
  assert.equal(await status(),"searching");
});
test("公會聊天室由伺服器核對成員、入會時間、長度、頻率與重送",async()=>{
  const {act}=await setup();
  const guild=(await act(1,"found",{name:"東區隊"})).guild.code;
  const say=(n:number,text:string,i:number,offset=0)=>act(n,"say",{guild,text,nonce:String(i).padStart(24,"0")},now+offset);
  await say(1,"歡迎大家",1);
  await act(2,"join",{code:guild},now+10);
  await act(3,"found",{name:"南區隊"});
  await assert.rejects(act(3,"chat",{guild}),/公會/);
  await assert.rejects(say(3,"跨隊發言",2),/公會/);
  await assert.rejects(say(2,"  ",2),/140/);
  await assert.rejects(say(2,"棒".repeat(141),2),/140/);
  await say(2,"  一起打球  ",2,15);
  assert.equal((await say(2,"重送",2,20)).messages.length,1);
  await assert.rejects(say(2,"太快",3,21),/間隔/);
  const chat=(await say(2,"晚上八點",3,2022)).messages;
  assert.deepEqual(chat.map((m:any)=>m.text),["一起打球","晚上八點"]);
  assert.equal(chat[0].name,"球員2");
  const messages=(await act(1,"chat",{guild})).messages;
  assert.equal(messages.length,3);
  assert.ok(!JSON.stringify(messages).includes("id2"));
  await act(2,"leave",{code:guild});
  await assert.rejects(act(2,"chat",{guild}),/公會/);
  await assert.rejects(say(2,"退會",4,5022),/公會/);
});
test("公會戰獎章以實際出賽與歷史名次結算，轉隊不能重領，跨月失效",async()=>{
  const {pool,load,act}=await setup();
  for(let i=0;i<3;i++){
    const code="G"+i;
    await pool.query("insert into tl_ball_wars(game,guild,ended,points,title) values($1,$2,$3,$4,$5)",["g"+i,code,now,3-i,"戰隊"+i]);
    for(let j=1;j<=3;j++)await pool.query("insert into tl_baseball_results(game,uid,delta,won,lost,hits,hr,ended,active,war_guild) values($1,$2,20,1,0,1,0,$3,$4,$5)",["r"+i,"id"+j,now,j!==3,j===1?"G0":"G1"]);
  }
  const [one,three]=(await load(1)).warRewards;
  assert.equal(three.value,3);
  await act(1,"claim",{id:one.id,amount:888});
  assert.equal((await act(1,"claim",{id:three.id})).medals,80);
  await assert.rejects(act(3,"claim",{id:one.id}),/未完成/);
  const jan=now+1100;
  const prize=(await load(1,jan)).warRewards[2];
  assert.match(prize.label,/戰隊0 第 1 名/);
  assert.equal((await load(2,jan)).warRewards[2].amount,150);
  assert.equal((await load(3,jan)).warRewards.length,2);
  assert.equal((await act(1,"claim",{id:prize.id},jan)).medals,280);
  await act(1,"found",{name:"換隊了"},jan);
  await assert.rejects(act(1,"claim",{id:prize.id},jan),/已領取/);
  await assert.rejects(act(2,"claim",{id:prize.id},Date.UTC(2027,1,2)),/過期/);
});

test("聊天只回最近 50 則，按發送順序顯示，解散後新同名球隊無法讀取舊訊息",async()=>{
  const {pool,act}=await setup();
  const name="晨光隊",guild=(await act(1,"found",{name})).guild.code;
  for(let i=0;i<52;i++)await pool.query("insert into tl_ball_chat(guild,author,stamp,body,nonce) values($1,$2,$3,$4,$5)",[guild,"id1",now+i,"留言"+i,"k"+i]);
  const {messages}=await act(1,"chat",{guild},now+100);
  assert.equal(messages.length,50);
  assert.equal(messages[0].text,"留言2");
  assert.equal(messages.at(-1).text,"留言51");
  await act(1,"leave",{code:guild},now+200);
  const next=await act(2,"found",{name},now+300);
  assert.deepEqual((await act(2,"chat",{guild:next.guild.code},now+301)).messages,[]);
});

import {deliver} from "./games/ball-push.ts";
import webpush from "web-push";
import {randomBytes} from "node:crypto";
test("雙向好友才能私訊，未讀、重送和解除好友後的對話隔離",async()=>{
  const {act}=await setup();
  const name="球員2",other={name:"球員1"};
  await act(1,"request",{name});
  await assert.rejects(act(1,"dm",{name}),/好友/);
  await act(2,"accept",other);
  const {channel}=await act(1,"dm",{name});
  const msg={name,channel,nonce:"f".repeat(24),text:"今晚一起打球？"};
  await act(1,"dmSend",msg);await act(1,"dmSend",msg);
  await assert.rejects(act(1,"dmSend",{...msg,nonce:"a".repeat(24)}),/太快/);
  await assert.rejects(act(3,"dm",{name,channel}),/好友/);
  assert.equal((await act(2,"pulse")).unread[0].count,1);
  const {messages}=await act(2,"dm",other);
  assert.equal(messages.length,1);assert.equal(messages[0].text,msg.text);
  assert.deepEqual((await act(2,"pulse")).unread,[]);
  await act(1,"remove",{name});
  await act(1,"request",{name});await act(2,"accept",other);
  await assert.rejects(act(1,"dmSend",msg),/變更/);
  assert.deepEqual((await act(2,"dm",other)).messages,[]);
});
test("公會勝場升級與個人獎章商店，不能重複扣款",async()=>{
  const {act,load,pool}=await setup();
  const item="sun";
  await assert.rejects(act(1,"buy",{item}),/公會/);
  const {guild}=await act(1,"found",{name:"風城隊"});
  await assert.rejects(act(1,"buy",{item:"bolt"}),/等級/);
  await assert.rejects(act(1,"buy",{item}),/獎章/);
  await act(1,"claim",{id:(await load(1)).missions[0].id});
  await act(1,"buy",{item});
  await assert.rejects(act(1,"buy",{item}),/擁有/);
  assert.equal((await load(1)).medals,0);
  assert.equal((await load(1)).shop[0].equipped,true);
  await act(1,"hideStyle",{item});assert.equal((await load(1)).shop[0].equipped,false);
  await act(1,"wear",{item});
  for(const game of ["a","b"])await pool.query("insert into tl_ball_wars(game,guild,ended,points) values($1,$2,$3,3)",[game,guild.code,now]);
  assert.equal((await load(1)).guild!.level,2);
});
test("手機訂閱只收公開金鑰，模擬推播加密、限頻、失效清除與退訂",async()=>{
  const {act,pool}=await setup();
  const endpoint="https://fcm.googleapis.com/fcm/send/example";
  const sub={endpoint,p256dh:webpush.generateVAPIDKeys().publicKey,auth:randomBytes(16).toString("base64url")};
  await assert.rejects(act(1,"pushOn",{...sub,endpoint:"https://example.org/fcm/send"}),/支援/);
  await act(1,"pushOn",sub);
  const info=await act(1,"pushInfo",{endpoint});
  assert.deepEqual(Object.keys(info).sort(),["enabled","key"]);assert.ok(info.enabled);
  assert.equal((await act(2,"pushInfo",{endpoint})).enabled,false);
  const send:typeof webpush.sendNotification=async(device,payload,options)=>{
    assert.equal(payload,JSON.stringify({kind:"mail"}));
    assert.ok(webpush.generateRequestDetails(device,payload,options).body);
    return {statusCode:201,headers:{},body:""};
  };
  assert.equal(await deliver(pool as any,"id1","mail",now,endpoint,send),1);
  assert.equal(await deliver(pool as any,"id1","mail",now+2000,endpoint,send),0);
  await deliver(pool as any,"id1","mail",now+20000,endpoint,async()=>{throw {statusCode:410}});
  assert.equal((await act(1,"pushInfo",{endpoint})).enabled,false);
  await act(1,"pushOn",sub);await act(1,"pushOff",{endpoint});
  assert.equal((await act(1,"pushInfo",{endpoint})).enabled,false);
});
