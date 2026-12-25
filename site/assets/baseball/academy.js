// 每位球員獨立的九種球路與三項打擊專長。
const Academy=(()=>{
 const {batNames,rank,thresholds,pitchStats,batBoost}=BallSkills;
 const el=id=>document.getElementById(id);
 const validTitle=t=>t===''||(/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9_]{2,8}$/u.test(t)&&t.length<=8&&!/席溫|管理員|系統|官方|admin|gm|第三人生/i.test(t));
 function read(g={}){
  const val=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b?x:a;
  const xp=(list,n)=>Array.from({length:n},(_,i)=>val(list?.[i],0,24));
  const px=xp(g?.px,9),bx=xp(g?.bx,3);
  const paths=[0,1].map(i=>val(g?.paths?.[i],0,2));
  const stars=[...px,...bx].map((x,i)=>x===24?val(g?.stars?.[i],0,3):0);
  const kit=[0,1,2].map(i=>val(g?.kit?.[i],0,2));
  return {kit,focus:Number.isInteger(g?.focus)?val(g.focus,0,8):6,signature:val(g?.signature,6,8),
    px,bx,paths,stars,bat:val(g?.bat,0,2),title:typeof g?.title==='string'&&validTitle(g.title)?g.title:''}
 }
 const detail=g=>{
  const a=batBoost(g);
  const pct=x=>Math.round(x*1000)/10;
  return [a.radius&&'半徑 +'+pct(a.radius)+'%',a.window&&'時機 ±'+a.window+' ms',a.power&&'全壘打門檻 −'+pct(a.power)+' 個百分點'].filter(Boolean).join(' · ')
 };
 const levelText=(x,j)=>'Lv.'+rank(x)+' · '+(x>=24?(g.stars[j]===3?'★ 已突破':'突破 '+g.stars[j]+'/3'):x+' / '+thresholds[rank(x)]);
 const meter=x=>'<div class="pxMeter"><i style="width:'+100*(x>=24?1:(x-thresholds[rank(x)-1])/(thresholds[rank(x)]-thresholds[rank(x)-1]))+'%"></i></div>';
 let g,page,savePoint,run=null,feedback='';
 function close(){run=null;g=null;savePoint=null}
 function open(gear,section,onWin){
  g=gear;savePoint=onWin;page=section;feedback='';run=null;
  el('signatureName').value=g.title;
  el('signatureName').oninput=e=>{g.title=e.target.value.trim().normalize('NFC');readout(g)};
  render()
 }
 function curve(i){
  const path=['M3 22L37 6','M3 20 Q11 3 36 16','M3 19 Q20 -7 36 20','M3 11 Q29 -5 36 23','M3 9 Q33 1 36 23','M36 10 Q9 -2 4 23','M3 23 L36 3','M3 10 C32 3 32 3 36 24','M3 18 C14 -9 17 34 36 8'][i];
  return '<svg aria-hidden="true" viewBox="0 0 40 28"><path d="'+path+'" fill="none" stroke-width="3"/><circle cx="'+(i===5?4:36)+'" cy="'+[6,16,20,23,23,23,3,24,8][i]+'" r="3.5" fill="currentColor" stroke="none"/></svg>'
 }
 function badges(g){
   const name=validTitle(g.title)&&g.title||types[g.signature].name;
   return '<span>★ '+name+' Lv.'+rank(g.px[g.signature])+['',' · 球速',' · 變化'][g.paths[0]]+'</span><span>◆ '+batNames[g.bat]+' Lv.'+rank(g.bx[g.bat])+['',' · 巧打',' · 重擊'][g.paths[1]]+'</span>'+
    (g.kit.some(Boolean)?'<span class="gearList">'+g.kit.map((v,i)=>v&&BallSkills.equipment[i].names[v-1]).filter(Boolean).join(' · ')+'</span>':'')
 }
 function readout(g){
  const elem=el('loadoutReadout');if(elem)elem.innerHTML=badges(g)
 }
 function track(bat){
  const i=bat?g.bat:g.signature,j=bat?9+i:i,x=bat?g.bx[i]:g.px[i],lv=rank(x),n=BallSkills.tier(lv);
  const pick=g.paths[bat],info=pitchStats(g.signature,g);
  const label=bat?batNames[i]:validTitle(g.title)?info.label:types[i].name;
  const choices=bat?
   [['巧打','半徑 +'+2.5*n+'%','看穿','時機 ±12 ms'],['重擊','全壘打門檻 −'+1.5*n+' 個百分點','爆發','半徑 +4%']]:
   [['球速','球速 +'+n+' km/h','重球','打者時機縮短 8 ms'],['變化','變化量 +'+n*5+'%','晚變','延後顯示落點']];
  const note=bat?detail(g):info.speed+' km/h · 變化量 +'+Math.round((info.bend-1)*100)+'%'+(g.focus!==i?' · 目前主練'+types[g.focus].name:'');
  return '<div class="track '+(bat?'batterTree':'')+'"><div class="between"><strong>'+(bat?'打者技':'必殺球')+'　'+label+'</strong><small>'+levelText(x,j)+'</small></div>'+
   '<div class="branch">'+choices.map(([name,bonus,rare,ability],k)=>
    '<button data-do="path" data-i="'+(bat*2+k)+'" aria-pressed="'+(pick===k+1)+'"><b>'+(pick===k+1?'✓ ':'')+name+'</b> '+bonus+
    '<small class="'+(lv===5?'rare':'')+'">'+(lv===5?'✦':'Lv.5')+' '+rare+' · '+ability+'</small></button>').join('')+'</div>'+
   '<div class="nodes">'+['Lv.1 起步','Lv.3 強化','Lv.5 稀有','★ 突破'].map((name,k)=>'<span class="'+([lv>=1,lv>=3,lv===5,g.stars[j]===3][k]?'done':'')+'">'+name+'</span>').join('')+'</div>'+
   '<div class="tiny">'+note+'</div></div>'
 }
 function outfit(){
  const icons=[
   'M6 36l6 6M9 39l13-13M19 25L34 5q4-4 8 0t0 8L23 29ZM6 29q-7-8 3-12t8 8q-2 5-11 4Z',
   'M14 39Q7 34 4 21q0-6 5-3l5 6-4-13q0-7 6-3l5 12-2-14q3-6 6 0l3 14 1-13q4-5 6 1v14l3-9q6-3 5 4l-2 13-7 10ZM16 28q11-10 18 0M14 39v5h20v-4',
   'M7 12L33 4l9 31-26 8ZM10 20l26-8M14 35l26-8M26 16l-6 11 9-3-4 7'
  ];
  return BallSkills.equipment.map((slot,i)=>'<div class="locker"><div class="itemIcon"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="'+icons[i]+'"/></svg>'+slot.slot+'</div>'+
   slot.names.map((name,k)=>{
    const id=i*2+k,tier=g.quality?.[id]??0;
    return '<button data-do="kit" data-i="'+(2*i+k)+'" aria-pressed="'+(g.kit[i]===k+1)+'"><b>'+(g.kit[i]===k+1?'✓ ':'')+name+'</b><small class="tier t'+tier+'">'+BallSkills.rarities[tier]+'</small><small>'+BallSkills.itemEffect(id,tier)+'</small></button>'}).join('')+'</div>').join('')+
   '<p class="helptext">每個部位選一件，再點卸下。儲存球員後可帶進練習與一般賽。排位統一使用普通品階。前往聯盟前請先儲存配置。</p><button data-do="league" data-i="2">用獎章升階</button>'
 }
 function render(){
  el('discipline').innerHTML=['基本能力','投手牛棚','打者技能','技能樹','裝備'].map((t,i)=>'<button data-do="section" data-i="'+i+'" aria-pressed="'+(i===page)+'">'+t+'</button>').join('');
  el('basePanel').hidden=page!==0;el('pitchPanel').hidden=page!==1;el('batPanel').hidden=page!==2;el('redistribute').hidden=page!==0;
  readout(g);
  el('treePanel').hidden=page!==3;
  el('testSkill').hidden=page!==3;
  el('kitPanel').hidden=page!==4;
  if(page===4){
   el('kitPanel').innerHTML=outfit();
  }else if(page===3){
   el('treePanel').innerHTML=track(0)+track(1)+
    '<p class="helptext">投打各選一路，再點可取消。試招可打自己的必殺球，打者技能已預備。Lv.5 後再完賽 3 場可突破，基礎效果升一階。每場需主練或親投該球，打者需發動該招。</p>'
  }else if(page===1){
   const i=g.focus,info=pitchStats(i,g),sig=info.signature;
   el('pitchDeck').innerHTML=types.map((k,n)=>'<button class="'+(n>=6?'superPitch':'')+'" data-do="focus" data-i="'+n+'" aria-pressed="'+(n===i)+'">'+curve(n)+'<span>'+(n===g.signature?'★':'')+k.name+'<small>Lv.'+rank(g.px[n])+'</small></span></button>').join('');
   el('pitchData').innerHTML='<div class="between"><h3>'+types[i].name+'　'+info.speed+' km/h</h3><b>'+levelText(g.px[i],i)+'</b></div>'+meter(g.px[i])+
    '<div class="tiny">'+['直線速攻','向外橫移','慢速下沉','斜向大曲球','近壘急墜','反向下沉','高速上飄','末段暴墜','不規則飄移'][i]+(i?' · 變化量 +'+Math.round((info.bend-1)*100)+'%':' · 球速 +'+(info.speed-types[0].speed)+' km/h')+(sig?' · 必殺加成已計入':'')+'</div>';
   el('setSpecial').textContent=sig?'★ 已裝備':i<6?'選紫色球種':'設為必殺球';
   el('setSpecial').disabled=i<6||sig;
   el('sigLabel').textContent=types[g.signature].name+' · 必殺球名';
   el('bullpen').textContent=g.px[i]>=24?'熟練度已滿':'開始特訓';
   el('bullpen').disabled=g.px[i]>=24;
   el('pin').style.left='0%';el('spot').style.left='50%';
   el('tipPitch').textContent=feedback||'選球後開始特訓，指針進入金色區時按「出手」。'
  }else if(page===2){
   el('batDeck').innerHTML=batNames.map((name,i)=>'<button aria-pressed="'+(g.bat===i)+'" data-do="bat" data-i="'+i+'"><span class="batGlyph">'+['◎','◷','ϟ'][i]+'</span><span><span class="between"><b>'+name+'</b><small>'+levelText(g.bx[i],9+i)+'</small></span><span class="tiny">'+detail({...g,bat:i})+'</span>'+meter(g.bx[i])+'</span></button>').join('')
  }
 }
 function drill(){
  const i=g.focus;
  if(g.px[i]>=24)return;
  if(!run){
   const game={start:Date.now(),spot:33+Math.random()*43,pos:0};
   run=game;el('spot').style.left=game.spot+'%';el('bullpen').textContent='出手';
   el('tipPitch').textContent='對準金色區！按出手或空白鍵。';
   const step=()=>{
    if(game!==run)return;
    game.pos=100-Math.abs(((Date.now()-game.start)/9)%200-100);
    el('pin').style.left=game.pos+'%';requestAnimationFrame(step)
   };
   step();return
  }
  const ok=Math.abs(run.pos-run.spot)<=11;run=null;
  if(ok){
   const before=rank(g.px[i]);g.px[i]=savePoint(i);
   feedback=types[i].name+' 熟練度 +1'+(rank(g.px[i])>before?'　升級到 Lv.'+rank(g.px[i])+'！':'　漂亮出手！')
  }else feedback='差一點！等指針進入金色區再按出手。';
  const pos=el('pin').style.left,spot=el('spot').style.left;
  render();el('pin').style.left=pos;el('spot').style.left=spot
 }
 function handle(action,i){
  if(!g)return false;
  if(action==='drill'){drill();return true}
  if(action==='section')page=i;
  else if(action==='kit'){
   const row=Math.floor(i/2),option=i%2+1;
   g.kit[row]=g.kit[row]===option?0:option
  }
  else if(action==='path'){
   const row=Math.floor(i/2),option=i%2+1;
   g.paths[row]=g.paths[row]===option?0:option
  }
  else if(action==='focus')g.focus=i;
  else if(action==='equip'&&g.focus>=6)g.signature=g.focus;
  else if(action==='bat')g.bat=i;
  else return false;
  run=null;feedback='';render();return true
 }
 function keyboard(e){
  if(run&&e.code==='Space'&&e.target?.tagName!=='INPUT'){e.preventDefault();if(!e.repeat)drill()}
 }
 const layout='<div id="kitPanel" hidden></div><div id="treePanel" hidden></div><div id="pitchPanel" hidden><div id="pitchDeck"></div><div id="pitchData"></div>'+
  '<div class="sigRow"><label><span id="sigLabel"></span><input id="signatureName" placeholder="自訂招式名（選填）" maxlength="8" autocomplete="off"></label><button id="setSpecial" data-do="equip"></button></div>'+
  '<div class="drillRow"><div class="rail"><i id="spot"></i><b id="pin"></b></div><button id="bullpen" data-do="drill">開始特訓</button></div><div id="tipPitch" role="status"></div>'+
  '<p class="helptext">特訓命中立即存入 1 點。儲存球員後，選中的球種每次完賽加 2 點，真人賽親自投出再加 1 點，觸身球除外。紫色三招共用一次，★ 必殺球額外強化一階。</p></div>'+
  '<div id="batPanel" hidden><h2>選擇一招帶上場</h2><div id="batDeck"></div><p class="helptext">單人練習、五球賽、真人投打各場限用一次。按 F 或點技能預備，再揮棒發動。即使揮空也會消耗，完賽熟練度加 2 點。</p></div>';
 return {layout,badges,open,close,read,validTitle,handle,keyboard}
})();
