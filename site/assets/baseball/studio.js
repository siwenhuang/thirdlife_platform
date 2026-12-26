function playerStudio(){
 const panel=$('playerStudio'),art=$('playerCanvas'),ctx=art.getContext('2d');
 const title=$('playerPose'),status=$('playerInfo'),switcher=$('playerColor'),toggle=$('playerPlay');
 panel.hidden=false;$('hud').hidden=true;
 let red=false,mode='model',playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,phase=.048,drag=null,stamp=0;
 const no=Club.shirtNo();
 const choices=[['model','全身',6000],['bat','揮棒',1800],['back','投球',2400],['run','跑壘',650],['scoop','接球',1800],['throw','傳球',1700],['punch','亂鬥',960]];
 function update(){
  for(const b of $('playerModes').children)b.setAttribute('aria-pressed',String(b.dataset.key===mode));
  title.textContent=choices.find(a=>a[0]===mode)[1];
  switcher.setAttribute('aria-pressed',String(red));
  switcher.textContent=red?'紅隊　⇄':'藍隊　⇄';
  toggle.textContent=playing?'暫停':'播放'
 }
 for(const [key,label] of choices){
  const b=document.createElement('button');b.textContent=label;b.dataset.key=key;
  b.onclick=()=>{mode=key;phase=0;playing=true;update()};$('playerModes').append(b)
 }
 toggle.onclick=()=>{playing=!playing;update()};
 switcher.onclick=()=>{red=!red;update()};
 art.onpointerdown=e=>{art.setPointerCapture(e.pointerId);drag={x:e.clientX,start:phase};playing=false;update()};
 art.onpointermove=e=>{if(drag)phase=((drag.start+(e.clientX-drag.x)/Math.max(240,art.clientWidth*.55))%1+1)%1};
 art.onlostpointercapture=()=>drag=null;
 update();
 function show(now){
  const dt=Math.max(0,Math.min(80,now-stamp));stamp=now;
  if(playing)phase=(phase+dt/choices.find(a=>a[0]===mode)[2])%1;
  const q=mode==='model'?phase:mode==='run'?phase:mode==='bat'?BallPlayers.swing(phase*1150-170):
    mode==='back'||mode==='throw'?BallPlayers.pitch(phase*1920-1290):Math.sin(Math.PI*phase)**4;
  ctx.clearRect(0,0,art.width,art.height);
  const scale=mode==='bat'?2.02:2.36;
  const ok=BallPlayers.draw(ctx,mode,q,red,mode==='bat'?426:512,830,scale,no);
  const note=ok?(mode==='model'?'左右拖曳旋轉球員':'左右拖曳查看動作')+'　·　'+BallPlayers.engine().split(' ')[0]:
   BallPlayers.failed()?'模型載入失敗，請重新整理':'球員載入中…';
  if(status.textContent!==note)status.textContent=note;
  requestAnimationFrame(show)
 }
 requestAnimationFrame(show)
}
