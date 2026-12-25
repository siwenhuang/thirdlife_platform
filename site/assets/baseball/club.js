// 球員屬於此瀏覽器。只在房間中分享公開球員卡。
const Club=(()=>{
 const el=id=>document.getElementById(id),root=el('club'),notice=el('notice');
 const key='thirdlife.ball.v2',sessionKey='thirdlife.ball.seat';
 const clean=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const integer=(v,cap)=>Number.isSafeInteger(v)&&v>=0?Math.min(cap,v):0;
 const names=['擊球','力量','時機'];
 const inkTeam=['藍隊','紅隊'];
 const level=()=>Math.min(99,1+Math.floor(user.xp/100));
 const budget=()=>Math.min(15,level()+2);
 const cost=a=>a.reduce((n,v)=>n+v,0);
 const empty=()=>({name:'新秀'+Math.floor(1000+Math.random()*9000),number:7,skills:[1,1,1],xp:0,games:0,hits:0,hr:0,awards:[],gear:Academy.read()});
 let trial=false;
 let user=empty(),persistent=true,secret='',draft,tab='',group=null,match=null,active=false;
 let msgTimer,pollTimer,skew=0,bestLag=Infinity,submitted=-1,shown=-1,epoch=0,locked=false,lastStamp='',reward='',latestError='';
 const matchNow=()=>Date.now()+skew;
 try{
  let x=JSON.parse(localStorage.getItem(key)||'null');
  if(x&&typeof x.name==='string'&&Array.isArray(x.skills)&&x.skills.length===3){
   user.gear=Academy.read(x.gear);
   user.name=x.name.slice(0,24);user.number=integer(x.number,99);user.xp=integer(x.xp,1e8);
   for(const k of ['games','hits','hr'])user[k]=integer(x[k],1e8);
   user.skills=x.skills.map(v=>integer(v,5));if(cost(user.skills)>budget())user.skills=[1,1,1];
   user.awards=Array.isArray(x.awards)?x.awards.slice(-24):[];
  }
 }catch{persistent=false}
 let cloud=null,syncText='',syncAction='',bootError='',boardRequest=0;
 const loginLink=()=>'/account?back='+encodeURIComponent(location.origin+location.pathname+(location.search||(tab==='board'?'?board=1':tab==='training'?'?player=1':'?lobby=1')));
 function syncStatus(message,action){
  syncText=message;syncAction=action;
  const bar=el('cloudBar');if(bar)bar.innerHTML=accountLine();
  if(action)notify(message+'，請到球員養成處理')
 }
 function accountLine(){
  if(!cloud)return '<span>'+(bootError?clean(bootError):persistent?'訪客 · 本機存檔':'訪客 · 暫存至關閉分頁')+'</span><a href="'+clean(loginLink())+'">登入第三人生</a>';
  return '<span>'+clean(cloud.nickname)+' · 雲端'+clean(syncText)+'</span>'+
   (syncAction?'<button data-do="'+syncAction+'">'+(syncAction==='resolve'?'選擇存檔':'重試同步')+'</button>':'<a href="'+clean(loginLink())+'">平台帳號</a>')
 }
 function rankLine(r){
  return '<div class="rating"><b>'+BallSkills.division(r.rating)+'　'+r.rating+'</b><span>'+r.wins+' 勝　'+r.losses+' 敗　'+r.draws+' 和</span></div>'
 }
 function promptProfile(body){
  tab='restore';root.hidden=false;
  root.innerHTML='<div class="wrap"><div class="panel restore"><h2>第三人生 · 棒球生涯</h2>'+body+'</div></div>'
 }
 function entry(){
  root.hidden=true;tab='';
  const q=new URLSearchParams(location.search);
  if(q.has('room')||q.has('lobby')){
   open('lobby');if(q.has('room'))act('join')
  }else if(q.has('board'))board(0);
  else if(q.has('player'))open('training',q.get('player')==='pitch'?1:q.get('player')==='bat'?2:q.get('player')==='tree'?3:q.get('player')==='kit'?4:0)
 }
 function useProfile(x){
  user={...x,gear:Academy.read(x.gear)};save(false)
 }
 async function restore(){
  promptProfile('<p>正在連接第三人生帳號…</p>');
  try{cloud=await BallAccount.start(syncStatus)}
  catch(err){
   bootError=err.message||'無法連接雲端';
   promptProfile('<p>'+clean(bootError)+'</p><div class="buttons"><a href="'+clean(loginLink())+'">前往平台帳號</a><button data-do="reload">重新連接</button><button data-do="guest">訪客試玩</button></div>');return
  }
  if(!cloud){entry();return}
  syncText='已同步';
  if(cloud.alternative){
   syncText='存檔有衝突';syncAction='resolve';
   promptProfile(choice(cloud.alternative,cloud.profile));return
  }
  if(!cloud.profile){
   promptProfile('<p>歡迎，'+clean(cloud.nickname)+'！可以帶入這台裝置的球員，或從新秀開始。訪客存檔會保留。</p>'+
    '<h3>'+clean(user.name)+'　Lv.'+level()+'　'+user.games+' 場</h3><div class="buttons"><button class="gold" data-do="import">帶入本機球員</button><button data-do="fresh">建立新球員</button></div>');return
  }
  useProfile(cloud.profile);void BallAccount.flush();entry()
 }
 function choice(local,remote){
  const summary=x=>clean(x.name)+' · '+x.games+' 場 · '+x.xp+' XP';
  return '<h3>存檔有衝突</h3><p>本機　'+summary(local)+'</p><p>雲端　'+summary(remote)+'</p><p class="helptext">選擇後會捨棄另一份進度。排位紀錄由伺服器保管，不受影響。</p><div class="buttons"><button data-do="remote">採用雲端</button><button data-do="local">保留本機</button></div>'
 }
 async function resolveSave(){
  try{
   const latest=await BallAccount.latest();
   if(active||group){notify('離房後再處理存檔');return}
   cloud=latest;cloud.alternative=user;
   promptProfile(choice(user,cloud.profile))
  }catch(err){notify(err.message)}
 }
 async function refreshRecord(){
  if(!cloud)return;
  try{
   const data=await BallAccount.latest();cloud.record=data.record;
   if(el('personalRank'))el('personalRank').innerHTML=rankLine(data.record)
  }catch{notify('戰績尚未更新，請稍後重開排行榜')}
 }
 async function board(order){
  if(group?.match&&!group.finished)return;
  const request=++boardRequest,labels=['積分','勝場','安打','全壘打'];
  tab='board';root.scrollTop=0;
  frame('戰績排行榜','<div class="panel standings">'+
   '<div class="between"><h2>3 對 3 排位賽</h2><span class="badge">TOP 50</span></div>'+
   '<div id="personalRank">'+(cloud?rankLine(cloud.record):'<p>登入後可參加排位，戰績依第三人生暱稱公開。</p>')+'</div>'+
   '<div class="sorters">'+labels.map((label,i)=>'<button data-do="sort" data-i="'+i+'" aria-pressed="'+(i===order)+'">'+label+'</button>').join('')+'</div>'+
   '<div id="rankRows" aria-live="polite">正在載入戰績…</div>'+
   '<p class="helptext">六位會員組成兩隊，每人起始 1,000 分。勝 +20、敗 −20、平手不變。未參與投打或格鬥的勝方球員不加分。練習、五球賽和一般房不列入。</p>'+
   '<div class="buttons"><button class="gold" data-do="lobby">'+(group?'返回房間':'前往組隊大廳')+'</button></div></div>');
  if(cloud)refreshRecord();
  try{
   const res=await fetch('/api/baseball/board?sort='+['rating','wins','hits','hr'][order],{signal:AbortSignal.timeout(8000)});
   if(!res.ok)throw Error();
   const {players}=await res.json();
   if(tab!=='board'||request!==boardRequest)return;
   el('rankRows').innerHTML=players.length?
    '<table><thead><tr><th>名次</th><th>球員</th><th>積分</th><th>勝 / 敗 / 和</th><th>安打</th><th>全壘打</th></tr></thead><tbody>'+
    players.map((r,i)=>'<tr class="'+(r.nickname===cloud?.nickname?'self':'')+'"><td>'+(i+1)+'</td><td>'+clean(r.nickname)+'<small>'+BallSkills.division(r.rating)+'</small></td><td>'+r.rating+'</td><td>'+r.wins+' / '+r.losses+' / '+r.draws+'</td><td>'+r.hits+'</td><td>'+r.hr+'</td></tr>').join('')+'</tbody></table>':
    '<div class="emptyRank"><b>首場排位，等你開打</b><p>邀請五位朋友登入並完成第一場比賽，就能上榜。</p></div>'
  }catch{
   if(tab==='board'&&request===boardRequest)el('rankRows').innerHTML='<button data-do="sort" data-i="'+order+'">無法讀取，重新載入</button>'
  }
 }
 function save(upload=true){
  if(cloud){if(upload)BallAccount.save(user)}
  else try{localStorage.setItem(key,JSON.stringify(user))}catch{persistent=false}
  el('playerEntry').innerHTML='<b>LV.'+level()+'</b> 球員養成'+(budget()>cost(user.skills)?' ＋'+(budget()-cost(user.skills)):'');
 }
 function token(){
  if(secret)return secret;
  try{secret=sessionStorage.getItem(sessionKey)||''}catch{}
  if(!/^[0-9a-f]{48}$/.test(secret)){
   secret=Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('');
   try{sessionStorage.setItem(sessionKey,secret)}catch{}
  }
  return secret
 }
 function notify(message){
  clearTimeout(msgTimer);notice.hidden=false;notice.textContent=message;
  msgTimer=setTimeout(()=>notice.hidden=true,3400)
 }
 function award(hits,hr,id='',usage={}){
  if(id&&user.awards.includes(id))return '本場已結算';
  if(id)user.awards=[...user.awards.slice(-23),id];
  const before=level(),old=budget(),exp=100+hits*10+hr*10;
  const prev=user.gear;
  user.gear=BallSkills.grow(prev,usage);
  const gains=[];
  for(const key of ['px','bx'])user.gear[key].forEach((value,i)=>{
   const old=prev[key][i];
   const j=i+(key==='px'?0:9),star=user.gear.stars[j];
   if(star>prev.stars[j])gains.push((key==='px'?types[i].name:BallSkills.batNames[i])+(star===3?' ★ 已突破':' 突破 '+star+'/3'));
   if(value>old)gains.push((key==='px'?types[i].name:BallSkills.batNames[i])+' +'+(value-old)+(BallSkills.rank(value)>BallSkills.rank(old)?' ↑Lv.'+BallSkills.rank(value):''))
  });
  user.games++;user.hits+=hits;user.hr+=hr;user.xp+=exp;save();
  return '經驗 +'+exp+(level()>before?'　LV.'+level():'')+(budget()>old?'　訓練點 +'+(budget()-old):'')+(gains.length?'　'+gains.join('、'):'')
 }
 function career(){
  if(!solo||active||trial)return '';
  return '<p class="careerGain">'+award(s.hits[0],s.hr[0],'',{activated:s.activated})+'</p><button id="trainNow">前往球員養成</button>'
 }
 function person(){
  if(trial)return {name:el('nick').value.trim()||draft.name,number:integer(Number(el('jersey').value),99)};
  return active?mine():user
 }
 function retry(){
  if(!trial)return;
  init();s.arm=true;
  const g=draft.gear,kind=g.signature;
  p={id:'trial-'+now(),kind,x:.12,y:0,start:now()+2100,...BallSkills.pitchStats(kind,g)};
  ui()
 }
 function leaveTrial(){
  if(!trial)return;
  trial=false;init();root.hidden=false
 }
 function gear(){return trial?draft.gear:active?mine()?.gear:solo?user.gear:undefined}
 function used(){return !!(s.activated||active&&mine()?.activated)}
 function armed(){return s.arm&&!used()?gear():undefined}
 function toggle(){
  if(!gear()||used()||screen||s.fight||summary||live()&&!Versus.canArm())return;
  s.arm=!s.arm;lastUI=''
 }
 function consume(){
  const power=armed();if(power){s.activated=true;s.arm=false}
  return power
 }
 function skillUI(){
  const btn=el('spark'),g=gear();
  btn.hidden=!g||!!s.fight||summary||!!p?.hbp;
  if(btn.hidden)return;
  const value=(used()?'已用 · ':armed()?'發動 · ':'F · ')+BallSkills.batNames[g.bat];
  if(btn.textContent!==value){btn.textContent=value;btn.disabled=used();btn.className=armed()?'primed':''}
 }
 function stats(){return BallSkills.equipped(trial?draft.skills:active?mine().skills:solo?user.skills:[0,0,0],gear())}
 function shirtNo(){return trial?person().number:active&&group.versus?group.players.find(q=>q.seat===group.match.duel.batter).number:active?mine().number:solo?user.number:7}
 function avatar(n){
  return '<svg class="shirt" viewBox="0 0 256 225" aria-hidden="true">'+
  '<defs><linearGradient id="cloth" x2="1" y2="1"><stop stop-color="#f0f7ff"/><stop offset=".48" stop-color="#fff"/><stop offset=".78" stop-color="#d4e3ff"/><stop offset="1" stop-color="#afc7eb"/></linearGradient></defs>'+
  '<path d="M99 16 Q128 32 157 16 L212 38 246 95 209 118 188 94 193 206 Q128 219 63 206 L68 94 47 118 10 95 44 38Z" fill="url(#cloth)" stroke="#08265d" stroke-width="5"/>'+
  '<path d="M68 94L77 60 81 163 69 199ZM188 94L179 60 175 163 187 199Z" fill="#90ade3" stroke="none"/>'+
  '<path d="M99 16Q128 32 157 16Q151 43 128 51Q105 43 99 16Z" fill="#153e89" stroke="#0c2a59" stroke-width="5"/>'+
  '<path d="M18 83L55 107M238 83L201 107M65 193Q128 203 191 193" stroke="#174fb2" stroke-width="8"/>'+
  '<path d="M22 76L59 99M234 76L197 99" stroke="#edb41c" stroke-width="4"/>'+
  '<text x="128" y="80" text-anchor="middle" font-family="Arial" font-size="15" font-weight="900" letter-spacing="2" fill="#164293" stroke="none">DIAMOND</text>'+
  '<text x="128" y="166" text-anchor="middle" font-family="Arial" font-size="86" font-weight="1000" fill="#154db6" stroke="#092b75" stroke-width="2">'+n+'</text></svg>'
 }
 function card(){
  return '<div class="panel card"><div class="between"><span class="playerName">'+clean(user.name)+'</span><span class="level">LV.'+level()+'</span></div>'+avatar(user.number)+
  '<div><div class="between tiny"><span>球員經驗</span><span>'+(level()===99?'MAX':user.xp%100+' / 100')+'</span></div><div class="exp"><i style="width:'+(level()===99?100:user.xp%100)+'%"></i></div></div>'+
  '<div class="numbers">'+['完賽','安打','全壘打'].map((v,i)=>'<div><b>'+[user.games,user.hits,user.hr][i]+'</b>'+v+'</div>').join('')+'</div>'+
  '<div class="equipped" id="loadoutReadout">'+Academy.badges(user.gear)+'</div>'+
  (tab==='training'?'':'<div class="buttons"><button data-do="training">球員養成 · '+(budget()-cost(user.skills))+' 點可用</button></div>')+'</div>'
 }
 function frame(label,html){
  Academy.close();root.hidden=false;
  root.innerHTML='<div class="wrap"><div class="bar"><h1>'+label+'</h1><div class="tabs">'+
    '<button data-do="training" class="'+(tab==='training'?'chosen':'')+'">球員養成</button>'+
    '<button data-do="lobby" class="'+(tab==='lobby'?'chosen':'')+'">組隊大廳</button>'+
    '<button data-do="board" class="'+(tab==='board'?'chosen':'')+'">排行榜</button>'+
    '<button data-do="'+(group?'leave':'field')+'">'+(group?'離開房間':'回球場')+'</button></div></div><div id="cloudBar">'+accountLine()+'</div>'+html+'</div>';
 }
 function open(which,section=0){
  if(active)return;
  if(group?.match&&which==='training'){notify('請先回到待機房間或離開房間');return}
  root.scrollTop=0;
  if(which==='training'){
   tab=which;draft={...user,gear:Academy.read(user.gear),skills:[...user.skills]};
   frame('我的球員','<div class="spread">'+card()+'<div class="panel">'+
    '<div id="discipline"></div><div id="basePanel"><div class="idform"><label>球員暱稱<input id="nick" maxlength="12" autocomplete="off" value="'+clean(draft.name)+'"></label><label>背號<input id="jersey" inputmode="numeric" maxlength="2" value="'+draft.number+'"></label></div>'+
    '<div class="between"><h2>能力訓練</h2><span class="badge" id="available"></span></div><div id="workout"></div>'+
    '<p class="helptext">完成單人練習或組隊賽可得 100 經驗（組隊需參與投打或格鬥）。安打再加 10，全壘打另加 10。每 100 經驗升一級，最多 15 點，可免費重配。</p>'+
    '</div>'+Academy.layout+
    '<div class="buttons"><button id="redistribute" data-do="reset">重配</button><button id="testSkill" data-do="testSkill" hidden>試招</button><button class="gold" data-do="save">儲存球員</button></div>'+
    '<p class="helptext">'+(cloud?'登入後自動同步球員、裝備及養成進度。':persistent?'進度儲存在此瀏覽器。清除網站資料會移除球員。':'這個瀏覽器無法儲存，關閉分頁後進度會消失。')+'</p></div></div>');
   el('jersey').oninput=()=>{root.querySelector('.shirt').outerHTML=avatar(integer(Number(el('jersey').value),99))};
   workout();
   Academy.open(draft.gear,section,i=>{
    user.gear.px[i]=Math.min(24,user.gear.px[i]+1);save();return user.gear.px[i]
   })
  }else{
   tab='lobby';if(group){renderRoom(true);return}
   const code=new URLSearchParams(location.search).get('room')||'';
   frame('組隊大廳','<div class="spread">'+card()+'<div class="panel">'+
    '<div class="between"><h2>3 對 3 真人投打</h2><span class="badge">六人亂鬥</span></div>'+
    '<p>每人輪流投 2 球、打 2 球，隊友可以應援。每隊能投一次觸身球，兩隊六人一起衝上場對決 12 秒！</p>'+
    '<div class="buttons"><button class="gold" data-do="versus">建立真人投打房</button><button data-do="create">電腦投球 · 五球賽</button></div><div class="divider"></div>'+
    '<div class="rankInvite"><div class="between"><h3>3 對 3 排位賽</h3><button data-do="ranked">'+(cloud?'建立排位房':'登入參賽')+'</button></div>'+
    (cloud?'<div id="personalRank">'+rankLine(cloud.record)+'</div>':'')+
    '<div class="tiny">六個不同帳號，統一三項能力及技能為 Lv.3，保留裝備和路線。戰績以平台暱稱公開。勝 +20、敗 −20。</div></div>'+
    '<h3>加入好友的房間</h3><div class="joinline"><input id="joinCode" maxlength="6" aria-label="房號" placeholder="輸入六碼房號" autocomplete="off" value="'+clean(code.slice(0,6))+'"><button data-do="join">加入房間</button></div>'+
    '<p class="helptext">進房後可換隊，空位由電腦補齊。真人投打包含觸身球群架，五球賽只比打擊總分。</p>'+
    '<div class="buttons"><button data-do="field">單人練習</button><button data-do="preview">3 對 3 動畫</button></div></div></div>')
  }
 }
 function workout(){
  const left=budget()-cost(draft.skills);
  el('available').textContent='可用 '+left+' 點';
  el('workout').innerHTML=names.map((name,i)=>{
   const n=draft.skills[i];
   const detail=['打擊範圍半徑 +'+(n*.021/.67*100).toFixed(1)+'%（巧打）','全壘打所需精準度降低 '+(n*2.2).toFixed(1)+' 個百分點','出棒容許時間前後各 +'+n*5+' 毫秒'][i];
   return '<div class="row"><div class="between"><h3>'+name+'　'+n+' / 5</h3><div class="step">'+
    '<button aria-label="減少'+name+'" data-do="minus" data-i="'+i+'" '+(!n?'disabled':'')+'>−</button>'+
    Array.from({length:5},(_,k)=>'<i class="'+(k<n?'on':'')+'"></i>').join('')+
    '<button aria-label="增加'+name+'" data-do="plus" data-i="'+i+'" '+(n===5||!left?'disabled':'')+'>＋</button></div></div><div class="tiny">'+detail+'</div></div>'
  }).join('')
 }
 function mine(){return group?.players.find(p=>p.me)}
 function total(p){return p.scores.reduce((sum,v)=>sum+(v||0),0)}
 function sums(){return [0,1].map(i=>group.players.filter(p=>Math.floor(p.seat/3)===i).reduce((sum,p)=>sum+total(p),0))}
 function invite(){return location.origin+location.pathname+'?room='+group.code}
 function roomView(side){
  const result=!!group.match;
  return '<div class="squad '+(side?'red':'')+'"><div class="between squadTitle"><h3>'+inkTeam[side]+'</h3><strong>'+
   (result?sums()[side]+' 分':group.players.filter(p=>Math.floor(p.seat/3)===side).length+' / 3')+'</strong></div>'+
   Array.from({length:3},(_,i)=>{
    const u=group.players.find(p=>p.seat===i+side*3);
    if(!u)return '<div class="seat empty"><span class="uniform">＋</span>等待隊友<span class="tiny">'+(group.ranked?'排位限真人':'開賽由電腦補位')+'</span></div>';
    const tag=result?total(u)+' 分':!u.online?'離線':u.ready?'已準備':'準備中';
    return '<div class="seat '+(u.me?'self':'')+'"><span class="uniform">'+u.number+'</span><div class="seatInfo"><span class="nick">'+clean(u.name)+(u.me?'（你）':'')+'</span><span class="tiny">'+(u.departed?'已離房':u.bot?'電腦':(u.host?'房主 · ':'')+'LV.'+u.level+' · '+u.skills.join(' / '))+'</span></div><span class="'+(result?'points':u.ready&&u.online?'status ok':'status')+'">'+tag+'</span></div>'
   }).join('')+'</div>'
 }
 function renderRoom(force=false){
  if(tab!=='lobby'||!group||active)return;
  const u=mine();if(!u)return;
  const stamp=group.rev+':'+group.finished+':'+group.players.map(v=>+v.online).join('');
  if(!force&&stamp===lastStamp)return;lastStamp=stamp;
  const ready=(!group.ranked||group.players.length===6)&&group.players.every(v=>v.ready&&v.online),tot=sums();
  let heading=group.ranked?'3 對 3 排位賽':group.versus?'3 對 3 真人投打':'組隊大廳',actions='',desc='';
  if(group.finished){
   heading=tot[0]===tot[1]?'平手！':inkTeam[Number(tot[0]<tot[1])]+'獲勝！';
   actions=u.host?'<button class="gold" data-do="again">原班再戰</button>':'<span>等待房主重開</span>';
   desc=reward+'　你的成績 '+total(u)+' 分'+(group.ranked?'　排位積分 '+(u.delta>0?'+':'')+u.delta:'');
  }else{
   actions='<button data-do="switch">換隊</button><button data-do="ready" class="'+(u.ready?'':'gold')+'">'+(u.ready?'取消準備':'我準備好了')+'</button>'+
     (u.host?'<button data-do="start" class="gold" '+(ready?'':'disabled')+'>開始比賽</button>':'');
   desc=group.ranked&&group.players.length<6?'排位需六位會員，還差 '+(6-group.players.length)+' 人。':ready?(u.host?'全員準備完成，可以開賽。':'等待房主開賽。'):'全員準備後由房主開賽。數字依序為擊球、力量、時機。'
  }
  frame(heading,'<div class="panel"><div class="between"><div><div class="tiny">'+(group.finished?heading:group.ranked?'排位賽 · 能力與技能 Lv.3':group.versus?'真人投打 · 觸身球亂鬥':'五球打擊賽')+'</div><div class="roomCode">'+group.code+'</div></div>'+
  (!group.match?'<button data-do="copy">複製邀請連結</button>':'<h2>'+tot[0]+' 比 '+tot[1]+'</h2>')+'</div>'+
  '<div class="sides">'+roomView(0)+roomView(1)+'</div><div class="tiny">'+desc+'</div>'+
  (group.finished&&group.ranked&&cloud?'<div id="personalRank">'+rankLine(cloud.record)+'</div>':'')+
  '<div class="buttons">'+actions+'</div><div class="liveText" id="signal">'+(latestError||roomHint())+'</div>'+
   (group.versus&&!group.finished?'<p class="helptext">投球前拖曳瞄準，選球後按投球。★ 是你的必殺球，紫色三招共用一次。按 F 預備打者技能，觸身球每隊一次。打擊時移動準星，按空白鍵或揮棒。亂鬥時點選對手或按 1～3，再用 J 快拳、K 重拳、L 防禦、I 閃避。快拳可打斷重拳，重拳能破防。</p>':'')+'</div>')
 }
 function roomHint(){
  return group?.versus?'輪流投打共 12 球 · 投手逾時自動投球 · 觸身球加 100 分，群架勝負另計':'每人 5 球 · 自動發球 · 依隊伍總分決勝'
 }
 function payload(profile=user){return {number:profile.number,name:profile.name,level:level(),skills:profile.skills,gear:profile.gear}}
 function resetLink(){
  Versus.close();epoch++;clearTimeout(pollTimer);group=null;match=null;lastStamp='';bestLag=Infinity;skew=0;locked=false;
  active=false;el('hud').classList.remove('online');el('teamClock').hidden=true;latestError='';reward='';tab='';
  history.replaceState(null,'',location.pathname);
 }
 function settle(marks,id,member){
  if(member?.played===false)return '本場未參與投打或格鬥，不計經驗';
  if(group?.ranked&&member.gear)member={...member,gear:{...member.gear,px:user.gear.px,bx:user.gear.bx}};
  return marks.some(v=>v!==null)?award(marks.filter(v=>v>0).length-(member?.walks||0),marks.filter(v=>v===500).length,id,member):'本場未出棒，沒有經驗獎勵'
 }
 function sync(r){
  if(group&&(group.code!==r.code||group.rev>r.rev||group.rev===r.rev&&group.now>r.now))return;
  group=r;
  const prev=mine()?.previous;
  if(prev&&prev.scores.some(v=>v!==null)&&!user.awards.includes(prev.id))notify(settle(prev.scores,prev.id,prev));
  if(r.match&&!r.finished){
   if(!active||match?.id!==r.match.id){
    trial=false;tab='';Academy.close();root.hidden=true;closeBox();init();match=r.match;active=true;
    submitted=shown=-1;el('teamClock').hidden=false;
    el('hud').classList.add('online');el('brush').hidden=true;
    reward='';lastUI='';strong=false;
    if(r.versus){Versus.open();clearTimeout(pollTimer);pollTimer=setTimeout(poll,160)}
   }
   return
  }
  if(r.versus)Versus.close();
  if(r.finished){
   if(!match||active||match.id!==r.match.id){
    const marks=mine().scores;
    reward=settle(marks,r.match.id,mine());if(r.ranked)refreshRecord();
    active=false;el('teamClock').hidden=true;el('hud').classList.remove('online');init();
    match=r.match;tab='lobby';lastStamp='';
   }
  }else if(match){
   active=false;el('teamClock').hidden=true;el('hud').classList.remove('online');match=null;tab='lobby';init()
  }
  renderRoom()
 }
 async function rpc(op,more={}){
  const seq=epoch;
  const auth=cloud&&(group?.ranked||more.ranked||op==='join')?await BallAccount.headers():{};
  if(seq!==epoch)return;
  const begin=Date.now();
  const response=await fetch('/api/baseball/room',{method:'POST',headers:{'content-type':'application/json','x-ball-player':token(),...auth},
    body:JSON.stringify({op,code:group?.code,...more}),signal:AbortSignal.timeout(6500)});
  const r=await response.json();
  if(seq!==epoch)return;
  if(!response.ok){
   if(group&&[401,403,404].includes(response.status)&&op==='poll'){
    el('hud').classList.remove('online');resetLink();init();open('lobby');notify(r.error)
   }
   throw Error(r.error||'請稍後重試')
  }
  if(op==='leave')return;
  const lag=Date.now()-begin;
  if((!active||group?.versus&&!group.match.duel.ball)&&lag<=bestLag){bestLag=lag;skew=r.now-begin-lag/2}
  latestError='';if(el('signal'))el('signal').textContent=roomHint();
  const first=!group;
  sync(r);
  if(first){
   history.replaceState(null,'','?room='+r.code);
   clearTimeout(pollTimer);pollTimer=setTimeout(poll,1300)
  }
 }
 async function poll(){
  const seq=epoch;if(!group)return;
  try{await rpc('poll')}catch{
   if(seq!==epoch)return;
   latestError='連線中斷，正在重試…';
   if(el('signal'))el('signal').textContent=latestError
  }
  if(seq===epoch&&group){clearTimeout(pollTimer);pollTimer=setTimeout(poll,group.versus&&active?(latestError?900:group.match.duel.fight?100:235):document.hidden?6500:active?1150:2200)}
 }
 async function act(action,i){
  if(locked||active)return;
  if(action==='reload'){location.reload();return}
  if(action==='guest'){entry();return}
  if(action==='import'||action==='fresh'){
   if(action==='fresh'){
    user=empty();
    if(!/席溫|管理員|系統|官方|admin|gm|第三人生/i.test(cloud.nickname))user.name=cloud.nickname
   }
   save();entry();return
  }
  if(action==='retry'){await BallAccount.flush();return}
  if(action==='resolve'){await resolveSave();return}
  if(action==='remote'||action==='local'){
   const local=action==='local';
   BallAccount.resolve(cloud,local);useProfile(local?cloud.alternative:cloud.profile);
   delete cloud.alternative;entry();return
  }
  if(action==='sort'||action==='board'){await board(action==='sort'?i:0);return}
  if(action==='ranked'&&!cloud){location.href=loginLink();return}
  if(tab==='training'&&action==='testSkill'){
   if(!Academy.validTitle(draft.gear.title)){notify('請先修正必殺球名或留空');return}
   trial=true;root.hidden=true;retry();return
  }
  if(tab==='training'&&Academy.handle(action,i))return;
  if(action==='training'||action==='lobby'){open(action);return}
  if(action==='field'){
   Academy.close();root.hidden=true;tab='';
   history.replaceState(null,'',location.pathname);return
  }
  if(action==='preview'){location.href='/games/baseball/preview';return}
  if(action==='copy'){
   try{await navigator.clipboard.writeText(invite());notify('已複製房間連結')}catch{prompt('複製邀請連結',invite())}
   return
  }
  if(action==='minus'||action==='plus'||action==='reset'){
   if(action==='reset')draft.skills=[0,0,0];
   else if(action==='plus'&&budget()>cost(draft.skills)&&draft.skills[i]<5)draft.skills[i]++;
   else if(action==='minus'&&draft.skills[i]>0)draft.skills[i]--;
   workout();return
  }
  locked=true;
  try{
   if(action==='save'){
    const nickname=el('nick').value.trim().normalize('NFC'),num=el('jersey').value.trim();
    if(!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9_]{2,12}$/u.test(nickname)||/席溫|管理員|系統|官方|admin|gm|第三人生/i.test(nickname))throw Error('暱稱請用 2～12 個中文字、英數或底線，避開保留名稱');
    if(!/^[0-9]{1,2}$/.test(num))throw Error('請輸入 0～99 的背號');
    if(!Academy.validTitle(draft.gear.title))throw Error('必殺球名稱請用 2～8 個中文字、英數或底線，或留空使用原名');
    draft.name=nickname;draft.number=Number(num);
    if(group)await rpc('profile',{card:payload(draft)});
    user={...user,name:draft.name,number:draft.number,skills:draft.skills.slice(),gear:Academy.read(draft.gear)};save();Academy.close();s.arm=false;
    if(group)open('lobby');else{root.hidden=true;tab='';history.replaceState(null,'',location.pathname)}
    notify(cloud?'已套用球員配置':persistent?'已儲存球員':'僅在這個分頁暫存');return
   }
   if(action==='leave'){
    try{await rpc('leave')}catch(err){if(!confirm('目前無法通知房間。要直接離開，等席位自動釋出嗎？'))return}
    resetLink();open('lobby');return
   }
   if(['create','versus','join','ranked'].includes(action)){
    const code=el('joinCode').value.trim().toUpperCase();
    if(action==='join'&&!/^[A-Z2-9]{6}$/.test(code))throw Error('請輸入六碼房號');
    notify(action!=='join'?'正在建立房間…':'正在加入房間…');
    await rpc(action==='join'?'join':'create',{code,ranked:action==='ranked',versus:action!=='create',card:payload()});notice.hidden=true;return
   }
   if(group)await rpc(action,{ready:!mine().ready,match:match?.id,card:action==='ready'?payload():undefined})
  }catch(err){notify(err.message||'無法連線，請再試一次')}finally{locked=false}
 }
 function swing(a){
  if(group?.versus){Versus.action(true);return}
  if(!p||pending||submitted===shown||Date.now()<p.start)return;
  pending=true;submitted=shown;swung=Date.now();
  const input={...a,t:Math.max(0,swung-p.start),skill:!!consume()};
  const self=mine();
  const r=judge(p,input);p=null;showResult(r);
  s.scores[0]+=r.pts;s.hits[0]+=Number(r.level>=2);s.hr[0]+=Number(r.level===4);
  const shot={match:match.id,n:shown,...input};
  rpc('swing',shot).catch(()=>{if(active&&match.id===shot.match&&self)notify('未收到伺服器確認，以記分板為準')})
 }
 function tick(){
  const t=matchNow(),pitches=match.pitches;
  let n=0;
  while(n<4&&t>=pitches[n+1].start-2250)n++;
  if(shown!==n){
   shown=n;p={...pitches[n],id:match.id+n,start:pitches[n].start-skew};pending=false;
   s.n=n;result=null;fx=0;swung=0;lastUI=''
  }
  const diff=t-pitches[n].start,k=types[pitches[n].kind];
  if(p&&diff>=k.ms+162){const r=judge(p,{pass:true,x:0,y:0,t:0});p=null;showResult(r)}
 }
 function scoreboard(){
  const t=matchNow(),n=shown,diff=t-match.pitches[n].start,k=types[match.pitches[n].kind];
  const left=Math.ceil(-diff/1000),team=mine().seat<3?'藍隊':'紅隊';
  const points=sums(),label=latestError|| (t>=match.end?'結算中…':left>0?left+' 秒後出手':diff<k.ms+162?'揮棒！':n===4?'等待結算':'下一球準備');
  const html='<b>'+team+'</b>　'+points[0]+' : '+points[1]+'　'+label;
  const btn=el('action'),txt=p&&diff>=0?'揮棒':(p?'準備打擊':'等待下一球');
  if(el('teamClock').innerHTML!==html)el('teamClock').innerHTML=html;
  if(btn.textContent===txt&&el('modeName').textContent==='組隊打擊賽')return;
  btn.disabled=!(p&&diff>=0);btn.textContent=txt;
  el('num').textContent='0'+(n+1)+' / 05';el('modeName').textContent='組隊打擊賽'
 }
 function setup(){
  save();
  root.onclick=e=>{const btn=e.target.closest('button[data-do]');if(btn)act(btn.dataset.do,Number(btn.dataset.i))};
  el('spark').onclick=toggle;el('tryBack').onclick=leaveTrial;
  el('clubEntry').onclick=()=>open('lobby');el('playerEntry').onclick=()=>open('training');
  if(typeof BallAccount==='undefined')entry();
  else{
   window.addEventListener('online',()=>{if(cloud)void BallAccount.flush()});
   void restore()
  }
 }
 function live(){return active&&group?.versus}
 function field(){return Versus.frame(group,matchNow(),skew,latestError)}
 function command(op,body){
  if(!live())return Promise.resolve();
  return rpc(op,{...body,match:group.match.id,turn:group.match.duel.turn}).catch(err=>notify(err.message||'操作未送達'))
 }
 return {setup,stats,gear,person,trial:()=>trial,retry,leaveTrial,armed,toggle,skillUI,consume,used,shirtNo,career,swing,tick,scoreboard,open,live,field,command,visible:()=>!root.hidden,playing:()=>active}
})();
