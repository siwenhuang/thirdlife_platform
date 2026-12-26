// Blender meshes are baked into cropped pose atlases during the production build.
// A missing sheet never blocks a game: the canvas renderer remains the fallback.
const BallPlayers=(()=>{
 const base='/assets/baseball/actors/',version='?v=2',cache=new Map();
 let clips=null,engine='',failure=false;
 const clamp01=n=>Math.min(1,Math.max(0,n));
 function load(sheet,red){
  const key=sheet+(red?'-red':'-blue');
  if(cache.has(key))return cache.get(key);
  const im=new Image();im.decoding='async';
  im.onerror=()=>{failure=true};
  im.src=base+key+'.webp'+version;
  cache.set(key,im);return im
 }
 const studio=new URLSearchParams(location.search).has('model');
 fetch(base+'roster.json'+version).then(r=>r.json()).then(data=>{
  clips=data.clips;engine=data.engine;
  if(!studio){load('plate',false);load('plate',true);load('field',false);load('field',true)}
 }).catch(()=>{failure=true});
 function draw(ctx,key,t,red,x,y,scale,no,flip=false,shadow=true){
  if(!clips?.[key]||!Number.isFinite(t))return false;
  const [sheet,frames]=clips[key],im=load(sheet,red);
  if(!im.complete||!im.naturalWidth)return false;
  const [sx,sy,w,h,ox,oy,res,nx,ny,facing]=frames[Math.round(clamp01(t)*(frames.length-1))];
  ctx.save();ctx.translate(x,y);ctx.scale(flip?-scale:scale,scale);
  if(shadow){
   ctx.fillStyle='#22102b45';ctx.beginPath();ctx.ellipse(3,1,key==='bat'?109:78,11,-.03,0,7);ctx.fill()
  }
  ctx.imageSmoothingEnabled=true;
  ctx.drawImage(im,sx,sy,w,h,-ox/res,-oy/res,w/res,h/res);
  if(no!=null&&facing>.48){
   ctx.translate(nx,-ny);ctx.scale(facing*(flip?-1:1),1);
   ctx.font='italic 1000 43px Arial,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.strokeText(String(no),0,0,66);
   ctx.fillStyle=red?'#b51631':'#143888';ctx.fillText(String(no),0,0,66)
  }
  ctx.restore();return true
 }
 function pitch(age){return age<0?clamp01((age+1100)/1100)*.735:.76+.24*clamp01(age/420)}
 function swing(ms){return ms<0||ms>=730?0:ms<440?ms/440:1-clamp01((ms-500)/230)}
 function field(ctx,x,y,size,red,t,moving,no,a){
  const running=moving&&!a?.action;
  const stride=a?.runner?'run':'runField';
  const ready=a?.runner?'lead':a?.catcher?'squat':'stand';
  const mode=a?.action||(running?stride+(a?.away?'Away':''):ready);
  const frame=a?.frame??(running?(t%490)/490:0);
  return draw(ctx,mode,frame,red,x,y,size*.111,no,!!a?.flip,false)
 }
 return {draw,pitch,swing,field,studio,engine:()=>engine,failed:()=>failure}
})();
