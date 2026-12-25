// 標準手把的按鍵採位置編號，實際印字依廠牌而定。
// 只在按下的那一幀觸發動作。重新連線、切回分頁時先取樣，避免長按跨局誤出手。
const BallPad=(()=>{
 const names=['A','B','X','Y','LB','RB','LT','RT','LS−','Start','L3','R3','↑','↓','←','→'];
 const el=id=>document.getElementById(id);
 const guide=el('padGuide'),hint=el('padHint');
 let device='',last=0,analog=false,selected=null,active=false,blocked=false,unsupported=false;
 let lastHint='',lastStatus='',lastMode='',muted=false;
 const status=()=>blocked?'這個瀏覽器未開放手把功能':device?'手把已連線':unsupported?'請使用標準手把模式':'連上手把後，按任一鍵偵測';
 const btn=(mask,i)=>(mask&(1<<i))!==0;
 function axes(x,y,fine=false){
  const len=Math.hypot(x,y);
  if(!Number.isFinite(len)||len<=.16)return null;
  // 將圓形搖桿行程映射到方形好球帶，斜推也能到四個角落。
  const r=Math.min(1,(len-.16)/.81)*(fine?.46:1)/Math.max(Math.abs(x),Math.abs(y));
  return {x:Math.max(-1,Math.min(1,x*r)),y:Math.max(-1,Math.min(1,y*r))}
 }
 function read(pads){
  const pad=Array.from(pads).find(p=>p&&p.connected!==false&&p.mapping==='standard'&&p.axes.length>=2&&p.buttons.length>=16);
  unsupported=!pad&&Array.from(pads).some(Boolean);
  const id=pad?pad.index+' '+pad.id:'';
  let held=0;
  if(pad)for(let i=0;i<16;i++)if(pad.buttons[i]?.pressed||pad.buttons[i]?.value>.55)held|=1<<i;
  const changed=id!==device;
  const pressed=changed?0:held&~last;
  if(changed){
   if(device){clearSelection();active=false;analog=false}
   device=id;lastMode='';
  }
  last=held;
  return {pressed,held,stick:pad?axes(pad.axes[0],pad.axes[1],btn(held,6)):null}
 }
 function show(text){
  if(lastHint===text)return;
  lastHint=text;hint.hidden=!text;hint.textContent=text
 }
 function clearSelection(){
  selected?.classList.remove('padFocus');selected=null
 }
 function focus(node){
  clearSelection();if(!node)return;
  selected=node;node.classList.add('padFocus');
  node.scrollIntoView({block:'nearest',inline:'nearest'})
 }
 function help(){
  if(!guide.open)guide.showModal();
  el('padConnection').textContent=status()
 }
 el('padDone').onclick=()=>guide.close();
 function menu(mask){
  if(!mask)return;
  const root=el(screen?'modal':'club');
  const list=Array.from(root.querySelectorAll('button:not(:disabled),a[href]')).filter(n=>n.getClientRects().length>0);
  const find=sel=>list.find(n=>n.matches(sel));
  if(btn(mask,1)){
   find('#close,[data-do="home"]')?.click();return
  }
  if(btn(mask,9)&&find('.padLink')){help();return}
  if(!list.includes(selected)){
   focus(find('[data-do="singleGame"],[data-do="guest"],#go,#again,[data-do="ready"],[data-do="start"]')||list[0]);
   if(!selected||btn(mask,0))return
  }
  if(btn(mask,0)){
   const node=selected;clearSelection();node.click();return
  }
  const dx=Number(btn(mask,15))-Number(btn(mask,14)),dy=Number(btn(mask,13))-Number(btn(mask,12));
  if(!dx&&!dy)return;
  const center=n=>{const r=n.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]};
  const [x,y]=center(selected);
  let closest,dist=Infinity;
  for(const node of list){
   const [a,b]=center(node),along=(a-x)*dx+(b-y)*dy;
   if(along<4)continue;
   const score=along+2.5*Math.abs((a-x)*dy-(b-y)*dx);
   if(score<dist){closest=node;dist=score}
  }
  if(closest)focus(closest)
 }
 function mode(){
  if(Club.visible()||screen)return 'menu';
  if(Club.live())return Versus.padMode();
  if(s.fight)return 'localFight';
  return batting()?'bat':p?'wait':'pitch'
 }
 const tips={
  pitch:'左桿瞄準　LB / RB 球種　X 觸身　A 投球',
  bat:'左桿瞄準　X 巧打 / 強打　Y 技能　A 揮棒',
  fight:'LB / RB 選人　A 快拳　X 重拳　B 防禦　Y 閃避',
  localFight:'A 快拳　X 重拳　B 防禦',
  run:'A 搶壘　B 留壘',defend:'B → 一壘　Y ↑ 二壘　X ← 三壘　A ↓ 本壘',cheer:'A 替隊友應援'
 };
 function play(which,mask,stick){
  const live=Club.live();
  if(which==='pitch'||which==='bat'){
   if(stick||analog){
    const {x,y}=stick||{x:0,y:0};
    aim={x:which==='pitch'?-x:x,y};analog=!!stick;
    if(stick)cv.style.cursor=''
   }
  }else analog=false;
  if(!mask)return;
  const step=btn(mask,4)||btn(mask,14)?-1:btn(mask,5)||btn(mask,15)?1:0;
  if(which==='fight'||which==='localFight'){
   if(step&&live)Versus.cycle(step);
   const i=[0,2,1,3].findIndex(n=>btn(mask,n));
   if(i>=0){
    if(live)Versus.choose('m'+i);
    else if(i<3)chooseMove(solo?Number(me!==s.fight.bat):0,i)
   }
   return
  }
  if(which==='defend'){
   const n=[[1,15],[3,12],[2,14],[0,13]].findIndex(pair=>pair.some(i=>btn(mask,i)));
   if(n>=0)Versus.choose('base'+(n+1));
   return
  }
  if(which==='run'){
   if(btn(mask,0)||btn(mask,1))Versus.choose(btn(mask,1)?'hold':'run');
   return
  }
  if(which==='wait')return;
  if(which==='pitch'){
   if(step){if(live)Versus.cycle(step);else kind=(kind+3+step)%3}
   if(btn(mask,2)){if(live)Versus.choose('hbp');else el('brush').click()}
  }else if(which==='bat'){
   if(btn(mask,2))strong=!strong;
   if(btn(mask,3))Club.toggle()
  }
  if(btn(mask,0)||btn(mask,7)){
   if(live)Versus.action();else action()
  }
 }
 function reset(){
  device='';analog=active=false;last=0;lastMode='';clearSelection();show('')
 }
 function manual(){analog=active=false;clearSelection();show('')}
 window.addEventListener('blur',()=>{muted=true;reset()});
 window.addEventListener('focus',()=>{muted=false;reset()});
 document.addEventListener('visibilitychange',reset);
 document.addEventListener('pointerdown',manual,true);
 document.addEventListener('pointermove',()=>{if(analog||active)manual()},{passive:true});
 document.addEventListener('keydown',manual,true);
 function poll(){
  if(muted||document.hidden)return;
  let pads=[];
  if(typeof navigator!=='undefined'&&navigator.getGamepads){
   try{pads=navigator.getGamepads();blocked=false}catch{blocked=true}
  }else blocked=true;
  const {pressed,held,stick}=read(pads);
  const label=el('padStatus'),str=device?'手把已連線':'手把操作';
  if(label&&label.textContent!==str)label.textContent=str;
  if(guide.open){
   const state=status();
   if(state!==lastStatus){el('padConnection').textContent=state;lastStatus=state}
   const dot=el('padStick').firstElementChild;
   dot.style.transform='translate('+(stick?.x||0)*21+'px,'+(stick?.y||0)*21+'px)';
   const keys=names.filter((_,i)=>btn(held,i)).join(' + ')||'按鍵測試';
   if(el('padKeys').textContent!==keys)el('padKeys').textContent=keys;
   if(btn(pressed,1)||btn(pressed,9))guide.close();
   return
  }
  if(!device){show('');return}
  if(pressed||stick)active=true;
  if(typeof FieldControl!=='undefined'&&FieldControl.active()){show('');FieldControl.pad(pressed,stick);return}
  const which=mode();
  if(which!==lastMode){clearSelection();lastMode=which}
  if(which==='menu'){
   show('');
   if(!document.activeElement?.matches('input,textarea,[contenteditable=true]'))menu(pressed);
   return
  }
  show(active?tips[which]||'':'');
  play(which,pressed,stick)
 }
 return {poll,help}
})();
