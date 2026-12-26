// 場地投影座標以 800 × 450 為基準。時間線與判決由房間提供。
const DiamondView=(()=>{
 const park=new Image();park.src='/assets/baseball/stadium.webp';
 const bases=[[400,391],[594,272],[400,219],[206,272],[400,391]];
 const spots=[[400,403],[400,278],[568,261],[478,218],[321,218],[233,261],[177,176],[400,152],[623,176]];
 function player(x,y,size,red,t,moving,number,pose){
  if(typeof BallPlayers!=='undefined'&&BallPlayers.field(c,x,y,size,red,t,moving,number,pose))return;
  c.save();c.translate(x,y);c.scale(size,size);c.lineCap='round';
  const cloth=red?'#da2f3b':'#1262cd',dark=red?'#7d1632':'#0b2b62';
  const step=moving?Math.sin(t*.021):0;
  oval(4,0,10,2.2,'#16193561');line(0,0,10,1,'#10162a33',3);
  c.translate(0,-Math.abs(step)*1.8);
  for(const sign of [-1,1]){
   const foot=sign*(3+step*4),lift=sign*step*3;
   line(sign*2,-10,foot,-2-lift,dark,4);
   line(sign*2,-10,foot,-3-lift,'#fffbee',3);
   line(foot,-2-lift,foot+1,-1-lift,dark,2.7);
   line(sign*3,-16,sign*6,-11+lift,cloth,3.6);
   oval(sign*6,-11+lift,2.1,2.4,sign<0?'#703a26':'#ffc58b',dark,.6)
  }
  c.translate(0,Math.cos(t*.006)*.5);
  line(0,-16,0,-12,dark,10);line(0,-16,0,-12,cloth,8.8);
  c.fillStyle='white';c.textAlign='center';c.font='900 6px Arial';c.fillText(number,0,-12);
  oval(0,-22,5.4,5,'#ffcf94','#442831',.8);
  oval(1.8,-21,.65,1.2,'#161728');oval(-1.8,-21,.65,1.2,'#161728');
  oval(0,-25.5,6,4,cloth,dark,.9);line(-5,-23,6,-23,dark,1.7);line(-3.3,-27,0,-28,'#fff9',1.1);
  c.restore()
 }
 function defense(t,redBat){
  for(const [i,[a,b]] of [[-.27,.468],[-.16,.5],[-.072,.492],[.072,.492],[.16,.5],[.27,.468],[.038,.465]].entries())
   player(x0+parkW*a,parkY+parkH*b,ps*(b<.48?.72:1.07),!redBat,t+i*130,false,i+3)
 }
 const mix=(a,b,q)=>[a[0]+(b[0]-a[0])*q,a[1]+(b[1]-a[1])*q];
 function draw(d,time){
  const f=d.field,t=Math.max(0,time-f.start),dt=time-f.deadline;
  const fly=f.kind==='fly',ground=f.kind==='ground',hr=f.kind==='homer';
  const hit=[400+f.dir*(ground?180:288),hr?105:ground?218+Math.abs(f.dir)*40:151+Math.abs(f.dir)*30];
  const k=clamp(t/(fly?1450:ground?1170:hr?2070:1760));
  const left=Math.max(0,(w-800*h/450)/2);
  const width=Math.min(w,h*800/450),height=Math.min(h*.92,width*.89);
  const zoom=1+.08*Math.sin(Math.PI*clamp(t/4400));
  const sx=width/800*zoom,sy=height/450*zoom;
  c.save();
  c.fillStyle='#06152b';c.fillRect(0,0,w,h);
  if(park.naturalWidth){
   c.globalAlpha=.35;c.drawImage(park,0,0,w,h);c.globalAlpha=1;
  }
  c.translate(w/2-(hit[0]-400)*.09*sx*Math.sin(k*Math.PI),h*.495);
  c.scale(sx,sy);c.translate(-400,-225);
  if(park.naturalWidth)c.drawImage(park,0,0,800,450);
  else{c.fillStyle='#328044';c.fillRect(0,0,800,450);for(let i=0;i<4;i++)line(...bases[i],...bases[i+1],'white',2)}
  const red=!!f.side,receiver=f.base||f.target;
  const nearest=spots.reduce((best,a,i)=>i>=2&&(ground?i<6:i>=6)&&(!best||Math.hypot(a[0]-hit[0],a[1]-hit[1])<best.dist)?{i,dist:Math.hypot(a[0]-hit[0],a[1]-hit[1])}:best,null).i;
  const actors=[];
  for(let i=0;i<spots.length;i++){
   const a=spots[i],chase=i===nearest&&!hr;
   const cover=([0,2,4,5][receiver%4]===i||i===2&&f.relay)&&!chase;
   const end=chase?hit:cover?bases[i===2?1:receiver]:[a[0]+f.dir*10,a[1]+4];
   const q=chase?k:clamp(t/1650);
   const [x,y]=mix(a,end,q);
   actors.push([x,y,(.62+(y-140)*.0017),!red,q<1,i+1,{catcher:i===0}])
  }
  for(let i=0;i<=3;i++){
   if(!i&&fly||i&&!f.before[i-1])continue;
   const dest=f.to[i];
   const step=hr?clamp(t/3500)*4:fly?0:clamp(t/3350)*Math.min(dest-i,ground?1:2);
   let n=Math.min(dest,i+step);
   if(f.settled&&!hr)n=Math.min(dest,i+step+(dest-i-step)*clamp(dt/1120));
   if(n>=4||f.out.includes(i)&&dt>(f.relay&&!i?1380:820))continue;
   const [x,y]=mix(bases[Math.floor(n)],bases[Math.ceil(n)],n%1);
   oval(x,y,15,5,'#ffdc4566','#ffe065',1.7);
   actors.push([x,y,.75+(y-140)*.0017,red,n<dest,(d.batter%3+1-i+3)%3||3,{runner:true,flip:n>=1&&n<3,away:n<2}])
  }
  for(const [x,y,size,team,moving,num,pose] of actors.sort((a,b)=>a[1]-b[1]))player(x,y,size*Math.max(1,Math.min(1.42,640/width)),team,time,moving,num,pose);
  if(!hr&&!fly){
   const [x,y]=bases[receiver];
   oval(x,y,18+3*Math.cos(t*.01),7,'#ffee4622','#fff083',2);
   c.fillStyle='#ffe457';c.beginPath();c.moveTo(x-7,y-45);c.lineTo(x+7,y-45);c.lineTo(x,y-36);c.fill();
  }
  function pos(ms){
   if(ms>=0&&f.base&&f.settled){
    const second=f.relay&&ms>700,u=clamp(second?(ms-700)/630:ms/700);
    const [x,y]=mix(second?bases[f.base]:hit,bases[second?1:f.base],u);
    return [x,y,14+Math.sin(Math.PI*u)*27]
   }
   const u=clamp((ms+f.deadline-f.start)/(fly?1450:ground?1170:hr?2070:1760));
   const [x,y]=mix(bases[0],hit,u);
   return [x,y,11+(ground?Math.abs(Math.sin(u*Math.PI*4))*9:Math.sin(u*Math.PI)*(hr?125:fly?97:65))]
  }
  for(let i=7;i>=0;i--){
   const [x,y,z]=pos(dt-i*13);
   if(i)oval(x,y-z,4-i*.4,4-i*.4,'#fffaca88');
   else{oval(x,y,5,2,'#0b1c3077');baseball(x,y-z,5.1,time)}
  }
  c.restore()
 }
 return {draw,defense,player,park}
})();
