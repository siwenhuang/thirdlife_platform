import {init,signIn,token} from "./session.ts";

type Player={nick:string;number:number;games:number;wins:number;role:number;mastery:number[];skill:number;learned:number[];builds:number[][];paths:number[][]};
type Remote={uid:string;nickname:string;rev:number;profile:Player|null;saved:number};
type Pending={owner:string;rev:number;profile:Player};
const url="/api/basketball/profile", current="thirdlife.court.active";
const key=(id:string)=>"thirdlife.court.waiting."+id;
const encode=(p:Player)=>JSON.stringify(p,Object.keys(p).sort());
let owner="",rev=0,caption="雲端存檔",out="",busy=false,blocked=false,booting=false;
let pending:Pending|null=null,dialog:HTMLDialogElement,guest:Player,epoch=0;
let started:Promise<boolean>|undefined;

function remember(value:string){
  try{if(value)sessionStorage.setItem(current,value);else sessionStorage.removeItem(current)}catch{}
}
function read(id:string):Pending|null{
  try{
    const item=JSON.parse(localStorage.getItem(key(id))||"null");
    return item?.owner===id&&item.profile&&Number.isInteger(item.rev)?item:null;
  }catch{return null}
}
function discard(copy:Pending){
  try{
    if(JSON.stringify(read(copy.owner))===JSON.stringify(copy))localStorage.removeItem(key(copy.owner));
  }catch{}
}
function cache(copy:Pending){
  try{localStorage.setItem(key(copy.owner),JSON.stringify(copy));return true}catch{return false}
}
async function login(){
  const r=await fetch("/api/basketball/config",{signal:AbortSignal.timeout(6500)});
  if(!r.ok)throw Error("無法連線至第三人生");
  window.TL=await r.json();
  return init();
}
async function load(id?:string):Promise<Remote>{
  const r=await fetch(url,{headers:{authorization:"Bearer "+await token(id)},signal:AbortSignal.timeout(8000)});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||"無法讀取雲端球員");
  if(id&&data.uid!==id)throw Error("帳號已變更，請重新整理");
  return data;
}
async function flush(){
  if(busy||!owner||blocked||!pending)return;
  busy=true;
  caption="雲端同步中";
  try{
    while(pending){
      const copy:Pending=pending;
      const r=await fetch(url,{method:"POST",keepalive:true,signal:AbortSignal.timeout(8500),
        headers:{authorization:"Bearer "+await token(copy.owner),"content-type":"application/json"},
        body:JSON.stringify(copy)});
      if(!r.ok){
        blocked=r.status===409||r.status===403;
        caption=r.status===409?"存檔有衝突":r.status===403?"請確認帳號":r.status===400?"資料有誤":"尚未同步";
        return;
      }
      rev=(await r.json()).rev;
      if(pending===copy){discard(copy);pending=null}
      else {
        pending.rev=rev;
        cache(pending);
      }
    }
    caption="雲端已同步";
  }catch{caption="尚未同步"}finally{busy=false}
}
export function save(raw:string){
  if(!owner)return false;
  pending={owner,rev,profile:JSON.parse(raw)};
  const ok=cache(pending);
  void flush();
  return ok;
}
window.addEventListener("online",()=>void flush());
window.addEventListener("focus",()=>void flush());
export function label(){return caption}
export function take(){
  const v=out;
  if(v){out="";dialog?.close()}
  return v;
}
function use(data:Remote,player:Player,upload=false){
  owner=data.uid;rev=data.rev;blocked=false;pending=null;
  remember(owner);
  caption="雲端已同步";
  out=JSON.stringify(player);
  if(upload)save(out);
  booting=false;
}
function local(){
  ++epoch;
  if(booting||owner){
    remember("");
    owner="";pending=null;blocked=false;rev=0;caption="雲端存檔";
    out="guest";
  }
  booting=false;
  dialog?.close();
}
function panel(heading:string,detail:string){
  if(!dialog){
    dialog=document.createElement("dialog");
    dialog.id="court-cloud";
    dialog.setAttribute("aria-labelledby","court-title");
    const style=document.createElement("style");
    style.textContent=`
    #court-cloud{background:#0d1c35;color:#eff6ff;border:1px solid #486382;border-radius:20px;width:min(620px,87vw);max-height:83vh;margin:auto;padding:clamp(16px,3vw,34px);font:17px/1.55 system-ui,sans-serif;box-shadow:0 24px 90px #020919bb;box-sizing:border-box;overflow:auto}
    #court-cloud::backdrop{background:#030c1dc9}
    #court-cloud h2{margin:10px 0 4px;color:white;font-size:26px}
    #court-cloud small{letter-spacing:1px;color:#57f1d9;font-weight:700}
    #court-cloud p{margin:0 0 18px;color:#c1d1e7}
    #court-cloud section{padding:13px 17px;margin:9px 0;background:#1a3251;border-radius:10px;white-space:pre-line}
    #court-cloud button,#court-cloud a{font:600 16px/1.5 system-ui;display:inline-block;background:#2b486b;border:0;border-radius:10px;margin:12px 9px 0 0;padding:11px 16px;color:white;cursor:pointer;text-decoration:none}
    #court-cloud .go{background:#ffce45;color:#0b1931}
    #court-cloud button:focus-visible,#court-cloud a:focus-visible{outline:3px solid #53f5df}
    `;
    document.head.append(style);
    document.body.append(dialog);
    dialog.oncancel=e=>{e.preventDefault();closePanel()};
  }
  dialog.replaceChildren();
  line("small","第三人生   /   天台鬥牛");
  line("h2",heading).id="court-title";
  line("p",detail);
  if(!dialog.open)dialog.showModal();
}
export function reset(){local();out=""}
function closePanel(){
  if(searching){void cancelRank();return}
  if(booting)local();
  else{++epoch;dialog.close()}
}
function line(tag:string,content:string){
  const el=document.createElement(tag);
  el.textContent=content;dialog.append(el);return el;
}
function button(title:string,click:()=>void,primary=false){
  const b=line("button",title);
  b.onclick=click;
  if(primary)b.className="go";
}
function card(title:string,p:Player){
  const level=Math.min(20,1+Math.floor((p.games*60+p.wins*25+(p.games?40:0))/100));
  const position=["PG","SG","SF","PF","C"][p.role];
  line("section",title+"    /    Lv."+level+"   "+position+"   #"+p.number+"   "+p.nick+"\n"+
    p.games+" 場   "+p.wins+" 勝    ·    "+["疾風步","弧光三分","雷霆扣籃"][p.skill]+" Lv."+(1+p.mastery[p.skill])+"    ·    已分配 "+p.builds[p.role].reduce((a,b)=>a+b,0)+" 點");
}
function accountLink(){
  const a=line("a","第三人生帳號頁") as HTMLAnchorElement;
  a.href="/account";a.target="_blank";a.rel="noopener";
}
function choose(data:Remote){
  const draft=pending??read(data.uid);
  const cloud=data.profile;
  const edited=draft&&cloud&&encode(draft.profile)===encode(cloud);
  if(draft&&edited){discard(draft);pending=null}
  const waiting=draft&&!edited?draft:null;
  if(booting&&cloud&&!waiting){use(data,cloud);return}
  if(booting&&waiting&&waiting.rev===data.rev){use(data,waiting.profile,true);return}
  const candidate=waiting?.profile??(!owner&&guest.learned.length?guest:null);
  panel(data.nickname+" 的雲端存檔",waiting?"找到尚未同步的進度，請選擇要繼續使用的球員。":
    owner?"編輯、培養和完賽時會自動同步。切回訪客後，原本的訪客存檔仍可使用。":
    "啟用後，編輯、培養和完賽會自動同步。原本的訪客存檔會分開保留。");
  if(cloud)card("雲端 · "+new Date(data.saved).toLocaleDateString("zh-TW"),cloud);
  if(candidate)card(waiting?"此裝置待同步":"本機訪客",candidate);
  if(!cloud&&!candidate)line("section","目前沒有球員。請先返回遊戲建立球員，再將進度匯入帳號。");
  if(cloud)button("使用雲端球員",()=>{
    if(!waiting)return use(data,cloud);
    panel("捨棄尚未同步的進度？","確認後會使用雲端版本，清除此裝置上這份待同步的帳號存檔。");
    card("雲端",cloud);
    button("確認讀取",()=>{discard(waiting);use(data,cloud)},true);
    button("返回",()=>choose(data));
  },true);
  if(candidate)button(cloud?"改用這台的進度":"匯入帳號",()=>{
    if(!cloud)return use(data,candidate,true);
    panel("確認取代雲端球員？","會以這份進度取代目前雲端版本，兩份戰績不會相加。");
    card("即將寫入",candidate);
    button("確認取代",()=>use(data,candidate,true),true);
    button("返回",()=>choose(data));
  },!cloud);
  if(owner||booting)button("切回訪客",local);
  if(!booting)button("關閉",closePanel);
}
async function show(id?:string){
  const ticket=++epoch;
  panel("讀取第三人生帳號","正在確認登入狀態與存檔版本…");
  button(booting?"使用訪客":"取消",closePanel);
  try{
    const timeout=new Promise<never>((_,reject)=>setTimeout(()=>reject(Error("連線逾時，請稍後重試")),12000));
    const ok=await Promise.race([started??=login(),timeout]);
    if(ticket!==epoch)return;
    if(!ok){
      panel("登入後跨裝置接續","用第三人生帳號登入。首次使用請到帳號頁設定平台暱稱。");
      button("登入第三人生",()=>void signIn().catch(()=>{line("p","登入未完成，可改從帳號頁登入後重新整理。")}),true);
      accountLink();
      button(booting?"使用訪客":"關閉",closePanel);
      return;
    }
    const data=await load(id);
    if(ticket===epoch)choose(data);
  }catch(e){
    if(ticket!==epoch)return;
    started=undefined;
    panel("無法讀取雲端存檔",e instanceof Error?e.message:"請稍後重試");
    button("重試",()=>void show(id),true);
    accountLink();
    if(booting||owner)button("切回訪客",local);
    if(!booting)button("關閉",closePanel);
  }
}
export function open(raw:string){
  if(busy){panel("同步中","請稍候再查看雲端存檔。");button("關閉",closePanel);return}
  guest=JSON.parse(raw);
  void show(owner||undefined);
}
export function resume(raw:string){
  guest=JSON.parse(raw);
  let id="";
  try{id=sessionStorage.getItem(current)||""}catch{}
  if(!id)return false;
  booting=true;
  void show(id);
  return true;
}

