function playerStudio(){
 const panel=$('playerStudio'),art=$('playerCanvas'),ctx=art.getContext('2d');
 const title=$('playerPose'),status=$('playerInfo'),switcher=$('playerColor'),toggle=$('playerPlay');
 const seek=$('playerTime'),speed=$('playerSpeed'),zoom=$('playerZoom'),readout=$('playerReadout');
 const params=new URLSearchParams(location.search);
 const choices=[
  ['model','全身',5200],['bat','揮棒',1450],['pitch','正面投球',1900],['back','背面投球',1900],
  ['run','跑壘',620],['scoop','滾地球',1200],['reach','高飛球',1250],['dive','撲接',1540],['slide','滑壘',1485],['throw','傳球',1080],['punch','亂鬥',820]
 ];
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let [mode,label,period]=choices.find(([key])=>key===params.get('pose'))||choices[0];
 let red=params.get('team')==='red',playing=!reduced,position=0,drag=null,stamp=0,rate=1,close=false,last='',loaded=false;
 const no=Club.shirtNo();
 panel.hidden=false;$('hud').hidden=true;
 const returns=()=>['scoop','reach','punch'].includes(mode);
 const count=()=>{const n=BallPlayers.count(mode);return returns()&&n?2*n-2:n};
 const wrap=x=>(x%1+1)%1;
 function update(){
  last='';
  for(const b of $('playerModes').children)b.setAttribute('aria-pressed',String(b.dataset.key===mode));
  title.textContent=label;
  switcher.setAttribute('aria-pressed',String(red));switcher.textContent=red?'紅隊　⇄':'藍隊　⇄';
  toggle.textContent=playing?'暫停':'播放';speed.textContent=rate+'×';
  zoom.setAttribute('aria-pressed',String(close));zoom.textContent=close?'全景':'近看'
 }
 function link(){
  params.set('model','1');params.set('pose',mode);
  if(red)params.set('team','red');else params.delete('team');
  history.replaceState(null,'','?'+params)
 }
 for(const option of choices){
  const b=document.createElement('button');b.textContent=option[1];b.dataset.key=option[0];
  b.onclick=()=>{[mode,label,period]=option;position=0;playing=!reduced;loaded=false;link();update()};
  $('playerModes').append(b)
 }
 toggle.onclick=()=>{playing=!playing;update()};
 speed.onclick=()=>{rate=rate===1?.5:rate===.5?.25:1;update()};
 switcher.onclick=()=>{red=!red;loaded=false;link();update()};
 zoom.onclick=()=>{close=!close;update()};
 function stopAt(v){playing=false;position=wrap(v);update()}
 function step(n){const len=count()||1;stopAt((Math.round(position*len)+n)/len)}
 $('playerPrev').onclick=()=>step(-1);$('playerNext').onclick=()=>step(1);
 seek.oninput=()=>stopAt(Number(seek.value)/(count()||1));
 document.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey||e.target===seek)return;
  if(e.code==='ArrowLeft'||e.code==='ArrowRight'){e.preventDefault();step(e.code==='ArrowLeft'?-1:1)}
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();if(!e.repeat)toggle.click()}
 });
 art.onpointerdown=e=>{art.setPointerCapture(e.pointerId);drag={x:e.clientX,start:position};stopAt(position)};
 art.onpointermove=e=>{if(drag)position=wrap(drag.start+(e.clientX-drag.x)/Math.max(240,art.clientWidth*.53))};
 art.onlostpointercapture=()=>drag=null;
 function pathPoint(frame){
  const info=BallPlayers.frameData(mode,frame);
  return info?.length>=12?[info[10],-info[11]]:null
 }
 // Project the ball from the same 3D grip, barrel and mitt transforms as the sprites.
 function ball(frame){
  if(!['bat','pitch','back','throw','scoop','reach','dive'].includes(mode))return;
  const contact={bat:10,pitch:25,back:25,throw:17,dive:14,scoop:10,reach:10}[mode];
  const p=pathPoint(contact);if(!p)return;
  const d=frame-contact;
  let [x,y]=p,r=10;
  if(mode==='bat'){
   if(!reduced)BallPlayers.impact(ctx,x,y,10,d/6,false);
   if(d<0)x-=d*30,y+=d*3;
   else x+=d*23,y-=d*24;
  }else if(mode==='dive'){
   if(d>0)[x,y]=pathPoint(frame)||p;
   else{x-=d*17;y+=d*15}
  }else if(mode==='scoop'||mode==='reach'){
   if(d>0){
    const m=pathPoint(Math.min(frame,count()-frame));if(!m)return;
    [x,y]=m
    }else{
    x-=d*14;y+=mode==='reach'?d*32:-Math.abs(Math.sin(d*1.25))*17
   }
  }else if(d<=0){
   if(mode!=='throw')return;
   const a=pathPoint(frame);if(!a)return;
   [x,y]=a
  }else{
   const front=mode==='pitch';
   x+=d*(front?13:mode==='back'?14:42);
   y+=d*(front?16:mode==='back'?-9:7);
   r=front?10+d*2.7:Math.max(3,10-d*.8)
  }
  ctx.save();ctx.translate(x,y);ctx.rotate(frame*1.3);
  ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fillStyle='#fffdf2';ctx.fill();
  ctx.lineWidth=r*.13;ctx.strokeStyle='#a13035';
  for(const i of [-1,1]){ctx.beginPath();ctx.moveTo(i*r*.62,-r*.72);ctx.quadraticCurveTo(i*r*.17,0,i*r*.62,r*.72);ctx.stroke()}
  ctx.restore()
 }
 // Fade the crop at the canvas edge even when object-fit adds space below it.
 let edge;
 function softenCrop(){
  if(!edge){
   edge=ctx.createLinearGradient(0,art.height*.86,0,art.height);
   edge.addColorStop(0,'transparent');edge.addColorStop(1,'#000')
  }
  ctx.save();ctx.globalCompositeOperation='destination-out';ctx.fillStyle=edge;
  ctx.fillRect(0,0,art.width,art.height);ctx.restore()
 }
 function bag(x,y,scale){
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  ctx.beginPath();ctx.moveTo(-43,2);ctx.lineTo(-3,-13);ctx.lineTo(46,0);ctx.lineTo(5,16);ctx.closePath();
  ctx.strokeStyle='#996546';ctx.lineWidth=5;ctx.stroke();
  ctx.fillStyle='#fff6db';ctx.fill();ctx.restore()
 }
 function show(now){
  const dt=Math.max(0,Math.min(80,now-stamp));stamp=now;
  const len=count()||1;
  if(playing&&loaded)position=wrap(position+dt*rate/period);
  const frame=Math.round(position*len)%len;
  const pose=returns()?Math.min(frame,len-frame):frame;
  const phase=pose/Math.max(1,BallPlayers.count(mode)-1);
  const token=[mode,red,close,frame,len].join('/');
  if(last!==token){
   const low=mode==='slide'||mode==='dive';
   const scale=low?(close?2.94:2.03):close?3.88:mode==='bat'?2.02:2.45;
   const reach=Math.sin(Math.PI*phase)**2;
   const progress=Math.min(1,phase/.6);
   const shift=mode==='dive'?-95*reach:mode==='slide'?-242+415*progress-173*Math.max(0,(phase-.6)/.4)**2:0;
   const x=mode==='bat'?426:512+shift*(close?1.43:1);
   const y=low?(close?1025-247*reach:758):close?1260:834;
   ctx.clearRect(0,0,art.width,art.height);
   if(mode==='slide')bag(x+scale*14+(1-progress)*415*(close?1.43:1),y,scale);
   loaded=BallPlayers.draw(ctx,mode,phase,red,x,y,scale,no);
   if(loaded){
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ball(frame);ctx.restore();
    if(close&&!low)softenCrop();
    last=token;
    const text=mode==='model'?Math.round(frame*360/len)+'°':(frame+1)+' / '+len;
    readout.textContent=text;seek.max=len-1;seek.value=frame;seek.setAttribute('aria-valuetext',text)
   }
   const note=loaded?(mode==='model'?'左右拖曳旋轉':'左右拖曳查看動作'):BallPlayers.failed()?'載入失敗，請重新整理':'載入中…';
   if(status.textContent!==note)status.textContent=note
  }
  requestAnimationFrame(show)
 }
 update();requestAnimationFrame(show)
}
