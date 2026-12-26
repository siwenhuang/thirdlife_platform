// 守備和跑壘共用同一份模擬。座標為球場投影，時間是擊球後的毫秒。
// 客戶端只送方向或目的地，球權、移速及到壘先後由房間時計決定。
export type Point={x:number;y:number};
export const bases=[{x:400,y:391},{x:594,y:272},{x:400,y:219},{x:206,y:272},{x:400,y:391}];
export const spots=[[400,403],[400,278],[568,261],[478,218],[321,218],[233,261],[177,176],[400,152],[623,176]].map(([x,y])=>({x,y}));
export const duration=11900;
export const reach=38;
export const diveTime=700,diveReach=54;
export function diving(d:Defender,t:number){
 return d.dive!=null&&t>=d.dive&&t<d.dive+diveTime
}
export function catchRadius(d:Defender,t:number){
 if(!diving(d,t))return d.glove>=t?reach:0;
 const age=t-d.dive!;
 return age>=275&&age<=450?diveReach:0
}
export const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,(a.y-b.y)*1.72);
const mix=(a:Point,b:Point,t:number)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const clamp=(n:number,min=0,max=1)=>Math.max(min,Math.min(max,n));
export function route(n:number){
 const i=Math.min(3,Math.floor(n));return mix(bases[i],bases[i+1],n-i)
}
type Runner={id:number;seat:number;pos:number;goal:number;safe:number;out:boolean;dash:number;manual:boolean;arrived?:number};
type Defender=Point&{seat:number;spot:number;target:Point|null;glove:number;last:number;dive?:number;left?:boolean};
type Pass={from:Point;base:number;start:number;end:number};
type Fair='ground'|'hit'|'fly';
export type Live={
 kind:Fair;side:number;t:number;drop:Point;stop:Point;landing:number;
 runners:Runner[];fielders:Defender[];cpu:boolean;assist?:boolean;holder:number;pass:Pass|null;
 taken:number;bag:number;flyOut:boolean;outs:number;forceThird:boolean;
 note:string;noteAt:number;quiet:number;done:boolean;
};
export function startLive(kind:Fair,dir:number,side:number,batter:number,occupied:boolean[],owners:number[],outs:number,human:number[]):Live{
 const ground=kind==='ground',fly=kind==='fly';
 const stop={x:400+dir*(ground?183:277),y:ground?212+Math.abs(dir)*39:154+Math.abs(dir)*25};
 const drop=ground?mix(bases[0],stop,.76):fly?stop:mix(bases[0],stop,.81);
 const defense=human.filter(n=>Math.floor(n/3)!==side);
 const sorted=spots.map((p,i)=>({i,d:dist(p,stop)})).filter(o=>o.i>=2).sort((a,b)=>a.d-b.d);
 const cpu=!defense.length;
 const fielders:Defender[]=(cpu?[-1]:defense).map((seat,i)=>{
  const spot=sorted[i].i;
  return {...spots[spot],seat,spot,target:cpu?stop:null,glove:cpu?duration:0,last:-100}
 });
 const runners:Runner[]=[];
 for(let i=3;i>=0;i--){
  if(i&&!occupied[i-1])continue;
  const seat=i?(owners[i-1]??-1):batter;
  const extra=kind==='hit'&&!human.includes(seat)&&Math.abs(dir)>.39;
  runners.push({id:i,seat,pos:i,safe:i,goal:Math.min(4,i+(extra?2:1)),dash:0,out:false,manual:false});
 }
 return {side,t:0,kind,drop,stop,landing:fly?3000:ground?1610:2120,
  fielders,runners,cpu,holder:-1,pass:null,taken:0,bag:0,flyOut:false,outs,
  forceThird:false,note:'',noteAt:-2000,quiet:0,done:false}
}
export function ballAt(s:Live){
 const p=s.pass;
 if(p){
  const u=clamp((s.t-p.start)/(p.end-p.start));
  return {...mix(p.from,bases[p.base],u),z:14+Math.sin(u*Math.PI)*36}
 }
 if(s.holder>=0){
  const {x,y}=s.fielders[s.holder];return {x,y,z:17}
 }
 const u=clamp((s.t-310)/(s.landing-310));
 if(u<1)return {...mix(bases[0],s.drop,u),z:9+Math.sin(Math.PI*u)*(s.kind==='fly'?119:s.kind==='hit'?53:6)};
 const v=clamp((s.t-s.landing)/900);
 return {...mix(s.drop,s.stop,v*(2-v)),z:5+Math.abs(Math.sin(v*3*Math.PI))*(1-v)*13}
}
function info(s:Live,text:string){s.note=text;s.noteAt=s.t}
function forced(s:Live,r:Runner){
 if(r.safe!==r.id)return false;
 for(let i=0;i<r.id;i++)if(!s.runners.some(a=>!a.out&&a.id===i))return false;
 return true
}
function retire(s:Live,r:Runner,force:boolean){
 r.out=true;s.outs++;
 info(s,force?'封殺出局':'觸殺出局');
 if(s.outs>=3){s.forceThird=force||r.id===0&&r.safe===0;s.done=true}
}
const name=['','一壘','二壘','三壘','本壘'];
function release(s:Live,base:number){
 const {x,y}=s.fielders[s.holder];
 const ms=260+dist({x,y},bases[base])*1.55;
 s.pass={from:{x,y},base,start:s.t,end:s.t+ms};
 s.bag=0;info(s,'傳向'+name[base])
}
function receive(s:Live,p:Pass){
 const d=s.fielders[s.holder];
 // 傳球者的操控權移交給接應野手，可立即轉傳。隊友若已補位則由隊友接手。
 const cover=s.fielders.findIndex((q,i)=>i!==s.holder&&!diving(q,s.t)&&dist(q,bases[p.base])<=reach);
 if(cover>=0)s.holder=cover;
 else d.spot=[0,2,3,5,0][p.base];
 Object.assign(s.fielders[s.holder],bases[p.base],{target:null});
 s.pass=null;s.bag=p.base;s.taken=s.t;
 info(s,name[p.base]+'接球');
 const force=s.runners.find(r=>!r.out&&r.id+1===p.base&&forced(s,r));
 if(force)retire(s,force,true)
}
function collect(s:Live,index:number){
 s.holder=index;s.taken=s.t;
 const d=s.fielders[index];d.target=null;
 if(s.kind==='fly'&&s.t<=s.landing+50){
  s.flyOut=true;s.done=true;s.outs++;s.forceThird=s.outs>=3;
  for(const r of s.runners){r.pos=r.safe=r.goal=r.id;r.out=!r.id}
  info(s,'高飛接殺')
 }else info(s,'接到球！')
}
function move(s:Live,ms:number){
 for(const d of s.fielders){
  if(!d.target)continue;
  const remaining=dist(d,d.target),n=Math.min(1,ms*.164/Math.max(.01,remaining));
  Object.assign(d,mix(d,d.target,n));if(n===1)d.target=null
 }
 let ahead=5;
 for(const r of s.runners){
  if(r.out||r.pos>=4)continue;
  if(s.kind==='fly'&&s.t<s.landing&&r.id&&!r.manual){ahead=r.pos;continue}
  if(s.t<550)continue;
  const delta=r.goal-r.pos;
  const speed=(s.t<r.dash?1.7:1)*ms/(s.kind==='hit'?2750:3990);
  const behind=s.runners.find(q=>!q.out&&q.id<r.id);
  const next=clamp(r.pos+clamp(delta,-speed,speed),Math.max(r.id,behind?behind.pos+.18:0),4);
  r.pos=next>r.pos?Math.max(r.pos,Math.min(next,ahead-.18)):next;
  if(delta&&r.pos===r.goal&&Number.isInteger(r.pos)&&delta>0)r.arrived=s.t;
  else if(delta)delete r.arrived;
  if(Math.floor(r.pos)>r.safe)r.safe=Math.floor(r.pos);
  if(r.pos<4)ahead=r.pos
 }
}
function tick(s:Live,ms:number){
 // 單人賽沒有守備輸入才補位，練習場與真人房保留完整手動接球時間。
 if(s.assist&&!s.cpu&&s.t>=2050&&s.holder<0&&!diving(s.fielders[0],s.t)){
  s.cpu=true;s.fielders[0].target=s.stop;s.fielders[0].glove=duration;info(s,'隊友補位')
 }
 move(s,ms);
 if(s.pass&&s.t>=s.pass.end)receive(s,s.pass);
 if(s.done)return;
 if(s.holder<0){
  const b=ballAt(s);
  const allowed=s.kind==='ground'?s.t>=1050:s.t>=s.landing;
  if(allowed){
   const i=s.fielders.findIndex(d=>{const radius=catchRadius(d,s.t);return radius>0&&dist(b,d)<=radius});
   if(i>=0)collect(s,i)
  }
  if(s.holder<0&&s.t>=7000&&s.fielders[0].glove!==duration&&!diving(s.fielders[0],s.t)){
   // 無人撿球時由後援回收，漏接仍會讓跑者有足夠時間進壘。
   const d=s.fielders[0];d.target=s.stop;d.glove=duration
  }
 }
 if(s.done||s.holder<0||s.pass)return;
 const carrier=s.fielders[s.holder];
 for(const r of s.runners){
  if(r.out||r.pos===4)continue;
  if(s.bag&&r.id+1===s.bag&&forced(s,r)){retire(s,r,true);break}
  if(!Number.isInteger(r.pos)&&dist(route(r.pos),carrier)<19){
   retire(s,r,false);break
  }
 }
 if(s.done)return;
 // 深遠安打回傳較慢，及時衝刺可搶下二壘。
 const delay=s.kind==='hit'&&!s.bag?(Math.abs(s.stop.x-400)>180?2350:850):350;
 if(s.cpu&&s.t-s.taken>=delay){
  const victim=s.runners.find(r=>!r.out&&r.pos<4&&r.goal>r.pos&&Math.floor(r.pos)+1!==s.bag);
  if(victim)release(s,Math.floor(victim.pos)+1)
 }
 const safe=!s.pass&&s.runners.every(r=>r.out||r.pos===4||r.pos===r.goal&&Number.isInteger(r.pos)&&r.pos>0&&!forced(s,r));
 if(!safe)s.quiet=0;
 else if(!s.quiet)s.quiet=s.t;
 else if(s.t-s.quiet>=1050)s.done=true
}
// 固定步長，輪詢次數不影響球速和判決。
export function simulate(s:Live,elapsed:number){
 const end=Math.min(duration,elapsed);
 while(!s.done&&s.t+25<=end){s.t+=25;tick(s,25)}
 if(s.t>=duration)s.done=true;
 return s
}
export function project(snapshot:Live,elapsed:number){
 const s={...snapshot,runners:snapshot.runners.map(r=>({...r})),fielders:snapshot.fielders.map(d=>({...d}))};
 return simulate(s,elapsed)
}
export function input(s:Live,seat:number,b:{action?:unknown;x?:unknown;y?:unknown;runner?:unknown;base?:unknown}){
 if(s.done||seat<0)return false;
 const {action,x,y,base}=b;
 if(Math.floor(seat/3)===s.side){
  const r=s.runners.find(a=>a.id===b.runner&&a.seat===seat&&!a.out&&a.pos<4);
  if(!r)return false;
  if(action==='advance')r.goal=Math.min(4,Math.max(Math.floor(r.pos)+1,Math.ceil(r.goal)+Number(r.goal>r.pos&&Number.isInteger(r.goal))));
  else if(action==='halt')r.goal=r.pos;
  else if(action==='back')r.goal=Math.max(r.id,1,Math.ceil(r.pos)-1);
  else if(action==='dash'&&!r.dash){r.dash=s.t+1150;r.goal=Math.max(r.goal,Math.floor(r.pos)+1)}
  else return false;
  r.manual=true;s.quiet=0;return true
 }
 const i=s.fielders.findIndex(d=>d.seat===seat);
 if(i<0||s.pass&&i===s.holder)return false;
 const d=s.fielders[i];
 if(diving(d,s.t))return false;
 if(action==='dive'&&s.holder<0){
  // The server determines the direction and window. The fielder is committed until recovery.
  const b=ballAt({...s,t:s.t+350});
  d.left=b.x<d.x;d.dive=s.t;d.glove=0;d.target=null
 }else if(action==='move'){
  if(typeof x!=='number'||typeof y!=='number'||!Number.isFinite(x)||!Number.isFinite(y)||s.t-d.last<50)return false;
  d.target={x:clamp(x,25,775),y:clamp(y,129,409)};d.last=s.t;
  if(s.holder===i)s.bag=0
 }else if(action==='stop'){d.target=null}
 else if(action==='catch'&&s.holder<0){
  d.glove=s.t+1550;
  if(s.t>=(s.kind==='ground'?1050:s.landing)&&dist(d,ballAt(s))<=reach)collect(s,i)
 }else if(action==='throw'&&!s.pass&&s.holder===i&&typeof base==='number'&&Number.isInteger(base)&&base>=1&&base<=4){
  if(s.bag===base)return false;
  d.target=null;release(s,base)
 }else return false;
 if(s.assist){
  s.assist=false;
  if(s.cpu&&s.holder<0&&action!=='catch')d.glove=0;
  s.cpu=false
 }
 return true
}