let searching=false;
const rankPath="/api/basketball/rank";
async function ranking(action?:string){
  const r=await fetch(rankPath,{method:action?"POST":"GET",
    headers:{authorization:"Bearer "+await token(owner),"content-type":"application/json"},
    body:action?JSON.stringify({owner,rev,action}):undefined,signal:AbortSignal.timeout(8500)});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||"排位連線失敗");
  return data;
}
function joinCourt(data:any){
  searching=false;
  out="rank:"+data.room+":"+data.ticket;
  ++epoch;
}
function rankError(err:unknown){
  searching=false;
  panel("排位賽",err instanceof Error?err.message:"連線中斷，請稍後再試");
  button("返回",closePanel);
}
async function cancelRank(){
  if(!searching)return;
  searching=false;
  ++epoch;
  panel("確認配對狀態","若已成局，會直接帶你進場。");
  try{
    const d=await ranking("cancel");
    if(d.state==="ready")joinCourt(d);
    else if(d.state==="forming")void search("poll");
    else dialog.close();
  }catch(e){rankError(e)}
}
async function search(action:string){
  const ticket=++epoch;
  searching=true;
  const start=Date.now();
  panel("正在配對","優先尋找積分接近的對手，六人到齊後自動開賽。");
  const live=line("section","正在尋找球員…");
  button("取消配對",()=>void cancelRank());
  try{
    while(searching&&ticket===epoch){
      const data=await ranking(action);
      if(ticket!==epoch)return;
      if(data.state==="ready")return joinCourt(data);
      if(data.state==="idle"||data.state==="active")throw Error(data.state==="active"?"已有進行中的對局，請回原分頁重連。":"配對已失效，請重新排隊。");
      live.textContent=data.state==="forming"?"6 / 6   正在建立球場":data.count+" / 6   ·   已等待 "+Math.floor((Date.now()-start)/1000)+" 秒";
      action="poll";
      await new Promise(r=>setTimeout(r,1700));
    }
  }catch(e){if(ticket===epoch)rankError(e)}
}
export async function rank(){
  if(!owner||busy||pending||blocked){
    panel("六人排位賽",!owner?"請先建立球員，在「雲端存檔」登入第三人生並匯入或載入球員。":"請先完成雲端同步，再加入排位賽。");
    button("返回",closePanel,true);
    return;
  }
  const ticket=++epoch;
  panel("排位賽","讀取積分中…");
  try{
    const d=await ranking();
    if(ticket!==epoch)return;
    const tier=d.points>=1600?"巔峰":d.points>=1400?"鑽石":d.points>=1200?"黃金":d.points>=1000?"白銀":"青銅";
    panel("3 × 3   /   排位賽","六人真人對戰。自動分隊，開賽後不能換位或用電腦補位。");
    line("section",tier+"    "+d.points+" 分     /     "+d.wins+" 勝   "+d.losses+" 敗"+(d.delta?"    ·    上場 "+(d.delta>0?"+":"")+d.delta:""));
    line("p","勝 +20，敗 −20。開賽後主動離場或斷線超過 45 秒，僅離場者扣 25 分並記一敗。");
    button("開始配對",()=>void search("join"),true);
    button("返回",closePanel);
  }catch(e){if(ticket===epoch)rankError(e)}
}
