// Only run against the disposable local DEV_AUTH platform in CI.
import assert from "node:assert/strict";
import {chromium} from "playwright-core";
const host="http://127.0.0.1:18907",url=host+"/games/basketball";
const api=async(path,body)=>{
  const r=await fetch(host+path,{method:body?"POST":"GET",headers:{authorization:"Bearer dev:hoops","content-type":"application/json"},
    body:body?JSON.stringify(body):undefined});
  assert.ok(r.ok,"local test API "+path+" "+r.status);
  return r.json();
};
const profile=()=>api("/api/basketball/profile");
await api("/api/me",{nickname:"Hoops"});
const launch=()=>chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader","--use-angle=swiftshader","--disable-dev-shm-usage"]});
const browser=await launch();
let second;
async function ready(p){
  await p.locator("#status").waitFor({state:"detached",timeout:90000});
  await p.waitForTimeout(4200);
}
async function page(instance=browser){
  const p=await instance.newPage({viewport:{width:1280,height:720}});
  p.on("pageerror",e=>console.log("JS error",e.message.slice(0,170)));
  p.on("console",e=>{if(e.type()==="error")console.log("Chrome error",e.text().slice(0,200))});
  await p.addInitScript(()=>localStorage.setItem("tl-dev","hoops"));
  await p.goto(url,{timeout:60000});
  await ready(p);
  return p;
}
async function click(p,x,y){
  await p.mouse.click(x,y,{delay:180});
  await p.waitForTimeout(1900);
}
async function choose(p,name){
  await p.getByRole("button",{name,exact:true}).click({timeout:38000});
  await p.waitForTimeout(2300);
}
async function open(p){
  await click(p,1030,106);
  await p.locator("#court-cloud[open]").waitFor({timeout:6000});
}
async function status(p,label){
  await p.waitForFunction(expected=>window.CourtCloud.label()===expected,label,{timeout:35000});
}
try{
  const a=await page();
  await click(a,1025,198);
  await click(a,945,617);
  await click(a,428,608);
  await click(a,542,163);
  await click(a,1080,647);
  await click(a,631,607);
  await click(a,489,235);
  await click(a,190,383);
  await click(a,495,234);
  await click(a,1060,617);
  await open(a);
  await choose(a,"匯入帳號");
  await status(a,"雲端已同步");
  const original=await profile();
  assert.equal(original.rev,1);
  assert.deepEqual(original.profile.kit,[1,0,0,1,0,0]);
  console.log("PASS: equipped shoe and potential rune synced to account");
  await click(a,933,610);
  await choose(a,"開始配對");
  await a.getByText(/1 \/ 6/).waitFor({timeout:15000});
  await choose(a,"取消配對");
  await a.locator("#court-cloud[open]").waitFor({state:"hidden",timeout:10000});
  console.log("PASS: real browser joined and cancelled the ranked queue");
  assert.deepEqual(original.profile.builds[0],[2,1,0,0,0,0]);
  console.log("PASS: guest player imported using platform account");
  await a.reload();
  await ready(a);
  await status(a,"雲端已同步");
  console.log("PASS: first browser resumed its account after reload");
  // Two simultaneous software WebGL scenes compete for the CI runner's CPU.
  // Keep the stale page and its revision alive without rendering it.
  const session=await a.context().newCDPSession(a);
  await session.send("Page.setWebLifecycleState",{state:"frozen"});
  // A frozen tab can stall another software WebGL context in the same
  // GPU process. Use separate Chrome processes as on two physical devices.
  second=await launch();
  const b=await page(second);
  await open(b);
  await choose(b,"使用雲端球員");
  await status(b,"雲端已同步");
  console.log("PASS: second account session loaded");
  await click(b,428,608);
  await click(b,430,166);
  // The tree starts on ball handling. Select shooting before raising 3PT.
  await click(b,160,239);
  await click(b,533,407);
  await click(b,1080,647);
  await status(b,"雲端已同步");
  const changed=await profile();
  assert.equal(changed.rev,2);
  assert.deepEqual(changed.profile.kit,[1,0,0,1,0,0]);
  assert.deepEqual(changed.profile.builds[0],[0,0,0,1,0,0]);
  console.log("PASS: second browser restored player and saved a new allocation");
  await second.close();
  second=null;
  await session.send("Page.setWebLifecycleState",{state:"active"});
  await a.bringToFront();
  await a.waitForTimeout(2300);
  await click(a,428,608);
  await click(a,430,166);
  await click(a,1080,647);
  await status(a,"存檔有衝突");
  assert.equal((await profile()).rev,2);
  await open(a);
  await choose(a,"使用雲端球員");
  await choose(a,"確認讀取");
  await status(a,"雲端已同步");
  await open(a);
  await choose(a,"切回訪客");
  await status(a,"雲端存檔");
  await open(a);
  const text=await a.locator("#court-cloud").innerText();
  assert.ok(text.includes("已分配 3 點")&&text.includes("已分配 1 點"));
  console.log("PASS: conflict protected newer progress, original guest player retained");
}finally{await Promise.all([browser.close(),second?.close()])}
