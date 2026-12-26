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
 const dive=mode==='dive',slide=mode==='slide';
 const runner=slide||mode==='lead'||mode==='run'||mode==='runAway';
 const catcher=mode==='catcher'||mode==='squat',field=mode==='scoop'||mode==='reach';
 const pace=sin(t*tau),bob=run?5*cos(2*t*tau+.52):0;
 const recovery=bat?Math.max(0,(t-.6)/.4):0;
 if(bat)t/=.6;
 let x=0,y=135+bob,z=0,yaw=0,bend=0,look=0,tip=.09,hand=[-52,89,16],mitt=[53,92,24];
 let left=[-42,0,0],right=[42,0,0],leg=0,foot=.3,turn=0,batAxis,release;
 // Both actions use a planted origin. Local +Z points toward the ball or bag.
 let pitchBody=run?.24:0,leadFoot=0,fold=0;
 if(dive){
  [y,z,pitchBody,tip,fold]=curve(t,[
   [0,135,0,0,.09,0],[.14,106,-6,.34,.13,.35],[.32,103,46,.95,.2,.64],
   [.48,71,87,1.46,.17,1],[.58,49,99,1.32,.29,1],[.7,59,88,1.17,.21,.94],
   [.86,94,33,.56,.14,.5],[1,135,0,0,.09,0]]);
  hand=curve(t,[[0,-52,89,16],[.14,-69,79,-18],[.34,-71,70,119],[.51,-60,24,168],[.7,-64,13,112],[.86,-51,54,92],[1,-52,89,16]]);
  mitt=curve(t,[[0,53,92,24],[.14,58,93,53],[.32,54,106,154],[.48,27,59,255],[.56,24,30,259],[.7,31,35,198],[.86,43,88,97],[1,53,92,24]]);
  left=curve(t,[[0,-42,0,0],[.14,-34,0,-27],[.31,-24,6,-55],[.47,-25,65,-52],[.63,-28,14,-35],[.8,-38,0,-31],[1,-42,0,0]]);
  right=curve(t,[[0,42,0,0],[.14,32,0,27],[.34,26,21,-17],[.49,27,95,-34],[.65,30,31,-29],[.84,38,0,77],[1,42,0,0]]);
 }else if(slide){
  [y,z,pitchBody,fold]=curve(t,[
   [0,135,0,.2,0],[.17,109,-30,-.13,.24],[.34,72,-71,-.47,.67],
   [.49,54,-103,-.66,1],[.64,51,-111,-.54,1],[.77,61,-87,-.21,.8],
   [.91,109,-26,.17,.32],[1,135,0,0,0]]);
  tip=.07-.13*fold;leadFoot=fold*.83;foot=.14;
  hand=curve(t,[[0,-47,152,54],[.21,-67,124,-32],[.43,-58,25,-168],[.71,-55,14,-169],[.86,-65,66,-69],[1,-52,89,16]]);
  mitt=curve(t,[[0,46,103,-19],[.21,69,114,28],[.47,53,120,-36],[.66,57,94,-21],[.84,54,121,27],[1,53,92,24]]);
  left=curve(t,[[0,-24,27,-42],[.24,-35,0,-44],[.47,-48,0,-75],[.71,-54,0,-84],[.9,-49,0,-38],[1,-42,0,0]]);
  right=curve(t,[[0,24,0,43],[.18,21,13,59],[.42,17,8,5],[.58,15,0,0],[.75,20,0,0],[1,42,0,0]]);
 }else if(bat){
  [x,y,yaw,bend,look,leg]=curve(t,[[0,-6,130,-.48,.04,1.04,0],[.18,-15,127,-.72,.11,1,16],[.38,4,126,.09,.03,1.08,0],[.56,20,131,.82,-.13,1.1,0],[.79,27,139,1.68,-.17,1.32,0],[1,22,136,1.72,-.12,1.52,0],[1.19,15,132,1.31,-.06,1.35,0],[1.43,0,127,.18,.02,1.12,0],[1/.6,-6,130,-.48,.04,1.04,0]]);
  const [hx,hy,hz,a,b]=curve(t,[[0,-56,164,51,-.64,.18],[.19,-68,169,47,-.82,.22],[.33,-26,137,86,-.19,1.26],[.45,68,123,78,1.58,.03],[.58,103,138,17,1.14,-.79],[.78,61,184,-54,.17,-1.16],[1,28,191,-61,-.9,-.58],[1.14,49,168,-52,-.22,-.85],[1.28,84,138,21,.23,-.25],[1.43,25,136,78,.05,.28],[1.55,-38,148,74,-.46,.42],[1/.6,-56,164,51,-.64,.18]]);
  const dir=[sin(a)*cos(b),cos(a)*cos(b),sin(b)];
  const origin=[hx,hy,hz];
  hand=add(origin,mul(dir,11));mitt=add(origin,mul(dir,-10));batAxis=axis(origin,add(origin,mul(dir,50)));
  left=[-64,0,-8];right=[67+10*Math.min(t*3,1)*(1-recovery),leg,2];foot=.66;turn=Math.min(t*2,1)*(1-recovery)
 }else if(pitch){
  [x,y,yaw,bend,leg,z]=curve(t,[[0,0,137,.3,0,0,0],[.32,-9,143,.98,.07,68,0],[.48,-12,140,1.04,.12,49,3],[.66,-5,123,.35,-.07,1,19],[.74,1,121,-.15,-.19,0,27],[.89,14,110,-.48,-.29,0,46],[1,15,116,-.32,-.19,0,39]]);
  look=.08;tip=.04+Math.max(0,t-.72)*.93;
  hand=curve(t,[[0,0,149,42],[.32,17,164,47],[.48,-70,119,-23],[.63,-101,189,-24],[.72,-94,255,38],[.74,-87,248,61],[.83,-11,136,104],[.93,62,88,62],[1,65,93,42]]);
  mitt=curve(t,[[0,14,145,55],[.32,31,159,59],[.52,62,158,80],[.64,92,161,84],[.76,54,122,56],[.94,25,104,12],[1,36,93,8]]);
  left=curve(t,[[0,-32,0,-9],[.7,-32,0,-9],[.92,-45,69,-51],[1,-46,39,-57]]);
  right=[30-.25*leg,leg,curve(t,[[0,9],[.32,33],[.65,89],[1,90]])[0]];
  release=add(hand,[-10,10,6]);turn=t
 }else if(run){
  // A planted foot travels back at a steady speed. The other foot folds up under the hips.
  yaw=-pace*.36;look=.04*pace;tip=.085;z=12;turn=.35;foot=.075;
  const stride=(u,side)=>{
   const [height,forward]=curve(u,[[0,30,-13],[.14,15,34],[.23,2,52],[.29,0,46],[.5,0,0],[.69,0,-47],[.8,19,-63],[.91,41,-43],[1,30,-13]]);
   return [side*20,height,forward]
  };
  left=stride(t,-1);right=stride((t+.5)%1,1);
  hand=[-46-pace*11,129-pace*32,-pace*60+24];mitt=[46-pace*11,129+pace*32,pace*60+24]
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
 }else if(mode==='model'){
  x=3;y=136;yaw=-.17;look=.12;tip=-.045;left=[-39,0,-8];right=[36,0,11];
  hand=[-46,93,27];mitt=[47,98,35]
 }else{yaw=.15;look=.23}
 const torso=compose(tr([x,y,z]),lean(bend),spin(yaw),tilt(pitchBody));
 const neck=dive||slide?add(apply(torso,[0,83,0]),[0,slide?13*fold:0,0]):[x-bend*70,y+83,z+(run?22:0)];
 const head=compose(tr(neck),spin(look),tilt(tip));
 put('jersey',torso);put('head',head);put('cap',head);
 const effort=dive||slide||pitch||run||fight||field||bat;
 put(effort?'grit':'smile',head);
 const squint=dive||slide?.32*fold:mode==='stun'?.8*t:bat?.28*Math.exp(-((t-.45)**2)/.008):pitch?.32*Math.exp(-((t-.75)**2)/.003):0;
 put('eyes',head,[1,0,0,0,0,1-squint,0,-squint*10,0,0,1,squint*2,0,0,0,1]);
 if(bat||catcher||runner)put('helmet',head);
 if(catcher){put('mask',head);put('bib',torso)}
 for(const i of [-1,1]){
  const hip=dive||slide?apply(torso,[i*18,-37,0]):[x+i*18,y-37,z+(run?-i*pace*7:0)],end=i<0?left:right,ankle=add(end,[0,15,0]);
  let knee=add(mul(add(hip,ankle),.5),[i*(catcher?21:9),i>0?leg*.51:0,13+(i>0?leg*.48:0)+(run?Math.max(0,18-i*pace*16):0)]);
  if(slide)knee=add(knee,[i<0?-26*fold:0,(i<0?31:6)*fold,-12*fold]);
  if(dive)knee=add(knee,[0,-21*fold,-13*fold]);
  put('thigh',axis(hip,knee));put('shin',axis(knee,ankle));
  put('shoe',tr(end),spin(i>0?foot:-foot+.92*turn),tilt(end[1]*.009-(i>0?leadFoot:0)));
  const a=apply(torso,[i*34,19,0]),w=i<0?hand:mitt;
  let elbow=add(mul(add(a,w),.5),[i*16,-23,-8]);
  if(pitch&&i===-1){
   const q=curve(t,[[0,0],[.43,0],[.58,1],[.76,1],[.9,0],[1,0]])[0];
   elbow=add(elbow,[-6*q,27*q,-18*q])
  }
  if(bat)elbow=add(mul(add(a,w),.5),[i*13,-18,i<0?17:-12]);
  if(dive||slide)elbow=add(elbow,[i*9*fold,fold*(i>0&&dive?26:13),-11*fold]);
  if(run)elbow=add(mul(add(a,w),.5),[i*4,-26,-29]);
  if(mode==='catcher'&&i>0)continue;
  put('sleeve',axis(a,elbow));put('arm',axis(elbow,w));
  const glove=i>0&&!bat&&!runner&&!fight&&mode!=='model';
  put(fight?'boxing':bat||runner?'grip':glove?'mitt':'hand',tr(w),spin(glove?-.26:0),lean(i*.21),tilt(dive&&glove?fold*.84:0))
 }
 if(bat)put('bat',batAxis);
 if(pitch&&mode!=='throw'&&t<.74)put('ball',tr(release));
 const view=compose(tilt(dive||slide?.21:mode==='back'?.105:mode==='pitch'?.05:run||field||mode==='throw'?.28:.08),
    spin(dive?1.07:slide?1.18:mode==='back'?PI:mode==='model'?tau*t:mode==='run'||mode==='runField'?1.14:mode==='runAway'||mode==='runFieldAway'?2.35:mode==='squat'?PI:mode==='throw'?.66:0));
 return items.map(([name,m])=>[name,times(view,m)])
}
export const clips={dive:29,slide:27,bat:37,back:35,pitch:35,model:48,stand:1,lead:1,squat:1,runField:20,runFieldAway:20,scoop:12,reach:12,run:20,runAway:20,throw:24,catcher:1,guard:1,punch:6,heavy:6,block:4,stun:4};
export const frames=mode=>Array.from({length:clips[mode]},(_,i)=>pose(mode,i/(mode==='model'||mode.startsWith('run')?clips[mode]:Math.max(1,clips[mode]-1))));
if(process.argv.includes('--poses')){
 mkdirSync(out,{recursive:true});
 const actions={};
 for(const key in clips){
  actions[key]=frames(key).map(row=>row.filter(([n])=>n!=='ball'))
 }
 writeFileSync(out+'/poses.json',JSON.stringify(actions))
}
