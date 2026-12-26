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
  if(!cloud&&tab==='league')return '<span>訪客 · 聯盟預覽</span><a href="'+clean(leagueLogin())+'">登入第三人生</a>';
  if(!cloud)return '<span>'+(bootError?clean(bootError):persistent?'訪客 · 本機存檔':'訪客 · 暫存至關閉分頁')+'</span><a href="'+clean(loginLink())+'">登入第三人生</a>';
  return '<span>'+clean(cloud.nickname)+' · 雲端'+clean(syncText)+'</span>'+
   (syncAction?'<button data-do="'+syncAction+'">'+(syncAction==='resolve'?'選擇存檔':'重試同步')+'</button>':'<a href="'+clean(loginLink())+'">平台帳號</a>')
 }
 function rankLine(r){
  return '<div class="rating"><b>'+BallSkills.division(r.rating)+'　'+r.rating+'</b><span>'+r.wins+' 勝　'+r.losses+' 敗　'+r.draws+' 和</span></div>'
 }
 function promptProfile(body){
  tab='restore';root.hidden=false;
  root.innerHTML='<div class="wrap"><div class="panel restore ballIntro"><div class="opTag">THIRD LIFE　/　BASEBALL</div><h2>三人上場</h2>'+body+'</div></div>'
 }
