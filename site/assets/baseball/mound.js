// 投手端看向本壘。所有房間與球路使用打者座標，僅在輸入與繪製的邊界轉向。
const Mound=(()=>{
 const park=new Image();park.src='/assets/baseball/backstop.webp';
 function active(){
  return !Club.visible()&&!s.fight&&!screen&&(Club.live()?Versus.pitching():!Club.playing()&&!solo&&!batting())
 }
 function layout(){
  const portrait=w/h<1.08;
  const height=portrait?Math.min(h*.78,h-195):h;
  const width=Math.max(w,height*1.37);
  const plate=height*.705,half=Math.min(height*.103,w*.121);
  const x=w*.5,y=plate-1.26*half,u=half/95;
  const hitter=x+1.91*half;
  return {x,y,u,rx:half*.91,ry:half,plate,width,height,hitter,px:x-Math.min(w*.31,height*.46),
    py:height*.96,scale:Math.min(height*.00194,w*.00228)}
 }
 const onBatter=()=>Club.live()?Versus.marked():inside;
 function locked(){return Club.live()?Versus.location():null}
 function locate(X,Y,drag=false){
  const {x,y,rx,ry,hitter}=layout();
  if(locked()||p||Club.live()&&Versus.padMode()!=='pitch')return false;
  if(onBatter())return Math.hypot(X-hitter,Y-y)<ry*.76;
  if(!drag&&(Math.abs(X-x)>rx||Math.abs(Y-y)>ry))return false;
  aim={x:clamp((x-X)/rx,-1,1),y:clamp((Y-y)/ry,-1,1)};
  return true
 }
 function click(){if(Club.live())Versus.action(true);else action()}
 function receiver(g,red,X,Y){
  const {x,plate,u}=g;
  const rendered=typeof BallPlayers!=='undefined'&&BallPlayers.draw(c,'catcher',0,red,x,plate-17*u,u*.82);
  const col=red?'#c42b3e':'#1650b6';
  if(!rendered){
  c.save();c.translate(x,plate-17*u);c.scale(u,u);c.lineCap='round';
  oval(0,0,83,11,'#49180669');
  for(const i of [-1,1]){
   line(i*15,-39,i*56,-60,ink,33);line(i*15,-39,i*56,-60,cream,26);
   line(i*56,-60,i*46,-7,ink,26);line(i*56,-60,i*46,-7,col,19);
   line(i*43,-6,i*63,-5,ink,12);
  }
  path('M-36 -109L36 -109L31 -43L0 -21L-31 -43Z','#132e52',ink,4);
  for(let j=0;j<4;j++)line(-23,-89+12*j,23,-89+12*j,'#445f82',7);
  oval(0,-139,50,51,col,ink,4);oval(0,-128,43,37,'#edac75',ink,4);
  for(const i of [-1,1])oval(i*15,-136,3,7,ink);
  for(const y of [-153,-124,-111,-98])line(-38,y,38,y,'#112238',5);
  for(const x of [-31,-6,6,31])line(x,-154,x*.78,-98,'#253349',4);
  line(30,-87,48,-57,cream,19);
  c.restore()
  }
  const shoulder=x+(rendered?27:-31)*u;
  c.save();c.lineCap='round';line(shoulder,plate-92*u,X,Y,ink,18*u);line(shoulder,plate-92*u,X,Y,col,13*u);
  c.translate(X,Y);c.scale(u,u);oval(0,0,32,33,'#9b482d',ink,3,-.32);
  oval(0,2,22,22,'#57281e','#e38a45',3);
  for(let i=-2;i<=2;i++)line(i*10,-15,i*12,-23+2*i*i,'#efae70',2);
  c.restore()
 }
 function pitcherBack(g,t,age,red){
  const {px,py,scale:r}=g;
  if(typeof BallPlayers!=='undefined'&&BallPlayers.draw(c,'back',BallPlayers.pitch(age),red,px,py,r,Club.live()?Club.person().number:me+1))return;
  const up=clamp((age+980)/480)*(1-clamp((age+480)/300));
  const stride=clamp((age+465)/480),release=clamp((age+290)/290),follow=clamp(age/410);
  const twist=stride*17+follow*15;
  const cloth=red?'#bd283a':'#1445a3',cap=red?'#fc5260':'#247fea';
  const hand=[65+37*stride-18*release-119*follow,-155-17*up-92*release+162*follow];
  c.save();c.translate(px,py);c.scale(r,r);c.lineCap='round';c.lineJoin='round';
  oval(17,1,99,12,'#5326165c',null,0,-.035);
  for(const i of [-1,1]){
   const front=i===-1,kx=front?-36-up*34+stride*39:32-21*stride;
   const ky=front?-57-up*79:-51-follow*39;
   const foot=front?-49+up*27+stride*71:51+follow*37,fy=front?-6-up*62-stride*27:-5-follow*71;
   line(i*20+twist,-98,kx,ky,ink,38);line(i*20+twist,-98,kx,ky,cream,32);
   line(kx,ky,foot,fy,ink,32);line(kx,ky,foot,fy,cream,26);
   line(foot,fy,foot+i*19,fy-1,ink,18);line(foot,fy-4,foot+i*18,fy-6,cloth,9)
  }
  c.translate(twist,Math.sin(t*.004)*1.6+follow*8);
  const elbow=65-31*follow;
  line(-30,-160,-67+stride*47,-142-32*up,ink,32);line(-30,-160,-67+stride*47,-142-32*up,cloth,26);
  oval(-67+stride*47,-146-32*up,25,32,'#a44e26',ink,4,-.26);
  line(32,-158,elbow,-135-release*46,ink,31);line(32,-158,elbow,-135-release*46,cloth,24);
  path('M-40 -180Q0 -192 40 -180L49 -103Q4 -84 -45 -101Z',grad(-42,0,44,0,'#a4bbdb','#fffefa','#e4ecf4'),ink,3);
  for(let x=-30;x<=30;x+=12)line(x,-174,x,-103,'#57689046',1.4);
  line(-40,-98,45,-98,cloth,8);
  c.textAlign='center';c.fillStyle=cloth;c.font='900 48px Arial';c.fillText(String(Club.live()?Club.person().number:me+1),0,-112);
  oval(0,-218,63,61,'#432433',ink,4);
  oval(-61,-201,9,16,skin,ink,2);oval(62,-201,9,16,skin,ink,2);
  path('M-69 -205Q-78 -291 0 -293Q75 -291 70 -205Q10 -181 -69 -205Z',grad(-54,-280,30,-190,cap,cloth,'#081735'),ink,4);
  path('M-57 -245Q-41 -280 -5 -281Q-38 -268 -42 -245Z','#ffffff55');
  path('M0 -291Q-9 -249 0 -197M-62 -210Q0 -191 65 -211',null,'#071d3c99',2);
  line(-15,-201,15,-201,'#ffc949',5);oval(0,-292,8,4,cloth,ink,2);
  line(elbow,-135-release*46,...hand,ink,23);line(elbow,-135-release*46,...hand,skin,18);
  oval(...hand,13,12,skin,ink,2);
  if(age<0)baseball(hand[0]+6,hand[1]-7,10,t*.08);
  c.restore()
 }
 function draw(t,age){
  const g=layout(),{x,y,rx,ry,width,height,u,plate,hitter,px,py,scale:r}=g;
  const q=locked(),hbp=q?.hbp??onBatter(),a=q||aim;
  const X=hbp?hitter:x-rx*a.x,Y=hbp?y:y+ry*a.y;
  const red=!Club.live()||!Versus.redBat();
  c.save();c.fillStyle='#092140';c.fillRect(0,0,w,h);
  if(park.naturalWidth)c.drawImage(park,(w-width)/2,0,width,height);
  if(height<h){c.fillStyle=grad(0,height*.86,0,height,'#03132300','#092140');c.fillRect(0,height*.86,w,h-height*.86)}
  const swingAge=Date.now()-swung;
  c.save();c.translate(hitter,plate);c.scale(-u/bs,u/bs);c.translate(-bx,-by);
  batter(t,swung?Math.min(clamp(swingAge/405),clamp((730-swingAge)/325)):0,true);c.restore();
  receiver(g,red,hbp?x:X,hbp?y:Y);
  pitcherBack(g,t,p?age:-2000,red);
  c.save();c.fillStyle='#0a24412b';c.fillRect(x-rx,y-ry,rx*2,ry*2);
  c.strokeStyle='#ffffffdc';c.lineWidth=2;c.strokeRect(x-rx,y-ry,rx*2,ry*2);
  if(Club.live()&&Versus.innings()){
   c.setLineDash([5,3]);c.strokeStyle='#ffeaa6';c.strokeRect(x-rx*.78,y-ry*.78,rx*1.56,ry*1.56);c.setLineDash([])
  }
  for(const n of [-1,1]){
   line(x+n*rx/3,y-ry,x+n*rx/3,y+ry,'#fff8',1);
   line(x-rx,y+n*ry/3,x+rx,y+n*ry/3,'#fff8',1)
  }
  c.restore();
  const rad=Math.max(10,ry*.208),tint=hbp?'#ff6856':q?'#ffdb42':'#63faff';
  oval(X,Y,rad+3,rad+3,'#09193150',ink,4);oval(X,Y,rad+3,rad+3,'transparent',tint,2.5);
  if(!q)baseball(X,Y,rad*.8,12);
  else{
   oval(X,Y,3,3,tint,ink,1);
   const text=hbp?'觸身球':p?'落點鎖定':'投球落點';
   c.fillStyle='#04162ce8';c.fillRect(x-42,y-ry-27,84,23);
   c.font='bold 13px system-ui';c.fillStyle=tint;c.textAlign='center';c.fillText(text,x,y-ry-10)
  }
  if(p&&age>=0){
   const k=types[p.kind],f=clamp(age/(p.ms??k.ms));
   const pos=n=>{
    const v=n*(1.55-.55*n),arc=4*v*(1-v),bend=p.bend??1;
    const curve=k.late?(v-v**k.late)*1.4:arc;
    const wave=k.wave?Math.sin(4*Math.PI*v)*arc*.56*bend:0;
    return [(px+97*r)*(1-v)+X*v+(hbp?0:rx*(k.dx*curve*bend-wave)),
      (py-263*r)*(1-v)+Y*v-ry*(.39*arc+(hbp?0:k.dy*curve*bend+wave*.52))]
   };
   for(let i=8;i>0;i--){const [a,b]=pos(Math.max(0,f-i*.012));oval(a,b,rad*.65,rad*.65,k.color?k.color+'50':'#fff3')}
   baseball(...pos(f),rad*(1-.47*f),t)
  }else if(result&&t-fx<1150){
   const f=clamp((t-fx)/1150);
   if(result.level>0)baseball(X+f*w*clamp(result.err/100+result.x*.4,-1,1)*.45,Y-f*h*.41,rad*(.6+f),t);
   else baseball(X,Y,rad*.56,t)
  }
  c.restore()
 }
 return {active,layout,locate,click,draw}
})();
