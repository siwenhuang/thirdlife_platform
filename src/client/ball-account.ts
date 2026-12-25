// 共用平台登入。遊客和各帳號的待同步資料分開，不讓舊分頁覆蓋另一台裝置。
import {init,token} from "./session.ts";
const url="/api/baseball/profile";
let owner="",rev=0,pending="",running=false,conflict=false;
let report:(message:string,action:string)=>void=()=>{};
const localKey=()=>"thirdlife.ball.pending."+owner;

export async function headers():Promise<Record<string,string>>{
  return owner?{authorization:"Bearer "+await token(owner)}:{};
}
async function profile(){
  const res=await fetch(url,{headers:{authorization:"Bearer "+await token(owner)},signal:AbortSignal.timeout(8000)});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||"無法讀取雲端存檔");
  if(owner&&data.uid!==owner)throw Error("帳號已切換，請重新整理");
  return data;
}
export async function start(status:typeof report){
  report=status;
  const config=await fetch("/api/baseball/config",{signal:AbortSignal.timeout(6000)});
  if(!config.ok)throw Error("無法連接第三人生");
  window.TL=await config.json();
  let timeout:number|undefined;
  try{
    const wait=new Promise<never>((_,reject)=>{timeout=window.setTimeout(()=>reject(Error("連接帳號逾時")),10000)});
    if(!await Promise.race([init(),wait]))return null;
  }finally{window.clearTimeout(timeout)}
  const data=await profile();
  owner=data.uid;rev=data.rev;
  try{
    const raw=localStorage.getItem(localKey());
    if(raw){
      const cached=JSON.parse(raw);
      if(cached.owner===owner&&cached.profile){
        pending=JSON.stringify(cached.profile);
        if(pending===JSON.stringify(data.profile))clear(pending);
        else if(cached.rev!==rev){conflict=true;data.alternative=cached.profile}
        else data.profile=cached.profile;
      }
    }
  }catch{}
  return data;
}
function clear(snapshot:string){
  pending="";
  try{
    const stored=JSON.parse(localStorage.getItem(localKey())||"null");
    if(JSON.stringify(stored?.profile)===snapshot)localStorage.removeItem(localKey());
  }catch{}
}
function cache(){
  try{
    localStorage.setItem(localKey(),JSON.stringify({owner,rev,profile:JSON.parse(pending)}));
  }catch{}
}
export function save(value:unknown){
  if(!owner)return;
  pending=JSON.stringify(value);cache();void flush();
}
export async function flush(){
  if(!owner||running||conflict||!pending)return;
  running=true;
  report("同步中","");
  try{
    while(pending){
      const snapshot=pending;
      const r=await fetch(url,{method:"POST",headers:{...await headers(),"content-type":"application/json"},
        body:JSON.stringify({owner,rev,profile:JSON.parse(snapshot)}),signal:AbortSignal.timeout(8500),keepalive:true});
      const data=await r.json();
      if(!r.ok){
        if(r.status===409)conflict=true;
        throw Error(data.error||"無法儲存");
      }
      rev=data.rev;
      if(pending===snapshot)clear(snapshot);
      else cache();
    }
    report("已同步","");
  }catch(err){
    report(conflict?"存檔有衝突":err instanceof Error&&err.message.includes("帳號")?"帳號已變更，請重新整理":"尚未同步",conflict?"resolve":"retry");
  }finally{running=false}
}
export async function latest(){return profile()}
export function resolve(data:any,local:boolean){
  if(data.uid!==owner||!conflict)throw Error("請重新載入存檔");
  rev=data.rev;conflict=false;
  if(local){cache();void flush()}
  else{clear(pending);report("已同步","")}
}