// 聯盟頁與配對共用平台登入，伺服器決定任務進度與獎勵。
 const leagueTabs=['每日任務','賽季獎勵','裝備升階','球隊公會','聊天室','公會商店'];
 const leagueSlugs=['daily','season','forge','guild','chat','shop'];
 let leagueData,leaguePage=0,leagueRev=0,queueTimer,queueBusy=false,cancelling=false;
 const tierBadge=n=>'<small class="tier t'+n+'">'+BallSkills.rarities[n]+'</small>';
 const emblem='<svg class="emblem" viewBox="0 0 100 100" aria-hidden="true"><path fill="#122c60" stroke="#ffe37e" stroke-width="4" d="M10 11L50 4 90 11 86 60Q82 77 50 94Q18 77 14 60Z"/><path fill="#ffc531" stroke="#ffec9e" d="M30 24H70V37Q70 55 56 59L55 68H67V74H33V68H45L44 59Q30 55 30 37Z"/><path d="M30 29H19Q19 49 34 49M70 29H81Q81 49 66 49" fill="none" stroke="#ffdd57" stroke-width="4"/><path fill="#995319" stroke="none" d="M50 29L53 36 61 37 55 42 57 50 50 46 43 50 45 42 39 37 47 36Z"/></svg>';
 function leagueLogin(){
  return '/account?back='+encodeURIComponent(location.origin+location.pathname+(tab==='league'?'?league='+leagueSlugs[leaguePage]:'?lobby=1'))
 }
 async function leagueAPI(body){
  const headers=cloud?await BallAccount.headers():{};
  if(body){headers['content-type']='application/json';headers['x-ball-player']=token()}
  const response=await fetch('/api/baseball/league',{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(7000)});
  const data=await response.json();
  if(!response.ok)throw Object.assign(Error(data.error||'聯盟目前無法連線'),{status:response.status});
  return data
 }
 function setQuality(quality){
  if(!cloud)return;
  cloud.quality=quality||Array(6).fill(0);user.gear.quality=cloud.quality;
 }
 const presenceText={online:'在線',party:'組隊中',playing:'比賽中',searching:'配對中',offline:'離線'};
 const inviteBox=el('inviteBox');
 let pulseTimer,pulseBusy=false,inbox=[],dismissed='',chatTimer,chatSession;
 function canShowInvite(){
  return cloud&&!active&&!group&&!trial&&!['restore','queue','squad'].includes(tab)
 }
 function renderInvite(){
  const first=inbox[0];
  if(!canShowInvite()||!first||dismissed===first.id+first.sent){inviteBox.hidden=true;return}
  const line=clean(first.name)+' 邀你加入'+(first.war?'公會戰':'三人排位');
  const html='<div><small>組隊邀請 · '+inbox.length+' 則</small><b>'+line+'</b></div>'+
    '<button data-alert="go">查看</button><button data-alert="hide" aria-label="收起通知">×</button>';
  if(inviteBox._html!==html){inviteBox.innerHTML=html;inviteBox._html=html}
  inviteBox.hidden=false
 }
 async function pulse(){
  if(!cloud||pulseBusy)return;
  clearTimeout(pulseTimer);pulseBusy=true;
  try{
   if(!document.hidden||active){
    const result=await leagueAPI({op:'pulse',playing:active});
    inbox=result.invites;renderInvite();
    const count=(result.unread||[]).reduce((n,r)=>n+r.count,0);
    if(count>mailCount&&!active&&!group&&!inbox.length&&tab!=='squad')notify('有 '+count+' 則未讀私訊，請到好友頁查看');
    mailCount=count;if(el('mailDot'))el('mailDot').textContent=count?' · '+count:''
   }
  }catch{inviteBox.hidden=true}
  finally{pulseBusy=false;if(cloud)pulseTimer=setTimeout(pulse,active?10000:7000)}
 }
 inviteBox.onclick=e=>{
  const action=e.target.closest('button')?.dataset.alert;
  if(!action||!canShowInvite()||locked||!inbox.length)return;
  if(action==='hide'){dismissed=inbox[0].id+inbox[0].sent;inviteBox.hidden=true;return}
  if((tab==='training'||el('chatInput')?.value)&&!confirm('查看邀請會離開目前頁面，未儲存的修改或訊息將會清除。繼續嗎？'))return;
  inviteBox.hidden=true;void showSquad()
 };
 let pushReg,device,pushKey,pushBusy=false,mailCount=0;
 function pushView(text,on=false,ready=false){
  const box=el('mobilePush');if(!box||tab!=='squad')return;
  box.innerHTML='<div class="between"><b>手機推播</b>'+(ready?(on?scButton('testPush','測試')+scButton('offPush','關閉'):scButton('onPush','開啟通知',0,true)):'')+'</div><p class="tiny">'+clean(text)+'</p>'
 }
 const mobileTip='接收組隊邀請和好友私訊提醒，鎖定畫面隱藏私訊內容。iPhone、iPad 請先用 Safari 加入主畫面，再從圖示開啟。';
 async function pushInit(){
  pushView(cloud?mobileTip:'登入後可在這台裝置開啟通知。'+mobileTip);
  if(!cloud||typeof navigator==='undefined'||!('serviceWorker' in navigator)||!window.PushManager||!window.Notification)return;
  try{
   const r=await navigator.serviceWorker.register('/games/baseball-sw.js',{scope:'/games/baseball'});
   pushReg=await navigator.serviceWorker.ready;
   if(pushReg.scope!==r.scope)throw Error('請重新開啟遊戲');
   device=await pushReg.pushManager.getSubscription();
   const res=await leagueAPI({op:'pushInfo',endpoint:device?.endpoint});
   pushKey=res.key;
   pushView(Notification.permission==='denied'?'通知已封鎖，請從裝置設定允許通知。':res.enabled?'此裝置已開啟。'+mobileTip:mobileTip,res.enabled,Notification.permission!=='denied'||res.enabled)
  }catch{pushView('無法連接推播服務。'+mobileTip)}
 }
 async function pushAction(op){
  if(pushBusy||!pushReg||!pushKey)return;
  pushBusy=true;
  try{
   if(op==='onPush'){
    if(await Notification.requestPermission()!=='granted')throw Error('未取得通知權限');
    const bytes=Uint8Array.from(atob(pushKey.replace(/-/g,'+').replace(/_/g,'/')),s=>s.charCodeAt(0));
    device=await pushReg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
    await leagueAPI({op:'pushOn',endpoint:device.endpoint,...device.toJSON().keys});
    pushView('此裝置已開啟，可傳送測試通知。',true,true)
   }else if(op==='offPush'){
    await leagueAPI({op:'pushOff',endpoint:device.endpoint});
    await device.unsubscribe();device=null;pushView(mobileTip,false,true)
   }else{
    await leagueAPI({op:'pushTest',endpoint:device.endpoint});notify('已交給推播服務，請查看手機')
   }
  }catch(err){notify(err.message||'無法設定通知')}
  finally{pushBusy=false}
 }
 function showMail(i){
  const target=squadState.friends?.[i];if(target?.status!=='friend')return;
  const pane=el('dmPane');pane.hidden=false;
  pane.innerHTML='<div class="between"><h3>私訊 · '+clean(target.name)+'</h3>'+scButton('closeDM','收起')+'</div><div id="chatStatus" class="tiny" role="status">讀取中…</div><div id="chatFeed" role="log" aria-label="好友私訊"></div><div class="teamForm"><label>私人訊息<input id="chatInput" maxlength="200" autocomplete="off" placeholder="限雙向好友"></label><button data-do="say" class="gold" id="chatSend">送出</button></div><p class="tiny">顯示最近 50 則。移除好友後，這段對話將無法再開啟。</p>';
  watchChat(null,target.name);pane.scrollIntoView?.({block:'nearest'})
 }
 function clubProgress(g){
  if(!g)return '';
  return '<div class="clubXP"><div class="between"><b>'+clean(g.title)+' · Lv.'+g.level+'</b><span>'+g.xp+' XP</span></div><div class="exp"><i style="width:'+(g.level===10?100:g.xp%100)+'%"></i></div><div class="tiny">'+(g.level===10?'已達滿級':'再 '+(100-g.xp%100)+' XP 升級')+'　公會戰勝 50、和 30、敗 20 XP，跨季累積。</div></div>'
 }
 function guildShop(d){
  return (clubProgress(d.guild)||'<div class="teamMember"><b>加入公會即可兌換</b><button data-do="league" data-i="3">前往公會</button></div>')+
   '<p class="tiny">使用個人獎章購買永久稱號。配戴後會顯示於組隊席位、公會聊天和好友私訊，轉隊仍可使用。</p><div class="merch">'+d.shop.map((item,i)=>{
    const open=d.guild?.level>=item.level;
    const label=item.equipped?'卸下':item.owned?'配戴':!open?'公會 Lv.'+item.level+' 開放':item.price+' 獎章';
    return '<div class="merchCard m'+i+'"><small>LV. '+item.level+'　'+(item.owned?'已擁有':item.price+' 獎章')+'</small><i>'+item.icon+'</i><b>'+item.name+'</b><button data-do="merch" data-i="'+i+'" '+(!item.owned&&(!open||d.medals<item.price)?'disabled':'class="gold"')+'>'+label+'</button></div>'
   }).join('')+'</div>'
 }
 function chatPanel(team){
  if(!team)return '<div class="warPanel"><h2>公會專屬聊天室</h2><p>加入球隊公會後，就能在這裡約戰、討論球路和找隊友。</p><div class="buttons"><button data-do="league" data-i="3">前往球隊公會</button></div></div>';
  return '<div class="between"><h3>'+clean(team.title)+' · '+team.members.length+' 人</h3><span id="chatStatus" class="tiny" role="status">連線中…</span></div>'+
    '<div id="chatFeed" role="log" aria-label="公會聊天訊息" tabindex="0"></div>'+
    '<div class="teamForm chatSend"><label>傳訊息給隊員<input id="chatInput" placeholder="約隊友上場…" autocomplete="off" maxlength="140"></label><button id="chatSend" data-do="say" class="gold">送出</button></div>'+
    '<p class="tiny">僅公會成員可查看入會後最近 50 則訊息。每則限 140 字，發言間隔 2 秒。</p>'
 }
 function watchChat(guild,friend){
  const session=chatSession={guild,friend,input:el('chatInput'),feed:el('chatFeed'),status:el('chatStatus'),send:el('chatSend'),rev:leagueRev,seq:0,last:0};
  if(friend)session.send.disabled=true;
  session.input.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();void refreshChat(session,true)}
  };
  void refreshChat(session)
 }
 const inChat=c=>c&&c===chatSession&&(c.friend?tab==='squad'&&!active:c.rev===leagueRev&&tab==='league'&&leaguePage===4);
 async function refreshChat(c,send=false){
  if(!inChat(c)||c.busy)return;
  const text=c.input.value.trim();
  if(c.stopped)return;
  if(send&&c.friend&&!c.channel){notify('正在連接私訊，請等連線完成再送出');return}
  if(send&&!text){notify('請先輸入訊息');return}
  clearTimeout(chatTimer);
  const seq=++c.seq;
  try{
   if(!send&&document.hidden)return;
   if(send){
    c.busy=true;c.send.disabled=true;
    if(c.retry?.text!==text)c.retry={text,nonce:Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('')};
   }
   const {messages,channel}=await leagueAPI(c.friend?{op:send?'dmSend':'dm',name:c.friend,channel:c.channel,...(send?c.retry:{})}:send?{op:'say',guild:c.guild,...c.retry}:{op:'chat',guild:c.guild});
   if(!inChat(c)||seq<c.last)return;
   if(c.friend){c.channel=channel;c.send.disabled=!!c.busy}
   c.last=seq;
   if(send){
    if(c.input.value.trim()===text)c.input.value='';
    c.retry=null
   }
   const feed=c.feed,signature=JSON.stringify(messages);
   if(c.signature!==signature){
    const stick=!c.signature||send||feed.scrollHeight-feed.clientHeight-feed.scrollTop<44;
    c.signature=signature;
    feed.innerHTML=messages.map(m=>{
     const time=new Date(m.time+28800000).toISOString().slice(5,16).replace('T',' ');
     return '<div class="bubble'+(m.me?' mine':'')+'"><small>'+clean(m.name)+(m.badge?' · '+clean(m.badge):'')+'　'+time+'</small><p>'+clean(m.text)+'</p></div>'
    }).join('')||'<p class="tiny">還沒有訊息，來約場球吧！</p>';
    if(stick)feed.scrollTop=feed.scrollHeight
   }
   c.status.textContent='已連線 · 自動更新'
  }catch(err){
   if(!inChat(c)||seq<c.last)return;
   c.status.textContent=err.message;
   if(send)notify(err.message);
   if(err.status===403||err.status===401){
    c.feed.innerHTML='';c.input.disabled=true;c.stopped=true;return
   }
  }finally{
   if(send){c.busy=false;c.send.disabled=!!c.stopped}
   if(inChat(c)&&seq===c.seq&&!c.stopped)chatTimer=setTimeout(()=>refreshChat(c),4000)
  }
 }
 function warRewards(d){
  return '<div class="warPanel"><div class="between"><h2>公會戰賽季獎勵</h2><span class="badge">每月結算</span></div>'+
   taskRows(d.warRewards,d.rewards.length)+
   '<p class="helptext">自 2026 年 12 月 25 日更新起，親自參與公會戰投打或亂鬥即可累積。月底前領出賽獎，下個月再依出賽公會的最佳月排名領一次獎章。</p>'+
   '<div class="warPayout">'+['冠軍','第 2～3 名','第 4～10 名','第 11 名起'].map((s,i)=>'<span>'+s+'<b>＋'+[200,150,100,50][i]+'</b></span>').join('')+'</div></div>'
 }
 function taskRows(tasks,offset=0){
  return tasks.map((t,i)=>{
   const done=t.value>=t.target,amount=Math.min(t.value,t.target);
   const action=cloud?'<button class="'+(done&&!t.claimed?'gold':'')+'" data-do="claim" data-i="'+(i+offset)+'" '+(t.claimed||!done?'disabled':'')+'>'+(t.claimed?'已領取':done?'領取':'進行中')+'</button>':'';
   return '<div class="objective"><div><strong>'+clean(t.label)+'</strong><div class="tiny">'+(cloud?amount+' / '+t.target+'　':'')+'<b>＋'+t.amount+' 獎章</b></div>'+
     (cloud?'<div class="exp"><i style="width:'+100*amount/t.target+'%"></i></div>':'')+'</div>'+action+'</div>'
  }).join('')
 }
 function forge(info){
  return '<div class="forge">'+info.quality.map((tier,i)=>{
   const cost=BallSkills.upgradeCosts[tier],next=tier+1;
   return '<div class="weapon">'+tierBadge(tier)+'<b>'+BallSkills.equipment[Math.floor(i/2)].names[i%2]+'</b><small>'+BallSkills.itemEffect(i,tier)+(cost?' → '+BallSkills.itemEffect(i,next):'')+'</small>'+
    '<button data-do="upgrade" data-i="'+i+'" '+(!cloud||!cost||info.medals<cost?'disabled':'')+'>'+(cost?'升至'+BallSkills.rarities[next]+' · '+cost+' 獎章':'已達傳說')+'</button></div>'
  }).join('')+'</div><p class="helptext">每一件裝備獨立升階。練習與一般對戰享受加成，排位統一為普通。到球員養成的裝備頁穿戴。</p>'
 }
 function guildPanel(team){
  if(!team)return '<h2>組一支自己的球隊</h2><p class="tiny">每人可加入一隊，上限 30 人。用 8 碼邀請碼找隊友，一起累積本季勝場與安打。</p>'+
    '<div class="teamForm"><label>建立球隊<input id="guildName" placeholder="2～12 字隊名" maxlength="12" autocomplete="off"></label><button data-do="found" class="gold" '+(cloud?'':'disabled')+'>創隊</button></div>'+
    '<div class="teamForm"><label>加入球隊<input id="guildCode" placeholder="8 碼邀請碼" maxlength="8" autocomplete="off"></label><button data-do="guildJoin" '+(cloud?'':'disabled')+'>加入</button></div>';
  const total=k=>team.members.reduce((sum,m)=>sum+m[k],0);
  return '<div class="between"><h2>'+clean(team.title)+'</h2><span class="badge">'+team.members.length+' / 30 人</span></div>'+
    '<div class="between teamCode"><b>邀請碼　'+clean(team.code)+'</b><button data-do="guildCopy">複製</button></div>'+
    (group?'':'<div class="buttons"><button class="gold" data-do="guildPractice">進入球隊練習房</button><button data-do="league" data-i="4">公會聊天室</button></div><p class="helptext">隊員共用一間練習房，可由電腦補位，不計排位積分。</p>')+
    '<div class="tiny">本季入隊後貢獻　'+total('wins')+' 勝 · '+total('hits')+' 安打</div>'+
    team.members.map(m=>'<div class="teamMember"><span>'+(m.captain?'★ 隊長　':'')+clean(m.name)+(m.me?'（你）':'')+'</span><span>'+m.wins+' 勝 · '+m.hits+' 安打</span></div>').join('')+
    '<div class="buttons"><button data-do="guildLeave">離開球隊</button><button data-do="league" data-i="3">更新名單</button></div>'
 }
 function leagueView(){
  const d=leagueData;
  let body='';
  if(leaguePage===0)body=taskRows(d.missions)+'<p class="helptext">台灣時間每日 00:00 重置。排位需親自投球、揮棒或參與格鬥，獎章請於當日領取。</p>';
  if(leaguePage===1)body=(cloud?'<div class="tiny">本季積分 '+d.rating+' · '+BallSkills.division(d.rating)+'　實戰 '+d.games+' 場 · '+d.wins+' 勝</div>':'')+
    taskRows(d.rewards)+'<p class="helptext">每月一季，里程碑於月底前領取。參加過排位，下個月可依結算段位再領 40 到 160 枚獎章。賽季積分從 1,000 開始，總排行榜持續累積。</p>';
  if(leaguePage===1)body+=warRewards(d);
  if(leaguePage===5)body=guildShop(d);
  if(leaguePage===4)body=chatPanel(d.guild);
  if(leaguePage===2)body=forge(d);
  if(leaguePage===3)body=clubProgress(d.guild)+'<div class="buttons"><button data-do="league" data-i="5">開啟公會商店</button></div>'+guildPanel(d.guild)+warPanel(d.wars);
  el('leagueBody').innerHTML='<div class="seasonTop">'+emblem+'<div><small>'+d.month+'　棒球聯盟</small><h2>'+leagueTabs[leaguePage]+'</h2></div><div class="coin">'+(cloud?d.medals+' 獎章':'訪客預覽')+'</div></div>'+
   '<div class="sorters">'+leagueTabs.map((label,i)=>'<button data-do="league" data-i="'+i+'" aria-pressed="'+(leaguePage===i)+'">'+label+'</button>').join('')+'</div>'+body+
   '<div class="buttons">'+(!cloud?'<a class="leagueJoin" href="'+clean(leagueLogin())+'">登入第三人生參加聯盟</a>':group?'<button data-do="lobby">回到球房</button>':'<button data-do="lobby">組隊大廳</button><button class="gold" data-do="auto">自動配對排位</button>')+'</div>'
 }
 async function league(page=0,body){
  clearTimeout(chatTimer);chatSession=null;
  const rev=++leagueRev;
  if(!body){
   leaguePage=leagueTabs[page]?page:0;tab='league';root.scrollTop=0;
   frame('棒球聯盟','<div class="panel leaguePanel" id="leagueBody">正在讀取聯盟…</div>')
  }
  try{
   const data=await leagueAPI(body);
   if(tab!=='league'||rev!==leagueRev)return;
   leagueData=data;setQuality(data.quality);leagueView();
   if(leaguePage===4&&data.guild)watchChat(data.guild.code);
   if(body)notify(({buy:'已兌換並配戴',wear:'已配戴',hideStyle:'已卸下',claim:'獎章已入帳',upgrade:'裝備已升階',found:'球隊已成立',join:'已加入球隊',leave:'已離開球隊'})[body.op])
  }catch(err){
   if(tab!=='league'||rev!==leagueRev)return;
   if(!body)el('leagueBody').innerHTML='<button data-do="league" data-i="'+leaguePage+'">重新載入聯盟</button>';
   notify(err.message)
  }
 }
 async function leagueAction(action,i){
  if(!cloud)return;
  let body;
  if(action==='merch'){
   const t=leagueData.shop[i];
   if(!t.owned&&!confirm('使用 '+t.price+' 枚個人獎章兌換「'+t.name+'」並配戴？'))return;
   body={op:t.equipped?'hideStyle':t.owned?'wear':'buy',item:t.id}
  }
  if(action==='claim')body={op:action,id:(leaguePage?[...leagueData.rewards,...leagueData.warRewards]:leagueData.missions)[i].id};
  if(action==='upgrade')body={op:action,item:i,from:leagueData.quality[i]};
  if(action==='found')body={op:action,name:el('guildName').value.trim()};
  if(action==='guildJoin')body={op:'join',code:el('guildCode').value.trim()};
  if(action==='guildCopy'){
   try{await navigator.clipboard.writeText(leagueData.guild.code);notify('已複製球隊邀請碼')}catch{prompt('球隊邀請碼',leagueData.guild.code)}
  }
  if(action==='guildLeave'&&group?.guild){notify('請先離開球隊練習房');return}
  if(action==='guildLeave'&&confirm('確定離開球隊？隊長會交給最早加入的隊員，最後一人離開將解散球隊。'))body={op:'leave',code:leagueData.guild.code};
  if(body){locked=true;try{await league(leaguePage,body)}finally{locked=false}}
 }
 // 好友和固定三排共用待機頁。只更新有變動的區塊，保留正在輸入的暱稱與邀請碼。
 let squadState={},squadBusy=false,squadTimer,squadRev=0;
 const scButton=(op,label,i=0,gold=false,disabled=false)=>'<button data-do="sc-'+op+'" data-i="'+i+'" '+(gold?'class="gold" ':'')+(disabled?'disabled':'')+'>'+label+'</button>';
 function warPanel(rows){
  return '<div class="warPanel"><div class="between"><h2>公會戰</h2><span class="badge">本月前 20 名</span></div>'+
   '<p class="tiny">同公會三人出戰，對上其他公會。勝 3 分、和 1 分、敗 0 分，另計個人排位。</p>'+
   (group?'':'<div class="buttons"><button data-do="squad" class="gold">前往三人組隊</button><button data-do="league" data-i="1">公會戰賽季獎勵</button></div>')+
   (rows.length?rows.map((row,i)=>'<div class="teamMember"><b>'+(i+1)+'　'+clean(row.title)+'</b><span>'+row.games+' 場 · '+row.wins+' 勝　<strong>'+row.points+' 分</strong></span></div>').join(''):'<p class="helptext">本月還沒有公會出戰，等你們拿下首勝。</p>')+'</div>'
 }
 function lineupHTML(p){
  return '<div class="scSeats">'+[0,1,2].map((_,i)=>{
   const u=p?.players[i];
   return '<div class="scSeat '+(u?.ready?'ready':u?'occupied':'')+'"><span>'+(u?.leader?'★ 隊長':String(i+1).padStart(2,'0'))+'</span><b>'+clean(u?u.name+(u.me?'（你）':''):'等待球員')+'</b>'+(u?.badge?'<small class="insignia">'+clean(u.badge)+'</small>':'')+'<small>'+(u?u.ready?'已準備':u.online?'待準備':'離線':'空席')+'</small></div>'
  }).join('')+'</div>'
 }
 function paintSquad(d){
  const p=d.party,me=p?.players.find(x=>x.me),friends=d.friends||[];
  const btn=scButton;
  const draw=(id,h)=>{const dom=el(id);if(dom._last!==h){dom.innerHTML=h;dom._last=h}};
  el('scJoin').hidden=!!p;
  el('scNav').hidden=!!p;
  const full=p?.players.length===3;
  const main=p?
    '<div class="between"><h2>'+clean(p.war?d.club+' · 公會戰':'三人排位')+'</h2><span class="badge">'+p.players.length+' / 3</span></div>'+
    '<div class="between teamCode"><b>小隊碼　'+p.id+'</b>'+btn('copy','複製')+'</div>'+lineupHTML(p)+
    '<div role="status" class="scSignal">'+(p.queued?'正在尋找'+(p.war?'其他公會':'另一支三人隊')+'，配對成功自動開賽…':!full?'邀請'+(p.war?'同公會隊員':'好友')+'或分享小隊碼，還差 '+(3-p.players.length)+' 人。':p.players.every(x=>x.ready)?'全員準備完成，等待隊長開始配對。':'三人到齊！請各自按下準備。')+'</div>'+
    '<div class="buttons">'+(p.queued?btn('stop','取消配對',0,true):
      (full?btn('prepare',me.ready?'取消準備':'我準備好了',0,!me.ready):'')+
      (p.leader?btn('search','開始配對',0,true,!full||!p.players.every(x=>x.ready&&x.online)):'')+
      btn('exit',p.leader?'解散小隊':'離開小隊'))+'</div>'+
    '<p class="helptext">請留在本頁。斷線 18 秒會取消全隊準備，3 分鐘後釋出席位，隊長逾時將解散小隊。</p>':
    '<div class="between"><h2>三人排位</h2><span class="badge">3 vs 3</span></div>'+lineupHTML(null)+
    '<p>和兩位隊友一起排位，整隊迎戰另一支三人隊。三人準備後，由隊長開始配對。戰績以平台暱稱公開。</p>'+
    '<div class="buttons">'+btn('form','建立三人小隊',0,true,!cloud)+btn('war','建立公會戰小隊',0,false,!cloud||!d.club)+'</div>'+
    '<p class="helptext">公會戰限同公會三人出戰。'+(d.club?'目前公會　'+clean(d.club):'請先到球隊公會創隊或加入。')+'</p>';
  draw('scMain',main);
  const row=(name,buttons,state)=>'<div class="teamMember"><b>'+clean(name)+(state?'<small class="presence '+state+'">'+presenceText[state]+'</small>':'')+'</b><div>'+buttons+'</div></div>';
  const invite=(name,i,op)=>!p?.leader||full||p.players.some(x=>x.name===name)?'':d.sent.includes(name)?'<small>已邀請</small>':btn(op,'邀組隊',i,true);
  draw('scInvites',!p&&d.invites?.length?'<h3>組隊邀請</h3>'+d.invites.map((x,i)=>row(x.name+' · '+(x.war?'公會戰':'三排'),btn('take','加入',i,true)+btn('decline','婉拒',i))).join(''):'');
  draw('scPeers',p?.war&&p.leader&&!full?'<h3>公會隊員</h3>'+(d.peers.map((x,i)=>row(x,invite(x,i,'peer'))).join('')||'<p class="tiny">還沒有其他隊員。</p>'):'');
  draw('scFriends',friends.map((x,i)=>row(x.name,x.status==='received'?btn('accept','接受',i,true)+btn('remove','拒絕',i):
    x.status==='sent'?btn('remove','撤回申請',i):btn('dm','私訊'+((d.unread||[]).find(m=>m.name===x.name)?.count||''),i)+(!p?.war?invite(x.name,i,'invite'):'')+btn('remove','移除',i),x.presence)).join('')||
    '<p class="helptext">用第三人生平台暱稱加入好友後，可查看在線狀態並邀請組隊。邀請會在遊戲內通知，3 分鐘內有效。</p>');
 }
 async function squadUpdate(body={op:'squad'}){
  if(!cloud||tab!=='squad'||squadBusy)return;
  clearTimeout(squadTimer);squadBusy=true;
  const rev=squadRev;
  try{
   const d=await leagueAPI(body);
   if(rev!==squadRev||tab!=='squad')return;
   if(d.code){
    el('scLive').textContent='配對完成，進入球場…';
    await rpc('join',{code:d.code,card:payload()});return
   }
   if(squadState.party?.queued&&d.party&&!d.party.queued&&body.op==='squad')notify('已停止配對，請確認隊員在線後重新準備');
   if(squadState.party&&!d.party&&body.op!=='exit')notify('小隊已解散或逾時');
   if(!d.party&&d.invites?.some(item=>!squadState.invites?.some(old=>old.id===item.id&&old.sent===item.sent)))notify('收到新的組隊邀請');
   squadState=d;paintSquad(d);
   if(body.op==='request')el('scName').value='';
   if(body.op==='invite')notify('已送出組隊邀請，3 分鐘內有效');
   if(body.op==='enter')el('scCode').value='';
   el('scLive').textContent='已連線 · 自動更新'
  }catch(err){
   if(tab==='squad'&&rev===squadRev){el('scLive').textContent=err.message;if(body.op!=='squad')notify(err.message)}
  }finally{
   squadBusy=false;
   if(tab==='squad')squadTimer=setTimeout(()=>squadUpdate(),squadState.party?2400:5000)
  }
 }
 async function showSquad(){
  if(group){notify('請先離開房間');return}
  chatSession=null;clearTimeout(chatTimer);inviteBox.hidden=true;tab='squad';squadRev++;squadState={};root.scrollTop=0;
  history.replaceState(null,'','?squad=1');
  frame('好友與三人組隊','<div class="scGrid"><section class="panel"><div id="scMain"></div>'+
   '<div class="teamForm" id="scJoin"><label>加入小隊<input id="scCode" maxlength="8" placeholder="8 碼小隊碼" autocomplete="off"></label>'+scButton('enter','加入',0,false,!cloud)+'</div>'+
   '<div id="scNav" class="buttons"><button data-do="league" data-i="3">公會戰排行</button>'+(cloud?'':'<a class="leagueJoin" href="'+clean(loginLink())+'">登入第三人生</a>')+'</div></section>'+
   '<section class="panel"><div class="between"><h2>我的好友</h2><span class="tiny" id="scLive" role="status">'+(cloud?'連線中…':'訪客預覽')+'</span></div>'+
   '<div id="mobilePush"></div><div id="scInvites"></div><div id="dmPane" hidden></div><div id="scPeers"></div><div class="teamForm"><label>新增好友<input id="scName" maxlength="12" autocomplete="off" placeholder="完整平台暱稱"></label>'+scButton('request','送出申請',0,true,!cloud)+'</div><div id="scFriends"></div></section></div>');
  paintSquad(squadState);void pushInit();await squadUpdate()
 }
 async function squadAction(op,i){
  if(['onPush','offPush','testPush'].includes(op))return pushAction(op);
  if(op==='dm')return showMail(i);
  if(op==='closeDM'){clearTimeout(chatTimer);chatSession=null;el('dmPane').hidden=true;el('dmPane').innerHTML='';return}
  const d=squadState,p=d.party;
  if(op==='copy'){
   try{await navigator.clipboard.writeText(p.id);notify('已複製小隊碼')}catch{prompt('小隊碼',p.id)}
   return
  }
  if(squadBusy){notify('正在更新，請再按一次');return}
  const body={op,id:p?.id};
  if(op==='request')body.name=el('scName').value.trim();
  if(['accept','remove','invite'].includes(op)){
   const f=d.friends[i];body.name=f.name;
   if(op==='remove'&&f.status==='friend'&&!confirm('確定移除好友 '+f.name+'？'))return
  }
  if(op==='peer'){body.op='invite';body.name=d.peers[i]}
  if(op==='enter')body.id=el('scCode').value.trim();
  if(op==='take'||op==='decline'){body.id=d.invites[i].id;if(op==='take')body.op='enter'}
  if(op==='war'){body.op='form';body.war=true}
  if(op==='prepare')body.ready=!p.players.find(x=>x.me).ready;
  if(['form','enter','prepare'].includes(body.op))body.card=payload();
  if(op==='exit'&&p.leader&&!confirm('確定解散三人小隊？'))return;
  await squadUpdate(body)
 }
 function queuePage(){
  inviteBox.hidden=true;tab='queue';root.hidden=false;Academy.close();
  history.replaceState(null,'','?queue=1');
  root.innerHTML='<div class="wrap"><div class="panel restore searching">'+emblem+'<h2>3 對 3 排位配對</h2><div id="queueStatus" role="status">正在尋找球員…</div><p class="tiny">六位真人到齊就會自動開賽。請保持此頁開啟，戰績以平台暱稱公開。</p><button data-do="cancelQueue">取消配對</button></div></div>'
 }
 async function queueTick(op){
  if(queueBusy||tab!=='queue')return;
  queueBusy=true;clearTimeout(queueTimer);
  try{
   const result=await leagueAPI({op,card:op==='queue'?payload():undefined});
   if(result.code){
    el('queueStatus').textContent='已配對，進入球場…';
    await rpc('join',{code:result.code,card:payload()});return
   }
   if(result.cancelled||result.expired){
    resetLink();open('lobby');notify(result.cancelled?'已取消配對':'配對已過期，請重新加入');return
   }
   el('queueStatus').innerHTML='<div class="lineup">'+Array.from({length:6},(_,i)=>'<i class="'+(i<result.waiting?'here':'')+'"></i>').join('')+'</div>'+result.waiting+' / 6 人已排隊'
  }catch(err){
   if((op==='queue'&&!cancelling)||op==='cancel'){resetLink();open('lobby');notify(op==='cancel'?'連線異常，未配對的席位將在 18 秒後釋出':err.message);return}
   el('queueStatus').textContent=err.message+'，正在重試…'
  }finally{
   queueBusy=false;
   if(tab==='queue')queueTimer=setTimeout(()=>queueTick(cancelling?'cancel':'check'),cancelling&&op!=='cancel'?0:2500)
  }
 }
 function home(){
  Academy.close();root.hidden=false;tab='home';root.scrollTop=0;clearTimeout(chatTimer);chatSession=null;
  const nav=[['training','球員養成','M4 18h16M7 18V8l5-4 5 4v10M10 13h4m-2-2v4'],['squad','好友私訊','M3 4h18v13H9l-6 4zM7 9h10M7 12h7'],['league','公會商店','M4 8h16v13H4zM9 10V6a3 3 0 016 0v4',5],['lobby','組隊排位','M4 20v-7h4v7M10 20V4h4v16M16 20V9h4v11'],['board','排行榜','M7 4h10v6a5 5 0 01-10 0zM7 6H3q0 6 4 6M17 6h4q0 6-4 6M12 15v5m-5 0h10'],['field','打擊練習','M4 20L19 4Q23 3 21 7L5 21zM3 18l4 4M6 9a3 3 0 100-6 3 3 0 000 6']];
  root.innerHTML='<section class="opening"><div class="opBar"><div class="opMark"><i>TL</i> <span>THIRD LIFE</span> <b>BASEBALL</b><a href="?model=1">球員展示 ↗</a></div>'+
   '<div class="opPlayer"><button data-do="training">＃'+user.number+'　'+clean(user.name)+'　<b>LV '+level()+'</b></button>'+(cloud?'':'<a href="'+clean(loginLink())+'">登入</a>')+'</div></div>'+
   '<div class="opMain"><div class="opTag">TAIPEI　 /　 3 V 3</div><h1>三人<span>上場</span></h1>'+
   '<p>三局決勝　·　攻守輪替　·　觸身球大亂鬥</p><div class="opActs">'+
   '<button data-do="singleGame">單人開打 <small>VS CPU</small><i>▶</i></button><button data-do="inningRoom">好友開房 <small>3 VS 3</small></button></div>'+
   '<button data-do="lobby" class="opJoin">輸入房號　↗</button><button class="padLink drillLink" data-do="fieldPractice">守備跑壘練習</button><button class="padLink" data-do="padGuide"><span id="padStatus">手把操作</span></button></div>'+
   '<div class="opDock">'+nav.map(([act,label,path,i])=>'<button data-do="'+act+'" data-i="'+(i||0)+'"><svg viewBox="0 0 24 24"><path d="'+path+'"/></svg>'+label+(act==='squad'?'<span id="mailDot">'+(mailCount?' · '+mailCount:'')+'</span>':'')+'</button>').join('')+'</div></section>'
 }
 async function quit(){
  if(locked||!group?.solo||!confirm('離開這場單人賽？未完成的比賽不計經驗。'))return;
  locked=true;
  try{await rpc('leave')}catch{notify('連線中斷，已返回首頁')}
  resetLink();init();home()
 }
 function entry(){
  root.hidden=true;tab='';if(cloud)void pulse();
  const q=new URLSearchParams(location.search);
  if(q.has('drill'))act('fieldPractice');
  else if(q.has('room')||q.has('lobby')){
   open('lobby');if(q.has('room'))act('join')
  }else if(q.has('queue')&&cloud){queuePage();queueTick('check')}
  else if(q.has('squad'))showSquad();
  else if(q.has('league'))league(leagueSlugs.indexOf(q.get('league')));
  else if(q.has('board'))board(0);
  else if(q.has('player'))open('training',q.get('player')==='pitch'?1:q.get('player')==='bat'?2:q.get('player')==='tree'?3:q.get('player')==='kit'?4:0)
  else if(!q.has('practice'))home()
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
  setQuality(cloud.quality);
  syncText='已同步';
  if(cloud.alternative){
   syncText='存檔有衝突';syncAction='resolve';
   promptProfile(choice(cloud.alternative,cloud.profile));return
  }
  if(!cloud.profile){
   promptProfile('<p>歡迎，'+clean(cloud.nickname)+'！可以帶入這台裝置的球員，或從新秀開始。訪客存檔會保留。</p>'+
    '<h3>'+clean(user.name)+'　Lv.'+level()+'　'+user.games+' 場</h3><div class="buttons"><button class="gold" data-do="import">帶入本機球員</button><button data-do="fresh">建立新球員</button></div><button class="guestStart" data-do="guest">先用訪客試玩　↗</button>');return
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
  if(cloud){
   setQuality(cloud.quality);
   if(upload)BallAccount.save({...user,gear:{...user.gear,quality:undefined}})
  }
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
    '<button data-do="league" data-i="0" class="'+(tab==='league'?'chosen':'')+'">聯盟</button>'+
    '<button data-do="board" class="'+(tab==='board'?'chosen':'')+'">排行榜</button>'+
    '<button data-do="'+(group?'leave':'home')+'">'+(group?'離開房間':'回首頁')+'</button></div></div><div id="cloudBar">'+accountLine()+'</div>'+html+'</div>';
 }
 function open(which,section=0){
  if(active)return;
  if(group?.match&&which==='training'){notify('請先回到待機房間或離開房間');return}
  root.scrollTop=0;
  if(which==='training'){
   tab=which;draft={...user,gear:Academy.read(user.gear),skills:[...user.skills]};
   if(cloud)draft.gear.quality=cloud.quality;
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
    '<div class="between"><h2>三局對戰</h2><span class="badge">六人亂鬥</span></div>'+
    '<p>輪流打擊，每局輪換投手，三出局換邊。安打後決定是否搶壘，守方選擇傳球目標。空位由電腦補上。</p>'+
    '<div class="buttons"><button class="gold" data-do="inningRoom">好友開房</button><button data-do="singleGame">單人三局賽</button><button data-do="versus">12 球快賽</button><button data-do="create">電腦投球 · 五球賽</button></div><div class="divider"></div>'+
    '<div class="rankInvite"><div class="between"><h3>3 對 3 排位賽</h3><button data-do="ranked">'+(cloud?'建立排位房':'登入參賽')+'</button></div>'+
    (cloud?'<div id="personalRank">'+rankLine(cloud.record)+'</div>':'')+
    '<div class="buttons"><button class="gold" data-do="auto">自動配對</button><button data-do="squad">好友三排・公會戰<span id="mailDot"></span></button><button data-do="league" data-i="0">每日任務</button><button data-do="league" data-i="3">球隊公會</button></div>'+
    '<div class="tiny">滿六人自動配對開賽。六個不同帳號，統一三項能力及技能為 Lv.3，保留裝備和路線。戰績以平台暱稱公開。勝 +20、敗 −20。</div></div>'+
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
 function sums(){return group.match?.duel?.diamond?.runs??[0,1].map(i=>group.players.filter(p=>Math.floor(p.seat/3)===i).reduce((sum,p)=>sum+total(p),0))}
 function invite(){return location.origin+location.pathname+'?room='+group.code}
 function roomView(side){
  const result=!!group.match;
  return '<div class="squad '+(side?'red':'')+'"><div class="between squadTitle"><h3>'+clean(group.clubs?.[side]||inkTeam[side])+'</h3><strong>'+
   (result?sums()[side]+' 分':group.players.filter(p=>Math.floor(p.seat/3)===side).length+' / 3')+'</strong></div>'+
   Array.from({length:3},(_,i)=>{
    const u=group.players.find(p=>p.seat===i+side*3);
    if(!u)return '<div class="seat empty"><span class="uniform">＋</span>等待隊友<span class="tiny">'+(group.ranked?'排位限真人':'開賽由電腦補位')+'</span></div>';
    const tag=result?group.innings?(u.scores.filter(s=>s>0).length-(u.walks||0))+' 安打':total(u)+' 分':!u.online?'離線':u.ready?'已準備':'準備中';
    return '<div class="seat '+(u.me?'self':'')+'"><span class="uniform">'+u.number+'</span><div class="seatInfo"><span class="nick">'+clean(u.name)+(u.me?'（你）':'')+'</span><span class="tiny">'+(u.departed?'已離房':u.bot?'電腦':(u.host?'房主 · ':'')+'LV.'+u.level+' · '+u.skills.join(' / '))+'</span></div><span class="'+(result?'points':u.ready&&u.online?'status ok':'status')+'">'+tag+'</span></div>'
   }).join('')+'</div>'
 }
 function renderRoom(force=false){
  if(tab!=='lobby'||!group||active)return;
  const u=mine();if(!u)return;
  const stamp=group.rev+':'+group.finished+':'+group.players.map(v=>+v.online).join('');
  if(!force&&stamp===lastStamp)return;lastStamp=stamp;
  const ready=(!group.ranked||group.players.length===6)&&group.players.every(v=>v.ready&&v.online),tot=sums();
  let heading=group.innings?'好友三局賽':group.guild?'球隊練習房':group.ranked?'3 對 3 排位賽':group.versus?'3 對 3 真人投打':'組隊大廳',actions='',desc='';
  if(group.finished){
   heading=tot[0]===tot[1]?'平手！':inkTeam[Number(tot[0]<tot[1])]+'獲勝！';
   actions=group.squad?'<button data-do="returnSquad" class="gold">回小隊再配對</button>':u.host?'<button class="gold" data-do="again">原班再戰</button>':'<span>等待房主重開</span>';
   desc=(group.war?'公會戰　'+(tot[0]===tot[1]?'平手 +1':(tot[0]>tot[1])===(u.seat<3)?'勝利 +3':'落敗 +0')+' 分　':'')+reward+'　你的成績 '+total(u)+' 分'+(group.ranked?'　排位積分 '+(u.delta>0?'+':'')+u.delta:'');
   if(group.innings){
    const g=group.match.duel.diamond;
    desc='<table class="boxscore"><thead><tr><th>球隊</th><th>一</th><th>二</th><th>三</th><th>得分</th><th>安打</th></tr></thead><tbody>'+
      [0,1].map(s=>'<tr><td>'+inkTeam[s]+'</td>'+[0,1,2].map(n=>'<td>'+(g.lines[n*2+s]??'–')+'</td>').join('')+'<td>'+tot[s]+'</td><td>'+g.hits[s]+'</td></tr>').join('')+'</tbody></table>'+reward;
   }
  }else{
   actions='<button data-do="switch">換隊</button><button data-do="ready" class="'+(u.ready?'':'gold')+'">'+(u.ready?'取消準備':'我準備好了')+'</button>'+
     (u.host?'<button data-do="start" class="gold" '+(ready?'':'disabled')+'>開始比賽</button>':'');
   desc=group.ranked&&group.players.length<6?'排位需六位會員，還差 '+(6-group.players.length)+' 人。':ready?(u.host?'全員準備完成，可以開賽。':'等待房主開賽。'):'全員準備後由房主開賽。數字依序為擊球、力量、時機。'
  }
  frame(heading,'<div class="panel"><div class="between"><div><div class="tiny">'+(group.finished?heading:group.innings?'3 對 3 · 三局制':group.ranked?'排位賽 · 能力與技能 Lv.3':group.versus?'真人投打 · 觸身球亂鬥':'五球打擊賽')+'</div><div class="roomCode">'+group.code+'</div></div>'+
  (!group.match?group.guild?'<span class="badge">隊員限定</span>':'<button data-do="copy">複製邀請連結</button>':'<h2>'+tot[0]+' 比 '+tot[1]+'</h2>')+'</div>'+
  '<div class="sides">'+roomView(0)+roomView(1)+'</div><div class="tiny">'+desc+'</div>'+
  (group.finished&&group.ranked&&cloud?'<div id="personalRank">'+rankLine(cloud.record)+'</div>':'')+
  '<div class="buttons">'+actions+(group.finished&&group.ranked?'<button data-do="league" data-i="0">查看任務獎勵</button>':'')+'</div><div class="liveText" id="signal">'+(latestError||roomHint())+'</div>'+
   (group.versus&&!group.finished?'<p class="helptext">投球時從投手背後看本壘，選球種後左鍵點落點直接投出。觸控可拖曳再按投球。★ 是你的必殺球，紫色三招共用一次。按 F 預備打者技能，觸身球每隊一次。打擊時移動準星，按空白鍵或揮棒。亂鬥時點選對手或按 1～3，再用 J 快拳、K 重拳、L 防禦、I 閃避。快拳可打斷重拳，重拳能破防。</p>':'')+'</div>')
 }
 function roomHint(){
  return group?.innings?'三出局換邊 · 四壞保送 · 觸身球保送後亂鬥 · 三局平手和局':group?.versus?'輪流投打共 12 球 · 投手逾時自動投球 · 觸身球加 100 分，群架勝負另計':'每人 5 球 · 自動發球 · 依隊伍總分決勝'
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
  group=r;inviteBox.hidden=true;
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
  const auth=cloud&&(group?.ranked||group?.guild||more.card)?await BallAccount.headers():{};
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
  if(seq===epoch&&group){clearTimeout(pollTimer);pollTimer=setTimeout(poll,group.versus&&active?(latestError?900:(group.match.duel.fight||group.match.duel.field?.live)?100:235):document.hidden?6500:active?1150:2200)}
 }
 async function act(action,i){
  if(locked||active)return;
  if(action==='fieldPractice'){
   root.hidden=true;tab='';el('hud').hidden=true;
   FieldControl.practice(()=>{history.replaceState(null,'',location.pathname);el('hud').hidden=false;home()});return
  }
  if(action==='padGuide'){BallPad.help();return}
  if(action==='home'&&!group){history.replaceState(null,'',location.pathname);home();return}
  if(['singleGame','inningRoom'].includes(action)&&!group){
   locked=true;
   try{
    tab='lobby';notify('球場準備中…');
    await rpc('create',{innings:true,solo:action==='singleGame',versus:true,card:payload()});notice.hidden=true;
   }catch(e){home();notify(e.message)}finally{locked=false}
   return
  }
  if(action==='say')return refreshChat(chatSession,true);
  if(tab==='squad'&&action.startsWith('sc-'))return squadAction(action.slice(3),i);
  if(tab==='squad'&&(squadState.party||squadBusy)){
   notify('請先取消配對並離開小隊，或等待更新完成');return
  }
  if(tab==='squad')history.replaceState(null,'',location.pathname);
  if(action==='squad')return showSquad();
  if(action==='returnSquad'||(action==='leave'&&group?.squad&&group.finished)){
   locked=true;
   try{await rpc('leave');resetLink();await showSquad()}catch(err){notify(err.message)}finally{locked=false}
   return
  }
  if(action==='guildPractice'&&cloud&&!group){
   locked=true;
   try{
    const {code}=await leagueAPI({op:'practice',card:payload()});
    tab='lobby';await rpc('join',{code,card:payload()})
   }catch(err){tab='league';notify(err.message)}finally{locked=false}
   return
  }
  if(action==='auto'){
   if(!cloud){location.href=leagueLogin();return}
   if(group){notify('請先離開房間');return}
   cancelling=false;queuePage();await queueTick('queue');return
  }
  if(action==='cancelQueue'){cancelling=true;await queueTick('cancel');return}
  if(action==='league'){await league(i);return}
  if(tab==='league'&&['merch','claim','upgrade','found','guildJoin','guildCopy','guildLeave'].includes(action)){await leagueAction(action,i);return}
  if(action==='reload'){location.reload();return}
  if(action==='guest'){
   if(cloud?.profile||cloud?.alternative)return;
   cloud=null;delete user.gear.quality;entry();return
  }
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
  if(action==='ranked'&&!cloud){location.href=leagueLogin();return}
  if(tab==='training'&&action==='testSkill'){
   if(!Academy.validTitle(draft.gear.title)){notify('請先修正必殺球名或留空');return}
   inviteBox.hidden=true;trial=true;root.hidden=true;retry();return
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
    if(group)open('lobby');else{history.replaceState(null,'',location.pathname);home()}
    notify(cloud?'已套用球員配置':persistent?'已儲存球員':'僅在這個分頁暫存');return
   }
   if(action==='leave'){
    try{await rpc('leave')}catch(err){if(!confirm('目前無法通知房間。要直接離開，等席位自動釋出嗎？'))return}
    const back=group?.innings;resetLink();if(back)home();else open('lobby');return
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
  el('clubEntry').onclick=home;el('playerEntry').onclick=()=>open('training');
  if(typeof navigator!=='undefined')navigator.serviceWorker?.addEventListener('message',e=>{
   if(e.data?.event!=='baseball-notice')return;
   if(!active&&!group&&!locked&&!trial&&['','home','lobby','board'].includes(tab))void showSquad();
   else notify('請至好友頁查看新通知')
  });
  if(typeof BallAccount==='undefined')entry();
  else{
   document.addEventListener('visibilitychange',()=>{if(!document.hidden&&cloud)void pulse()});
   window.addEventListener('online',()=>{if(cloud)void BallAccount.flush()});
   void restore()
  }
 }
 function live(){return active&&group?.versus}
 function field(){return Versus.frame(group,matchNow(),skew,latestError)}
 function command(op,body){
  if(!live())return Promise.resolve();
  return rpc(op,{...body,match:group.match.id,turn:group.match.duel.turn}).then(()=>true).catch(err=>{notify(err.message||'操作未送達');return false})
 }
 return {quit,setup,stats,gear,person,trial:()=>trial,retry,leaveTrial,armed,toggle,skillUI,consume,used,shirtNo,career,swing,tick,scoreboard,open,live,field,command,visible:()=>!root.hidden,playing:()=>active}
})();
