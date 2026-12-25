// 三局短賽。壘包依序為一、二、三壘，0 是打席，4 是得分。
import type {Live} from './in-play.ts';
export function newGame(solo:boolean){
  return {solo,half:0,outs:0,balls:0,strikes:0,bases:[false,false,false],owners:[-1,-1,-1],order:[0,0],
    runs:[0,0],hits:[0,0],lines:Array<number|null>(6).fill(null),over:false};
}
export type Diamond=ReturnType<typeof newGame>;
type Play={name:string;points:number;level:number;err:number|null;at:number};
export type Field={
  start:number;deadline:number;kind:"ground"|"fly"|"hit"|"homer";dir:number;
  before:boolean[];to:number[];out:number[];target:number;extra?:boolean;base?:number;
  live?:Live;settled?:boolean;side:number;relay?:boolean;
};
function run(g:Diamond){
  g.lines[g.half]=(g.lines[g.half]??0)+1;
  g.runs[g.half%2]++;
}
function move(g:Diamond,field:Field){
  g.bases.fill(false);
  for(const [i,n] of field.to.entries()){
    if(n<1||field.out.includes(i))continue;
    if(n>=4)run(g);
    else g.bases[n-1]=true;
  }
}
function finish(g:Diamond){
  g.order[g.half%2]++;
  g.balls=g.strikes=0;
  if(g.half===5&&g.runs[1]>g.runs[0]||g.outs>=3&&(g.half===5||g.half===4&&g.runs[1]>g.runs[0]))g.over=true;
}
export function nextHalf(g:Diamond){
  if(g.outs===3){
    g.half++;g.outs=0;g.bases.fill(false);g.owners=[-1,-1,-1];
  }
  g.lines[g.half]??=0;
}
function forced(g:Diamond){
  const to=[1,0,0,0];
  for(let n=1;n<=3;n++)if(g.bases[n-1])to[n]=to[n-1]===n?n+1:n;
  return to;
}
export function atPlate(g:Diamond,p:Play,q:{hbp:boolean;x:number;y:number},b:{seat?:number;walks?:number;scores:(number|null)[]}):Field|undefined{
  const side=g.half%2;
  const dir=Math.max(-.97,Math.min(.97,-(p.err??0)/110-q.x*.5));
  if(p.level>=2){
    const kind=p.level===4?"homer":p.level===3?"hit":q.y<-.22?"fly":"ground";
    const step=kind==="homer"?4:kind==="hit"&&Math.abs(dir)>.53?2:1;
    const to=[step,...g.bases.map((on,i)=>on?Math.min(4,i+1+step):0)];
    if(kind==="fly")to.splice(0,4,0,...g.bases.map((on,i)=>on?i+1:0));
    if(kind==="ground")to.splice(0,4,...forced(g));
    const target=kind==="homer"?1:kind==="ground"?to.reduce((n,v,i)=>v===i+1?v:n,1):Math.max(...to.filter(x=>x<4))+1;
    const f:Field={kind,dir,side,start:p.at,deadline:p.at+(kind==="fly"?1450:kind==="homer"?2300:2750),
      before:g.bases.slice(),to,out:[],target:Math.min(4,target)};
    if(kind==="hit"&&side===1&&g.solo)f.extra=Math.abs(dir)>.24;
    p.points=0;p.name={homer:"全壘打！",hit:"穿越安打",fly:"高飛球",ground:"內野滾地球"}[kind];
    return f;
  }
  if(q.hbp||p.err===null&&(Math.abs(q.x)>.78||Math.abs(q.y)>.78)){
    if(!q.hbp&&++g.balls<4){p.name="壞球";return}
    if(!q.hbp)p.name="四壞保送";
    b.walks=(b.walks??0)+1;
    const to=forced(g);
    if(to[3]===4)run(g);
    const old=[b.seat??-1,...(g.owners??[-1,-1,-1])];
    g.owners=[1,2,3].map(n=>old[to.indexOf(n)]??-1);
    g.bases=[true,to.includes(2),to.includes(3)];
    p.points=100;
  }else{
    if(p.level===1){g.strikes=Math.min(2,g.strikes+1);return}
    if(++g.strikes<3){p.name=p.err===null?"好球":"揮棒落空";return}
    p.name="三振出局";g.outs++;
  }
  b.scores.push(p.points);finish(g);
}
function endLive(g:Diamond,f:Field,p:Play,b:{scores:(number|null)[]}){
  const s=f.live!,prev=g.runs[f.side],before=g.outs;
  const batter=s.runners.find(r=>!r.id)!;
  const held=new Set<number>();
  // 超時時，壘間未到壘的跑者回到最後安全壘。已無退路時判出局。
  for(const r of [...s.runners].reverse()){
    if(r.out||r.pos>=4||s.outs>=3)continue;
    let bag=Math.floor(r.pos);
    if(!bag||held.has(bag)){
      if(s.holder<0){while(bag<4&&(!bag||held.has(bag)))bag++}
      else{
        r.out=true;s.outs++;
        if(s.outs===3)s.forceThird=true;
        continue
      }
    }
    r.pos=r.safe=bag;held.add(bag);
  }
  g.bases.fill(false);g.owners=[-1,-1,-1];
  for(const r of s.runners){
    if(r.out){f.out.push(r.id);continue}
    if(r.pos===4){if(!s.forceThird)run(g)}
    else if(s.outs<3&&r.pos>=1){g.bases[r.pos-1]=true;g.owners[r.pos-1]=r.seat}
  }
  g.outs=s.outs;
  const hit=batter.safe>=1&&!s.flyOut&&!(s.kind==='ground'&&s.outs>before&&s.runners.some(r=>r.id&&r.out&&r.safe===r.id));
  p.points=hit?(batter.safe>=2?200:100):0;
  if(hit)g.hits[f.side]++;
  const n=g.outs-before;
  p.name=s.flyOut?'高飛接殺':n>=3?'三殺！':n===2?'雙殺！':n?'守備出局':
    ['安全上壘','一壘安打','二壘安打','三壘安打','場內全壘打'][batter.safe];
  if(g.runs[f.side]>prev)p.name+=' ＋'+(g.runs[f.side]-prev)+' 分';
  b.scores.push(p.points);f.settled=true;finish(g)
}
export function resolveField(g:Diamond,f:Field,p:Play,b:{scores:(number|null)[]},cpuDefense:boolean){
  if(f.live)return endLive(g,f,p,b);
  const {to,out,kind,target}=f;
  f.settled=true;
  const prev=g.runs[f.side];
  if(kind==="ground"){
    // 未下指令時電腦傳一壘。主動傳二、三或本壘有機會再轉傳一壘。
    f.base??=cpuDefense&&target>=2&&Math.abs(f.dir)<.5?2:1;
    if(f.base<=target){
      out.push(f.base-1);g.outs++;p.name="封殺出局";
      if(f.base>1&&g.outs<3&&Math.abs(f.dir)<.65){
        f.relay=true;out.push(0);g.outs++;p.name="雙殺！";
      }
    }else{p.name="內野安打";p.points=100}
    if(g.outs<3)move(g,f);
  }else if(kind==="fly"){
    out.push(0);p.name="外野接殺";g.outs++;
  }else{
    if(kind==="homer"){p.points=500;p.name="全壘打！"}
    else{
      p.points=to[0]===2?200:100;p.name=to[0]===2?"二壘安打":"一壘安打";
      f.base??=cpuDefense&&Math.abs(f.dir)<.44?target:1;
      if(f.extra){
        const runner=to.indexOf(target-1);
        to[runner]=target;
        if(f.base===target){out.push(runner);g.outs++;p.name+=" · 搶壘出局"}
        else p.name+=" · 搶壘成功";
      }
    }
    move(g,f);
  }
  if(kind==="homer")g.owners=[-1,-1,-1];
  if(p.points)g.hits[f.side]++;
  if(prev!==g.runs[f.side])p.name+=" ＋"+(g.runs[f.side]-prev)+" 分";
  b.scores.push(p.points);finish(g);
}
