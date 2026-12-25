// 真人投打與六人亂鬥。使用伺服器時間繪製每個席位的動作。
const Versus=(()=>{
 const el=id=>document.getElementById(id);
 const root=el('versus'),head=el('vHead'),prompt=el('vPrompt'),controls=el('vControls');
 const side=i=>Math.floor(i/3),team=i=>side(i)?'紅':'藍',other=i=>3*(1-side(i));
 const text=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

 const icons=['↑','→','↓','↘','⇣','↙','✦','✦','✦'];
 const moves=['快拳','重拳','防禦','閃避'];
 let lockedPitch=null;
 let clubs,d=null,players=[],mine=-1,time=0,turn=-1,target=-1,hbp=false,busy=false,shot=false,seen=false;
 let lastHead='',lastTools='',lastTip='',lastTurn='',skew=0;
 function open(){
  root.hidden=false;el('hud').hidden=true;turn=-1;d=null;lockedPitch=null;
  head.innerHTML=prompt.innerHTML=controls.innerHTML='';lastHead=lastTools=lastTip=lastTurn='';
 }
 function close(){
  if(typeof FieldControl!=='undefined')FieldControl.clear();
  if(root.hidden)return;
  root.hidden=true;el('hud').hidden=false;d=null;turn=-1;kind=0;inside=false;
 }
 function batting(){return mine===d?.batter}
 function pitching(){return mine===d?.pitcher}
 function marked(){return pitching()&&!d.ball&&hbp}
 function aiming(){return !!d&&!d.play&&(batting()||pitching()&&!d.ball&&!lockedPitch)}
 function padMode(){
  if(!d)return 'wait';
  if(d.fight)return 'fight';
  if(d.field){
   const f=d.field;
   if(f.settled||!['ground','hit'].includes(f.kind))return 'wait';
   return side(mine)===f.side?(f.kind==='hit'&&f.extra===undefined?'run':'wait'):f.base?'wait':'defend'
  }
  if(d.play||lockedPitch)return 'wait';
  return pitching()?(d.ball?'wait':'pitch'):batting()?'bat':!d.ball?'cheer':'wait'
 }
 function cycle(step){
  if(!d)return;
  if(d.fight){
   for(let i=1;i<=3;i++){
    const n=other(mine)+(target%3+step*i+3)%3;
    if(d.fight.fighters[n]?.hp){choose('t'+n);break}
   }
  }else if(padMode()==='pitch'){
   const count=d.special.includes(mine)?6:9;
   choose('p'+((kind+step+count)%count))
  }
 }
 function canArm(){return batting()&&!d.play&&!shot&&!d.ball?.hbp}
 function redBat(){return d?.batter>=3}
 function button(cmd,name,on=false,off=false,style=''){
  return '<button data-cmd="'+cmd+'" class="'+style+(on?' selected':'')+'" '+(off?'disabled':'')+'>'+name+'</button>'
 }
 function label(i){
  const u=players[i];return '<span class="'+(side(i)?'ruby':'sky')+'">'+(i===mine?'你':text(u.name.slice(0,7)))+' <i>#'+u.number+'</i></span>'
 }
 function bars(tip,tools,top){
  if(top!==lastHead){head.innerHTML=top;lastHead=top}
  if(tip!==lastTip){prompt.innerHTML=tip;lastTip=tip}
  if(tools!==lastTools){controls.innerHTML=tools;lastTools=tools}
 }
 async function send(op,data){
  if(busy||!d)return;
  busy=true;const id=lastTurn;
  let ok=false;
  try{ok=await Club.command(op,{...data,turn})}finally{
   if(id===lastTurn){busy=false;if(!ok&&op==='throw')lockedPitch=null}
  }
 }
 function action(fromCanvas=false){
  if(!d||busy||d.fight||d.play)return;
  if(!d.ball){
   if(lockedPitch||fromCanvas&&!pitching())return;
   if(pitching()){
    lockedPitch={kind,x:aim.x,y:aim.y,hbp};
    send('throw',lockedPitch)
   }
   else if(!batting()&&!d.support.includes(mine))send('cheer',{});
  }else if(batting()&&!shot&&!d.ball.hbp){
   const t=Date.now()+skew-d.ball.start;
   if(t<0||t>(d.ball.ms??types[d.ball.kind].ms)+180)return;
   shot=true;swung=Date.now();send('bat',{...aim,strong,t,skill:!!Club.consume()})
  }
 }
 function choose(cmd){
  if(!d||lockedPitch)return;
  if(d.field){
   if(cmd==='run'||cmd==='hold')send('field',{extra:cmd==='run'});
   if(cmd.startsWith('base'))send('field',{base:Number(cmd.slice(-1))});
   return
  }
  if(d.fight){
   const f=d.fight,me=f.fighters[mine],e=Date.now()+skew-f.start;
   if(cmd[0]==='t'){const n=Number(cmd.slice(1));if(f.fighters[n]?.hp)target=n;return}
   if(cmd[0]==='m'&&me.hp&&!f.done&&e>=me.next&&e<f.end)send('strike',{target,move:Number(cmd.slice(1))});
   return
  }
  if(cmd==='go')action();
  if(cmd==='boost')Club.toggle();
  if(cmd==='hbp'&&pitching()&&!d.ball&&!d.used[side(mine)]){hbp=!hbp;if(hbp&&kind>=6)kind=0}
  if(cmd[0]==='p'&&pitching()&&!d.ball){
   const i=Number(cmd.slice(1));
   if(i>=6&&d.special.includes(mine))return;
   if(i>=6)hbp=false;
   kind=i
  }
  if(cmd==='contact'||cmd==='power')strong=cmd==='power'
 }
 controls.onclick=e=>{const b=e.target.closest('button[data-cmd]');if(b)choose(b.dataset.cmd)};
 function key(e){
  if(!d)return true;
  const n=Number(e.code.replace('Digit',''))-1;
  if(d.field){
   if(e.code==='Space')e.preventDefault();
   if(!e.repeat&&!d.field.settled){
    if(side(mine)===d.field.side){
     if(e.code==='Space')choose('run');
     if(e.code==='KeyS')choose('hold')
    }else if(n>=0&&n<4)choose('base'+(n+1))
   }
   return true
  }
  if(d.fight){
   const i=['KeyJ','KeyK','KeyL','KeyI'].indexOf(e.code);
   if(!e.repeat){
    if(i>=0)choose('m'+i);
    if(n>=0&&n<3)choose('t'+(other(mine)+n));
    if(e.code==='Space')choose('m0')
   }
   if(e.code==='Space'||i>=0)e.preventDefault();
   return true
  }
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)action();return true}
  if(n>=0&&n<9&&pitching())choose('p'+n);
  if(batting()&&(n===0||n===1))choose(n?'power':'contact');
  if(e.code==='KeyH'&&!e.repeat)choose('hbp');
  return !e.key.startsWith('Arrow')
 }
 const baseNames=['','一壘','二壘','三壘','本壘'];
 function scorebug(g){
  return '<div class="bug"><span class="away">藍 <b>'+g.runs[0]+'</b></span>'+
   '<span class="hosts">紅 <b>'+g.runs[1]+'</b></span><strong>'+(1+Math.floor(g.half/2))+(g.half%2?' ▼':' ▲')+'</strong>'+
   '<div class="count">B <b>'+g.balls+'</b> S <b>'+g.strikes+'</b> O <b>'+g.outs+'</b></div>'+
   '<div class="bags">'+g.bases.map(on=>'<i class="'+(on?'on':'')+'"></i>').join('')+'</div></div>'+
   '<div class="vPair">'+label(d.pitcher)+' <em>投　｜　打</em> '+label(d.batter)+'</div>'
 }
 function fieldHUD(error){
  const totals=[0,0];
  players.forEach(u=>totals[side(u.seat)]+=u.scores.reduce((n,v)=>n+(v||0),0));
  const role=pitching()?'投手':batting()?'打者':'應援';
  const g=d.diamond;
  const top=g?scorebug(g):'<div class="vScore'+(clubs?' clubScore':'')+'"><span class="sky">'+text(clubs?.[0]?.slice(0,4)||'藍')+' '+totals[0]+'</span><b>'+(turn+1)+' / 12</b><span class="ruby">'+totals[1]+' '+text(clubs?.[1]?.slice(0,4)||'紅')+'</span></div>'+
   '<div class="vPair">'+label(d.pitcher)+' <em>投　對　打</em> '+label(d.batter)+'</div>';
  let tip='',tools='';
  const seconds=Math.max(0,Math.ceil((d.due-time)/1000));
  const b=d.ball,used=d.special.includes(mine);
  if(d.field&&!d.field.settled){
   const f=d.field,atk=side(mine)===f.side,sec=Math.max(0,Math.ceil((f.deadline-time)/1000));
   tip='<strong>'+d.play.name+'</strong>';
   if(f.kind==='ground'||f.kind==='hit'){
    if(atk){
     if(f.kind==='ground')tip+='　全力衝刺！';
     else if(f.extra===undefined){
      tip+='　多跑一壘？ '+sec+' 秒';
      tools=button('hold','守住壘包 S')+button('run','衝'+baseNames[f.target]+' ␣',false,false,'go')
     }else tip+=f.extra?'　搶攻'+baseNames[f.target]:'　守住壘包'
    }else if(!f.base){
     tip+='　傳球封殺 · '+sec+' 秒';
     tools=baseNames.slice(1).map((name,i)=>button('base'+(i+1),(i+1)+' '+name,false,false,i+1===f.target?'go':'')).join('')
    }else tip+='　傳向'+baseNames[f.base]
   }
  }else if(g&&d.play){
   const err=d.play.err;
   const timing=batting()&&err!==null&&!d.field?(err<-55?'揮早了':err>55?'揮晚了':'時機正確，調整準星'):'';
   tip='<strong>'+d.play.name+'</strong>　'+(g.over?'比賽結束':g.outs===3?'攻守交換':timing||(d.play.level===1?'繼續打擊':''))
  }else if(d.play){
   tip=(d.play.skill!==undefined?'<b>'+BallSkills.batNames[d.play.skill]+'</b>　':'')+'<strong>'+d.play.name+(d.play.points?' ＋'+d.play.points:'')+'</strong>　'+(turn===11?'即將結算':'準備換人');
  }else if(!b&&pitching()&&lockedPitch){
   tip='<b>落點已鎖定</b>　'+text(types[lockedPitch.kind].name);
  }else if(!b&&pitching()){
   const gear=players[mine].gear,k=BallSkills.pitchStats(kind,gear);
   tip='<b>你投球 · '+seconds+' 秒</b>　'+(hbp?'點打者紅圈投出觸身球':(k.signature?'★ ':'')+text(k.label)+' Lv.'+k.lv+' · '+k.speed+' km/h')+(hbp||matchMedia('(pointer:coarse)').matches||w<750?'':'　左鍵直接投球');
   const pad=[6,0,7,8,4,1,5,2,3].map(n=>button('p'+n,'<small>'+(gear?.signature===n?'★':icons[n])+'</small>'+types[n].name,n===kind,used&&n>=6,n>=6?'skill':'')).join('');
   tools='<div class="vPad">'+pad+'</div><div class="vPitch">'+button('hbp',d.used[side(mine)]?'本隊已用觸身球':hbp?'取消觸身球':'觸身球 H',hbp,d.used[side(mine)],'danger')+button('go',hbp?'投向打者':'投球','',false,'go')+'</div>';
  }else if(!b&&!batting()){
   const cheered=d.support.includes(mine);
   tip='<b>'+team(mine)+'隊應援</b>　'+(side(mine)===side(d.batter)?'擴大出棒時間':'壓縮對手出棒時間')+' · '+seconds+' 秒';
   tools=button('go',cheered?'已應援':'替隊友應援',false,cheered,'go');
  }else{
   const diff=b?time-b.start:-1;
   const go=b&&diff>=0&&diff<(b.ms??types[b.kind].ms)+180&&!shot&&!b.hbp;
   const title=!b?'等待投球 · '+seconds+' 秒':diff<0?'投手準備中':b.hbp?'內角球！':(b.signature?'★ ':'')+text(b.label||types[b.kind].name)+' Lv.'+(b.lv||1)+' · '+(b.speed||types[b.kind].speed)+' km/h';
   tip=batting()&&g&&!go&&!shot&&(!b||diff<0)?'<b>你打擊</b>　移動準星，球到按揮棒或空白鍵':'<b>'+team(mine)+'隊'+role+'</b>　'+title;
   if(batting()){
    const g=players[mine].gear;
    const skill=g?button('boost',(Club.used()?'已用 · ':Club.armed()?'已預備 · ':'F · ')+BallSkills.batNames[g.bat],!!Club.armed(),Club.used()||!canArm(),'batPower'):'';
    tools=skill+button('contact','巧打',!strong)+button('power','強打',strong)+button('go',shot?'已出棒':go?'揮棒':'準備打擊',false,!go,'go');
   }
  }
  bars(error||tip,tools,top);
 }
 function fightHUD(error){
  const f=d.fight,me=f.fighters[mine],e=time-f.start;
  if(!f.fighters[target]?.hp)target=f.fighters.find(q=>side(q.seat)!==side(mine)&&q.hp)?.seat??other(mine);
  const top='<div class="vScore'+(clubs?' clubScore':'')+'"><span class="sky">'+text(clubs?.[0]?.slice(0,4)||'藍')+' '+f.hp[0]+'</span><b>'+Math.max(0,Math.ceil((f.end-Math.max(0,e))/1000))+' 秒</b><span class="ruby">'+f.hp[1]+' '+text(clubs?.[1]?.slice(0,4)||'紅')+'</span></div>';
  let tip='',tools='';
  if(f.done)tip='<strong>'+(f.winner===-1?'平手':(f.winner?'紅隊':'藍隊')+'拿下亂鬥')+'</strong>　'+((d.diamond?d.diamond.over:turn===11)?'即將結算':'回到球場');
  else{
   const wait=e<me.next||e>=f.end||!me.hp;
   tip=e<0?'<strong>觸身球！全員上場</strong>　'+(d.diamond?'保送一壘':'打者 ＋100'):!me.hp?'你已倒地，替隊友加油！':'<b>'+team(mine)+'隊 · 你 '+me.hp+' HP</b>　'+(e-me.guard<450?'成功化解！':wait?'回氣中':'選對手，出招！');
   const targets=[0,1,2].map(i=>{const n=other(mine)+i;return button('t'+n,(i+1)+' '+text(players[n].name.slice(0,5))+' '+f.fighters[n].hp,n===target,!f.fighters[n].hp)}).join('');
   tools='<div class="vTargets">'+targets+'</div><div class="vMoves">'+moves.map((name,i)=>button('m'+i,name+' <kbd>'+'JKLI'[i]+'</kbd>',false,wait,'move'+i)).join('')+'</div>'
  }
  bars(error||tip,tools,top)
 }
 function melee(){
  const f=d.fight,e=time-f.start;
  const unit=Math.min(w/950,h/1250),floor=h*.54;
  c.save();
  c.fillStyle='#123e72';c.fillRect(0,0,w,h);
  if(bg.naturalWidth)c.drawImage(bg,0,0,bg.width,bg.height,0,0,w,h);
  c.fillStyle='#09255755';c.fillRect(0,0,w,h);
  const rush=1-(1-clamp((e+1770)/1250))**3;
  const gap=Math.min(w*.215,255*unit);
  const lane=Math.min(h*.163,215*unit+14);
  const rows=f.fighters.map(a=>{
   const i=a.seat,sign=side(i)?1:-1;
   const age=e-a.at,wind=a.move===1?580:260;
   const dash=a.move<0||a.move>1||a.hit>a.at&&a.hit<a.at+wind?0:clamp(1-Math.abs(age-wind)/(age<wind?wind:300));
   const evade=a.move===3&&age>=0?Math.sin(Math.PI*clamp(age/560)):0;
   const offset=(i%3-1)*(1-dash)+(a.target%3-1)*dash;
   const x=w/2+sign*((1-rush)*w*.61+gap+(i%3===1?-20:15)*unit-dash*(gap*2-175*unit)+evade*unit*102);
   const y=floor+offset*lane+(side(i)?-1:1)*dash*22*unit-Math.abs(Math.sin(e*.018))*(1-rush)*unit*26;
   return {a,i,x,y,u:unit*(1+offset*.055)};
  }).sort((a,b)=>a.y-b.y);
  for(const {a,i,x,y,u} of rows){
   const chosen=i===target,self=i===mine;
   if(chosen||self)oval(x,y,100*u,20*u,self?'#ffdb4333':'#ff604033',self?'#ffdf4e':'#fff',3);
   fighter(x,y,u,side(i),a,e,!a.hp,players[i].number);
   if(e-a.guard<420)oval(x,y-u*120,92*u,126*u,'#83eaff25','#a0ffff',2);
  }
  for(const {a,i,x,y,u} of rows){
   const self=i===mine,chosen=i===target,bw=Math.max(70,Math.min(w*.25,u*190)),by=y-u*245;
   c.fillStyle='#071a34f0';c.fillRect(x-bw/2,by-22,bw,26);
   c.fillStyle=side(i)?'#ff586c':'#49b3ff';c.fillRect(x-bw/2,by-2,bw*a.hp/100,6);
   c.textAlign='center';c.font='bold '+Math.max(11,Math.min(16,18*u))+'px system-ui';c.fillStyle=self?'#ffdf49':'#fff';
   c.fillText((self?'▼ 你':(chosen?'◎ ':'')+text(players[i].name.slice(0,5)))+' '+a.hp,x,by-7,bw-4)
  }
  c.restore()
 }
 function frame(group,t,delta,error){
  time=t;skew=delta;d=group.match.duel;clubs=group.clubs;
  mine=group.players.find(u=>u.me).seat;
  players=[...group.players].sort((a,b)=>a.seat-b.seat);
  const id=group.match.id+'-'+d.turn;
  if(lastTurn!==id){
   lockedPitch=null;s.arm=false;s.activated=false;lastTurn=id;turn=d.turn;target=(mine+3)%6;hbp=shot=seen=busy=false;
   aim={x:0,y:0};p=null;result=null;fx=swung=0;kind=0;strong=false
  }
  if(d.ball)lockedPitch=null;
  const battle=!!d.fight&&time>d.fight.start-1760;
  el('exitSolo').hidden=!group.solo;
  const cls=battle?'melee':pitching()&&!d.ball?'throwing':'batting';
  if(root.className!==cls)root.className=cls;
  if(d.field?.live&&time>=d.field.start+220){
   p=null;fieldHUD(error);FieldControl.frame(d,time,mine,players,id,error);return true
  }
  if(typeof FieldControl!=='undefined')FieldControl.clear();
  if(battle){p=null;melee();fightHUD(error);return true}
  if(d.field&&time>=d.field.start+220){p=null;fieldHUD(error);DiamondView.draw(d,time);return true}
  if(d.ball&&!d.play&&!p)p={...d.ball,person:players[d.pitcher],start:d.ball.start-skew,id};
  if(d.play&&!seen){
   seen=true;p=null;fx=d.play.at-skew;
   result={...d.play,person:players[d.batter],x:d.ball.x,y:d.ball.y,pts:d.play.points,kind:d.ball.kind};
   if(d.play.err!==null&&!shot)swung=fx-100
  }
  fieldHUD(error);return false
 }
 el('exitSolo').onclick=()=>Club.quit();
 function guide(){
  if(!d?.diamond||!batting()||d.play||shot||d.ball?.hbp)return;
  const ms=d.ball?.ms??800;
  const before=d.ball?time-d.ball.start:-2000;
  const x=x0-z*.91,y=y0+z*1.22,span=1.82*z;
  if(before<0||before>ms+180)return;
  const a=clamp(before/(ms+160)),target=ms/(ms+160);
  c.save();c.lineCap='round';
  line(x,y,x+span,y,'#051730ca',10);
  line(x+span*(target-.105),y,x+span*(target+.105),y,'#ffe145',6);
  line(x,y,x+span*a,y,'#46d9ff',4);
  oval(x+span*a,y,5,5,'#fff','#052448',1.5);
  c.restore()
 }
 return {padMode,choose,cycle,pitching,location:()=>d?.ball||lockedPitch,guide,innings:()=>!!d?.diamond,open,close,frame,key,action,canArm,batting,marked,aiming,redBat};
})();
