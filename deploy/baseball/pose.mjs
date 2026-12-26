// Y up, positive Z toward the viewer. Joint positions use the same scale as the plate camera.
import {mkdirSync,writeFileSync} from 'node:fs';
export const out=process.env.PLAYER_BUILD||'player-build';
const {sin,cos,PI}=Math,tau=2*PI;
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,b)=>a.map(v=>v*b);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const unit=v=>mul(v,1/(Math.hypot(...v)||1));
const tr=([x,y,z])=>[1,0,0,x,0,1,0,y,0,0,1,z,0,0,0,1];
const spin=a=>[cos(a),0,sin(a),0,0,1,0,0,-sin(a),0,cos(a),0,0,0,0,1];
export const tilt=a=>[1,0,0,0,0,cos(a),-sin(a),0,0,sin(a),cos(a),0,0,0,0,1];
const lean=a=>[cos(a),-sin(a),0,0,sin(a),cos(a),0,0,0,0,1,0,0,0,0,1];
const times=(m,n)=>m.map((_,i)=>{const k=i&12,l=i%4;return m[k]*n[l]+m[k+1]*n[l+4]+m[k+2]*n[l+8]+m[k+3]*n[l+12]});
export const compose=(...a)=>a.reduce(times);
export const apply=(m,[x,y,z])=>[0,4,8].map(j=>m[j]*x+m[j+1]*y+m[j+2]*z+m[j+3]);
function axis(a,b,len=50){
 const y=unit(sub(b,a)),x=unit(cross(y,Math.abs(y[2])>.93?[1,0,0]:[0,0,1])),z=cross(x,y),v=mul(sub(b,a),1/len);
 return [x[0],v[0],z[0],a[0],x[1],v[1],z[1],a[1],x[2],v[2],z[2],a[2],0,0,0,1]
}
function curve(t,keys){
 const i=keys.findIndex(row=>row[0]>=t);
 if(i<=0)return keys[i===0?0:keys.length-1].slice(1);
 const a=keys[i-1],b=keys[i],u=(t-a[0])/(b[0]-a[0]);
 return a.slice(1).map((v,j)=>v+(b[j+1]-v)*u*u*(3-2*u))
}
export function pose(mode,t){
 const items=[],put=(name,...m)=>items.push([name,compose(...m)]);
 const pitch=mode==='pitch'||mode==='back'||mode==='throw',bat=mode==='bat',run=mode.startsWith('run'),fight=['guard','punch','heavy','block','stun'].includes(mode);
 const runner=mode==='lead'||mode==='run'||mode==='runAway';
 const catcher=mode==='catcher'||mode==='squat',field=mode==='scoop'||mode==='reach';
 const pace=sin(t*tau),bob=run?Math.abs(pace)*9:0;
 let x=0,y=135+bob,z=0,yaw=0,bend=0,look=0,tip=.09,hand=[-52,89,16],mitt=[53,92,24];
 let left=[-42,0,0],right=[42,0,0],leg=0,foot=.3,turn=0,batAxis,release;
 if(bat){
  [x,y,yaw,bend,look,leg]=curve(t,[[0,-6,130,-.48,.04,1.04,0],[.18,-15,127,-.72,.11,1,16],[.38,4,126,.09,.03,1.08,0],[.56,20,131,.82,-.13,1.1,0],[.79,27,139,1.68,-.17,1.32,0],[1,22,136,1.72,-.12,1.52,0]]);
  const [hx,hy,hz,a,b]=curve(t,[[0,-56,164,51,-.64,.18],[.19,-68,169,47,-.82,.22],[.33,-26,137,86,-.19,1.26],[.45,68,123,78,1.58,.03],[.58,103,138,17,1.14,-.79],[.78,61,184,-54,.17,-1.16],[1,28,191,-61,-.9,-.58]]);
  const dir=[sin(a)*cos(b),cos(a)*cos(b),sin(b)];
  const origin=[hx,hy,hz];
  hand=add(origin,mul(dir,11));mitt=add(origin,mul(dir,-10));batAxis=axis(origin,add(origin,mul(dir,50)));
  left=[-64,0,-8];right=[67+10*Math.min(t*3,1),leg,2];foot=.66;turn=Math.min(t*2,1)
 }else if(pitch){
  [x,y,yaw,bend,leg,z]=curve(t,[[0,0,137,.3,0,0,0],[.32,-9,143,.98,.07,68,0],[.48,-12,140,1.04,.12,49,3],[.66,-5,123,.35,-.07,1,19],[.74,1,121,-.15,-.19,0,27],[.89,14,110,-.48,-.29,0,46],[1,15,116,-.32,-.19,0,39]]);
  look=.08;tip=.04+Math.max(0,t-.72)*.93;
  hand=curve(t,[[0,0,149,42],[.32,17,164,47],[.48,-70,119,-23],[.63,-101,189,-24],[.72,-94,255,38],[.74,-87,248,61],[.83,-11,136,104],[.93,62,88,62],[1,65,93,42]]);
  mitt=curve(t,[[0,14,145,55],[.32,31,159,59],[.52,62,158,80],[.64,92,161,84],[.76,54,122,56],[.94,25,104,12],[1,36,93,8]]);
  left=curve(t,[[0,-32,0,-9],[.7,-32,0,-9],[.92,-45,69,-51],[1,-46,39,-57]]);
  right=[30-.25*leg,leg,curve(t,[[0,9],[.32,33],[.65,89],[1,90]])[0]];
  release=add(hand,[-10,10,6]);turn=t
 }else if(run){
  yaw=pace*.4;look=0;tip=.04;z=13;turn=1;
  left=[-21,Math.max(0,cos(t*tau))*30,pace*53];right=[21,Math.max(0,-cos(t*tau))*30,-pace*53];
  hand=[-48,132-pace*29,-pace*58+25];mitt=[48,132+pace*29,pace*58+25]
 }else if(field||catcher){
  const high=mode==='reach',q=catcher?1:t;
  y-=q*(high?-8:46);x+=high?16*q:0;tip+=.21*q;
  left=[-53,0,10];right=[53,0,10];
  hand=[-48,y-23+24*q,39];
  mitt=catcher?[54,90,69]:high?[50+27*q,100+153*q,40+37*q]:[50-40*q,99-72*q,42+39*q];
 }else if(fight){
  const hit=(mode==='punch'||mode==='heavy')?t:0,guard=mode==='block'?t:0,hurt=mode==='stun'?t:0;
  yaw=.62+.54*hit;look=1.05;tip=.13-hurt*.42;
  x=hit*29-hurt*27;y-=guard*12;bend=.18*hurt-.16*hit;
  left=[-53,0,-19];right=[52,0,13];
  const jab=mode==='punch'?hit:0,heavy=mode==='heavy'?hit:0;
  hand=[-8+162*heavy,139+25*heavy+38*guard,67-27*heavy];
  mitt=[72+80*jab,144+21*jab+39*guard,24];
 }else{yaw=.15;look=.23}
 const torso=compose(tr([x,y,z]),lean(bend),spin(yaw),tilt(run?.24:0));
 const head=compose(tr([x-bend*70,y+83,z+(run?22:0)]),spin(look),tilt(tip));
 put('jersey',torso);put('head',head);put('cap',head);
 if(bat||catcher||runner)put('helmet',head);
 if(catcher){put('mask',head);put('bib',torso)}
 for(const i of [-1,1]){
  const hip=[x+i*18,y-37,z],end=i<0?left:right,ankle=add(end,[0,15,0]);
  const knee=add(mul(add(hip,ankle),.5),[i*(catcher?21:9),i>0?leg*.51:0,13+(i>0?leg*.48:0)+(run?13:0)]);
  put('thigh',axis(hip,knee));put('shin',axis(knee,ankle));
  put('shoe',tr(end),spin(i>0?foot:-foot+.92*turn),tilt(end[1]*.009));
  const a=apply(torso,[i*34,19,0]),w=i<0?hand:mitt;
  let elbow=add(mul(add(a,w),.5),[i*16,-23,-8]);
  if(pitch&&i===-1&&t>.5&&t<.83)elbow=add(mul(add(a,w),.5),[-22,4,-26]);
  if(bat)elbow=add(mul(add(a,w),.5),[i*13,-18,i<0?17:-12]);
  if(run)elbow=add(mul(add(a,w),.5),[i*4,-26,-29]);
  if(mode==='catcher'&&i>0)continue;
  put('sleeve',axis(a,elbow));put('arm',axis(elbow,w));
  const glove=i>0&&!bat&&!runner&&!fight&&mode!=='model';
  put(fight?'boxing':bat||runner?'grip':glove?'mitt':'hand',tr(w),spin(glove?-.26:0),lean(i*.21))
 }
 if(bat)put('bat',batAxis);
 if(pitch&&mode!=='throw'&&t<.74)put('ball',tr(release));
 const view=compose(tilt(mode==='back'?.105:mode==='pitch'?.05:run||field||mode==='throw'?.28:.08),
    spin(mode==='back'?PI:mode==='model'?tau*t:mode==='run'||mode==='runField'?1.14:mode==='runAway'||mode==='runFieldAway'?2.35:mode==='squat'?PI:mode==='throw'?.66:0));
 return items.map(([name,m])=>[name,times(view,m)])
}
export const clips={bat:24,back:35,pitch:35,model:32,stand:1,lead:1,squat:1,runField:14,runFieldAway:14,scoop:7,reach:7,run:14,runAway:14,throw:16,catcher:1,guard:1,punch:6,heavy:6,block:4,stun:4};
export const frames=mode=>Array.from({length:clips[mode]},(_,i)=>pose(mode,i/(mode==='model'||mode.startsWith('run')?clips[mode]:Math.max(1,clips[mode]-1))));
if(process.argv.includes('--poses')){
 mkdirSync(out,{recursive:true});
 const actions={};
 for(const key in clips){
  actions[key]=frames(key).map(row=>row.filter(([n])=>n!=='ball'))
 }
 writeFileSync(out+'/poses.json',JSON.stringify(actions))
}
