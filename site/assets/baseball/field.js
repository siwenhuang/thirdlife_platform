// 比賽與練習共用同一套球場、操作和物理模擬。
const FieldControl=(()=>{
 const F=BallField,el=id=>document.getElementById(id);
 const ui=el('fieldUI'),modes=el('fieldModes'),tip=el('fieldTip'),buttons=el('fieldButtons'),clock=el('fieldClock');
 const names=['打者','一壘','二壘','三壘','本壘'],types={ground:'內野滾地球',hit:'外野平飛球',fly:'高飛球'};
 let s=null,me=-1,team=[],chosen=0,playId='',exit=null,start=null,kind='',error='',resultText='';
 let busy=false,pending=[],direction='',stickUsed=false,changedAt=0;
 const keys=new Set();
 const attack=()=>s&&Math.floor(me/3)===s.side;
 const defenders=()=>s.fielders.findIndex(d=>d.seat===me);
 const holding=()=>!s.pass&&s.holder>=0&&s.holder===defenders();
 const mine=()=>s.runners.filter(r=>r.seat===me&&!r.out&&r.pos<4);
 const runner=()=>mine().find(r=>r.id===chosen)||mine()[0];
 const idle=()=>exit&&start===null;
 const caption=(el,v)=>{if(el.textContent!==v)el.textContent=v};
 const html=(el,v)=>{if(el.innerHTML!==v)el.innerHTML=v};
 const btn=(action,label,hot=false,off=false)=>'<button data-f="'+action+'"'+(hot?' class="hot"':'')+(off?' disabled=""':'')+'>'+label+'</button>';
 function clear(){
  if(!s)return;
  keys.clear();pending=[];playId=direction=resultText=error='';s=exit=null;stickUsed=false;ui.hidden=true;
  modes.innerHTML=buttons.innerHTML=''
 }
 function practice(done){clear();exit=done;prepare('ground')}
 function prepare(mode){
  kind=mode;start=null;me=0;team=[];chosen=0;direction='';keys.clear();stickUsed=false;
  const run=mode==='run';
  s=F.startLive(run?'hit':mode,run?-.74:mode==='fly'?-.48:.63,run?0:1,run?0:3,
   [!run&&mode==='ground',false,false],[4,-1,-1],0,[0]);
  html(modes,[['ground','滾地球'],['fly','高飛球'],['run','跑壘'],['leave','離開']].map(([a,b])=>btn(a,b,mode===a)).join(''));
  render()
 }
 function tick(){
  if(start!==null)F.simulate(s,Date.now()-start);
  render()
 }
 function frame(d,time,seat,players,id,err){
  if(playId!==id){clear();playId=id;chosen=0}
  const f=d.field;
  error=err;resultText=f.settled?d.play.name:'';
  me=seat;team=players;
  s=F.project(f.live,time-f.start);
  // 等待房間確認的操作只預覽在本機，判決以伺服器回傳為準。
  for(const q of pending)F.input(s,me,q.body);
  render()
 }
 async function drain(){
  if(busy)return;
  busy=true;
  try{
   while(pending.length){
    const q=pending[0];
    if(q.id===playId)await Club.command('field',q.body);
    if(q===pending[0])pending.shift()
   }
  }finally{busy=false}
 }
 function send(action,opts={}){
  if(!s||s.done||idle())return;
  const defender=s.fielders[defenders()];
  if(defender&&F.diving(defender,s.t))return;
  if(action==='dive')direction='';
  const body={action,...opts};
  if(attack()){
   const r=runner();if(!r)return;
   if(action==='cycle'){const a=mine();chosen=a[(a.indexOf(r)+1)%a.length].id;return}
   body.runner=chosen=r.id
  }
  if(exit){F.simulate(s,Date.now()-start);F.input(s,me,body);return}
  if(action==='move'&&pending.length>1&&pending[pending.length-1].body.action==='move')pending.pop();
  pending.push({body,id:playId});void drain()
 }
 function action(a){
  if(exit){
   if(a==='leave'){const done=exit;clear();done();return}
   if(['ground','fly','run'].includes(a)){prepare(a);return}
   if(a==='begin'){prepare(kind);start=Date.now();return}
  }
  if(/^bag[1-4]$/.test(a))send('throw',{base:Number(a[3])});
  else send(a)
 }
 ui.onclick=e=>{const a=e.target.closest('button')?.dataset.f;if(a)action(a)};
 function steer(x,y){
  const d=s.fielders[defenders()];if(!d||s.done||idle())return;
  if(F.diving(d,s.t)){direction='';return}
  const len=Math.hypot(x,y);
  if(!len){if(direction)send('stop');direction='';return}
  const angle=Math.round(Math.atan2(y,x)*12/Math.PI);
  if(direction===String(angle)||Date.now()-changedAt<65&&direction)return;
  direction=String(angle);changedAt=Date.now();
  const dx=x/len,dy=y/len/1.72;
  const length=Math.min(dx?(dx>0?775-d.x:25-d.x)/dx:Infinity,dy?(dy>0?409-d.y:129-d.y)/dy:Infinity);
  send('move',{x:d.x+dx*length,y:d.y+dy*length})
 }
 const moveKeys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD'];
 function steerKeys(){
  const held=(a,b)=>Number(keys.has(a)||keys.has(b));
  steer(held('KeyD','ArrowRight')-held('KeyA','ArrowLeft'),held('KeyS','ArrowDown')-held('KeyW','ArrowUp'))
 }
 function key(e){
  if(!s||e.metaKey||e.altKey||e.ctrlKey)return;
  const k=e.code,down=e.type==='keydown';
  if(k==='Tab'||k==='Enter')return;
  e.stopImmediatePropagation();e.preventDefault();
  if(e.repeat)return;
  if(exit&&k==='Escape'&&down){action('leave');return}
  if(exit&&(idle()||s.done)&&k==='Space'&&down){action('begin');return}
  if(attack()){
   const v={Space:'advance',KeyW:'advance',ArrowUp:'advance',KeyS:'halt',ArrowDown:'halt',KeyA:'back',ArrowLeft:'back',KeyD:'dash',ArrowRight:'dash',KeyQ:'cycle'}[k];
   if(down&&v)action(v)
  }else if(moveKeys.includes(k)){
   if(down)keys.add(k);else keys.delete(k);
   steerKeys()
  }else if(down){
   if(k==='Space')send('catch');
   if(k==='KeyX')send('dive');
   if(/^Digit[1-4]$/.test(k))action('bag'+k[5])
  }
 }
 document.addEventListener('keydown',key,true);document.addEventListener('keyup',key,true);
 window.addEventListener('blur',()=>{keys.clear();if(s&&direction)steer(0,0)});
 function pad(mask,stick){
  const hit=n=>!!(mask&(1<<n));
  if(exit&&hit(9)){action('leave');return}
  if(exit&&(idle()||s.done)){
   if(hit(0))action('begin');
   else if(hit(5)||hit(4)){const list=['ground','fly','run'];prepare(list[(list.indexOf(kind)+(hit(5)?1:2))%3])}
   return
  }
  if(attack()){
   for(const [n,a] of [[5,'cycle'],[0,'advance'],[1,'halt'],[2,'back'],[3,'dash']])if(hit(n))action(a)
  }else{
   if(stick||stickUsed)steer(stick?.x||0,stick?.y||0);
   stickUsed=!!stick;
   if(holding()){
    const i=[[1,15],[3,12],[2,14],[0,13]].findIndex(pair=>pair.some(hit));
    if(i>=0)action('bag'+(i+1))
   }else if(hit(2))send('dive');
   else if(hit(0)||hit(7))send('catch')
  }
 }
 function view(){
  const width=Math.min(w,h*1.97),height=Math.min(h*(h<500?.79:.86),width*.95);
  // Follow the initial flight only. Use this same transform for picking and rendering.
  const flight=clamp((s.t-310)/((s.kind==='ground'?1050:s.landing)-310));
  const follow=reduced.matches?0:Math.sin(Math.PI*flight)**2;
  const zoom=1+.072*follow;
  const sx=width/800*zoom,sy=height/450*zoom;
  const cx=w/2-(s.drop.x-400)*.085*follow*sx;
  return {sx,sy,cx,cy:h*(h<500?.42:.46)+follow*sy*5}
 }
 function pointer(e){
  if(!s||e.target!==cv)return;
  e.stopImmediatePropagation();
  if(s.done||idle()||e.type==='pointermove'||e.button!==0)return;
  const {sx,sy,cx,cy}=view(),rect=cv.getBoundingClientRect();
  const x=(e.clientX-rect.left-cx)/sx+400,y=(e.clientY-rect.top-cy)/sy+225;
  if(attack()){
   const r=mine().find(r=>F.dist(F.route(r.pos),{x,y})<45);
   if(r)chosen=r.id;
   return
  }
  if(holding()){
   const n=F.bases.findIndex((p,i)=>i&&F.dist(p,{x,y})<47);
   if(n>0){send('throw',{base:n});return}
  }
  direction='';send('move',{x,y})
 }
 document.addEventListener('pointerdown',pointer,true);
 document.addEventListener('pointermove',pointer,true);
 function render(){
  ui.hidden=false;
  const run=attack(),r=runner(),d=s.fielders[defenders()],held=holding();
  if(d&&keys.size&&d.dive!=null&&!F.diving(d,s.t)&&!direction){
   steerKeys()
  }
  const left=Math.max(0,(F.duration-s.t)/1000);
  caption(clock,(run?'跑壘':'守備')+'　'+(s.done?'結束':idle()?types[s.kind]:left.toFixed(1)+' 秒'));
  let help='',tools='';
  if(idle()){
   help=run?'衝刺搶一壘，或按進壘挑戰滑上二壘':(kind==='fly'?'趕到黃圈，在落地前按接球':'點黃圈移動，按接球後傳二壘，再傳一壘');
   tools=btn('begin','開始練習　▶',true)
  }else if(s.done){
   help=resultText||(!exit?'判定中…':s.flyOut?'高飛接殺！':s.outs>=2?'雙殺！':run?(s.runners[0].out?'跑者出局':s.runners[0].pos>=4?'回本壘得分！':'安全上壘'):(s.outs?'守備出局':'跑者安全上壘'));
   if(exit)tools=btn('begin','再練一次　▶',true)
  }else if(d&&F.diving(d,s.t)){
   const age=s.t-d.dive;
   help=(age<275?'起跳':age<=450?'撲接中':held?'接住了，起身中':'起身中')+'　'+((F.diveTime-age)/1000).toFixed(1)+' 秒'
  }else if(run){
   if(!r)help=s.runners.some(q=>q.seat===me&&q.out)?'你已出局':'觀看隊友跑壘';
   else{
    const target=names[Math.ceil(r.goal)];
    help=names[r.id]+'　'+(r.pos===r.goal?'停在'+(Number.isInteger(r.pos)?target:'壘間'):r.goal<r.pos?'折返 '+target:'往 '+target)+(r.dash>s.t?'　衝刺中':'');
    if(slide(r)!=null)help='滑壘　'+target;
    tools=(mine().length>1?btn('cycle','切換 Q'):'')+btn('back','折返 A')+btn('halt','停 S')+btn('advance','進壘 W',true)+btn('dash','衝刺 D',false,!!r.dash)
   }
  }else if(held){
   help='持球中　點壘包傳球或帶球觸殺';
   tools=names.slice(1).map((a,i)=>btn('bag'+(i+1),(i+1)+' '+a,i===0,s.bag===i+1)).join('')
  }else if(s.holder>=0){
   help=s.pass?'傳向'+names[s.pass.base]:'隊友持球，移動到壘包接應'
  }else if(d){
   const ready=d.glove>s.t;
   const until=s.landing-s.t;
   help=(s.kind==='fly'&&until>0?'落地 '+(until/1000).toFixed(1)+' 秒':'點球場或 WASD 移動')+'　'+(ready?'手套已張開':until<0?'靠近球撿起':'靠近黃圈接球');
   tools=btn('catch',(until<0?'撿球':'接球')+'　空白鍵',true)+btn('dive','撲接 X');
   if(s.kind!=='ground'&&until>0&&until<=1100)help='落地 '+(until/1000).toFixed(1)+' 秒　'+(until>=275&&until<=450?'現在撲接！':'提前 0.35 秒撲接')
  }
  if(!s.done&&s.note&&s.t-s.noteAt<700)help=s.note+'　'+help;
  caption(tip,error||help);html(buttons,tools);
  paint()
 }
 // Slide only into the final bag. Sprinting allows a slide at first.
 function slide(r){
  if(r.out||!Number.isInteger(r.goal)||r.goal<1||r.goal===1&&!r.dash||r.goal<r.pos)return null;
  if(r.goal===r.pos)return r.arrived!=null&&s.t-r.arrived<310?.6+.4*(s.t-r.arrived)/310:null;
  const distance=(r.goal-r.pos)*(s.kind==='hit'?2750:3990);
  const boost=Math.max(0,r.dash-s.t);
  const eta=distance-Math.min(boost,distance/1.7)*.7;
  return eta<465?.6*(1-eta/465):null
 }
 function paint(){
  const {sx,sy,cx,cy}=view(),{park,player}=DiamondView;
  const scale=Math.min(1.75,Math.max(1,.91/sx)),red=!!s.side,t=s.t;
  const gold='#ffdd40',aqua='#52ffec',actors=[];
  const number=(seat,n)=>team.find(u=>u.seat===seat)?.number||n;
  c.save();c.fillStyle='#081c33';c.fillRect(0,0,w,h);
  if(park.naturalWidth){c.globalAlpha=.36;c.drawImage(park,0,0,w,h);c.globalAlpha=1}
  c.translate(cx,cy);c.scale(sx,sy);c.translate(-400,-225);
  if(park.naturalWidth)c.drawImage(park,0,0,800,450);
  else{c.fillStyle='#23744a';c.fillRect(0,0,800,450);for(let i=0;i<4;i++){
   const a=F.bases[i],b=F.bases[i+1];line(a.x,a.y,b.x,b.y,'white',2)
  }}
  function label(p,text,color,dy=0){
   c.save();c.translate(p.x,p.y+dy);c.scale(scale,scale*sx/sy);
   c.font='900 13px sans-serif';c.textAlign='center';c.lineWidth=4;c.lineJoin='round';c.strokeStyle='#051c33';c.strokeText(text,0,0);c.fillStyle=color;c.fillText(text,0,0);c.restore()
  }
  const ring=(p,r,col)=>oval(p.x,p.y,r,r/1.72,col+'30',col,2.4);
  function guide(a,b,color){
   c.setLineDash([5,5]);line(a.x,a.y,b.x,b.y,color,2.4);c.setLineDash([])
  }
  const focus=runner();
  if(focus&&!s.done){
   let a=F.route(focus.pos);
   for(let n=Math.floor(focus.pos)+1;n<focus.goal;n++){guide(a,F.bases[n],gold);a=F.bases[n]}
   const goal=F.route(focus.goal);guide(a,goal,gold);ring(goal,21,gold)
  }
  if(s.holder<0&&!s.done){
   const air=t<s.landing;
   const target=air&&s.kind==='hit'?s.drop:s.stop;
   if(air&&s.kind==='hit'){
    guide(s.drop,s.stop,'#fff9');ring(s.stop,10,'#ffffff')
   }
   ring(target,26+Math.sin(t*.009)*4,gold);
   if(air)ring(target,10+22*(1-t/s.landing),gold);
   label(target,air?(s.kind==='ground'?'攔截':'落點'):'撿球',gold,31*scale)
  }
  F.spots.forEach((p,i)=>{
   if(s.fielders.some(q=>q.spot===i))return;
   const n=[0,2,3,5,0].indexOf(i,1);
   const k=n>0&&s.pass?.base===n?clamp((s.t-s.pass.start)/(s.pass.end-s.pass.start)):0;
   const q=k?{x:p.x+(F.bases[n].x-p.x)*k,y:p.y+(F.bases[n].y-p.y)*k}:p;
   actors.push({p:q,team:!red,moving:!!k,n:i+1,catcher:i===0})
  });
  for(const d of s.fielders){
   const mine=d.seat===me;
   const dive=F.diving(d,t);
   if(mine&&!s.done){
    if(d.target){guide(d,d.target,aqua);ring(d.target,8,aqua)}
    if(s.holder<0){
     const radius=F.catchRadius(d,t);
     ring(d,dive?F.diveReach:F.reach,radius?aqua:dive?'#ffac45':'#ffffff')
    }
   }
   const pass=s.pass&&s.fielders[s.holder]===d?s.pass:null;
   const auto=d.glove===F.duration;
   const catching=d.glove>t&&s.holder<0&&(!auto||F.dist(d,F.ballAt(s))<70);
   const action=dive?'dive':pass?'throw':catching?(s.kind==='fly'&&t<=s.landing?'reach':'scoop'):null;
   const frame=dive?(t-d.dive)/F.diveTime:pass?.start!=null?clamp(.58+(t-pass.start)/770):catching?(auto?1:clamp((t-d.glove+1550)/220)):0;
   const dest=pass?F.bases[pass.base]:d.target;
   actors.push({p:d,team:!red,moving:!!d.target,catcher:d.spot===0,n:number(d.seat,d.spot+1),mark:mine?aqua:null,action,frame:action?frame:undefined,flip:dive?d.left:!!dest&&dest.x<d.x,away:!!dest&&dest.y<d.y})
  }
  for(const r of s.runners){
   const frame=slide(r);
   if(r.out||r.pos>=4&&frame==null)continue;
   const p=F.route(r.pos);
   if(Number.isInteger(r.pos))p.x-=13*(frame==null?1:clamp((frame-.6)/.4));
   const next=F.route(r.pos+Math.sign(r.goal-r.pos)*Math.min(.03,Math.abs(r.pos-r.goal)));
   const moving=r.pos!==r.goal&&t>550&&!(s.kind==='fly'&&t<s.landing&&r.id&&!r.manual);
   actors.push({p,team:red,moving,n:number(r.seat,r.id+1),mark:r===focus?gold:null,runner:true,action:frame==null?null:'slide',frame:frame??undefined,flip:frame==null?next.x<p.x:r.goal===2||r.goal===3,away:next.y<p.y})
  }
  let glove;
  for(const a of actors.sort((a,b)=>a.p.y-b.p.y)){
   const p=a.p,size=(.86+(p.y-140)*.0015)*scale*(a.mark?1.13:1);
   if(a.runner||a.mark)ring(p,13*size,a.mark||'#ffdc70');
   c.save();c.translate(p.x,p.y);c.scale(1,Math.min(1.4,Math.max(.67,sx/sy)));
   const low=a.action==='slide'||a.action==='dive',sign=a.flip?-1:1;
   const extension=low?Math.sin(Math.PI*a.frame)**2:0;
   oval(0,0,(10+extension*9)*size,3*size,'#04182855');
   if(low&&!reduced.matches&&a.frame>.32&&a.frame<.91){
    const u=(a.frame-.32)/.59;
    c.save();c.globalAlpha=.62*Math.sin(Math.PI*u);
    for(let i=0;i<10;i++){
     const q=(u+i*.37)%1;
     oval(sign*size*(a.action==='slide'?-9:10)*(1+q*1.6),-size*(2+q*8*(i%3)),size*(1+q*3),size*(1+q*2),i%2?'#fff1c7':'#c58a53')
    }
    c.restore()
   }
   if(a.action==='dive'&&s.holder>=0&&s.fielders[s.holder]===p){
    const track=BallPlayers.frameData('dive',Math.round(a.frame*(BallPlayers.count('dive')-1)));
    if(track?.length>=12)glove={x:p.x+sign*track[10]*size*.111,y:p.y-track[11]*size*.111*Math.min(1.4,Math.max(.67,sx/sy))}
   }
   player(0,0,size,a.team,t,a.moving,a.n,a);c.restore();
   if(a.mark){
    const offset=(a.action==='dive'?16:a.action==='slide'?-13:0)*sign*extension;
    label({x:p.x+size*offset,y:p.y},'你 ▼',a.mark,-size*(35-extension*12)*Math.min(1.4,Math.max(.67,sx/sy)))
   }
  }
  if(holding()&&!s.done)F.bases.forEach((p,i)=>{
   if(i&&i!==s.bag){ring(p,24,aqua);label(p,names[i],aqua,5)}
  });
  const b=F.ballAt(s);
  if(s.pass)guide(s.pass.from,F.bases[s.pass.base],'#ffffff99');
  if(!reduced.matches&&(s.pass||s.holder<0&&t>310&&t<s.landing)){
   const trail=s.pass?Math.min(t-s.pass.start,75):Math.min(t-310,75);
   for(let i=6;i>0;i--){
    const q=F.ballAt({...s,t:t-i*trail/6});
    oval(q.x,q.y-q.z,scale*(4-i*.45),scale*(4-i*.45),'#fff4ad88')
   }
  }
  if(s.holder<0||s.pass)oval(b.x,b.y,7,3,'#00122488');
  c.save();c.translate(glove?.x??b.x,glove?.y??(b.y-b.z));c.scale(1,sx/sy);c.shadowBlur=10;c.shadowColor='#ffdb4b';
  baseball(0,0,6*scale,t);c.restore();
  c.restore()
 }
 return {practice,training:()=>!!exit,active:()=>!!s,clear,frame,tick,pad}
})();
