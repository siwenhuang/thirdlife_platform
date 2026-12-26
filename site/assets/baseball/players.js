// Blender meshes are baked into cropped pose atlases during the production build.
// A missing sheet never blocks a game: the canvas renderer remains the fallback.
const BallPlayers=(()=>{
 const base='/assets/baseball/actors/',version='?v=3',cache=new Map();
 let clips=null,engine='',failure=false;
 const clamp01=n=>Math.min(1,Math.max(0,n));
 function load(sheet,red){
  const key=sheet+(red?'-red':'-blue');
  if(cache.has(key)){
   const current=cache.get(key);cache.delete(key);cache.set(key,current);return current
  }
  // Release old sheets when a phone switches between views or teams.
  if(cache.size>=(studio?3:6))cache.delete(cache.keys().next().value);
  const im=new Image();im.decoding='async';
  im.onerror=()=>{failure=true};
  im.src=base+key+'.webp'+version;
  cache.set(key,im);return im
 }
 const studio=new URLSearchParams(location.search).has('model');
 fetch(base+'roster.json'+version).then(r=>r.json()).then(data=>{
  clips=studio?{...data.clips,...data.detail}:data.clips;engine=data.engine;
  if(!studio){
   if(new URLSearchParams(location.search).has('drill')){load('field',false);load('field',true)}
   else{load('plate',false);load('pitcher',true)}
  }
 }).catch(()=>{failure=true});
 function draw(ctx,key,t,red,x,y,scale,no,flip=false,shadow=true){
  if(!clips?.[key]||!Number.isFinite(t))return false;
  const [sheet,frames]=clips[key],im=load(sheet,red);
  if(!im.complete||!im.naturalWidth)return false;
  const [sx,sy,w,h,ox,oy,res,nx,ny,facing]=frames[Math.round(clamp01(t)*(frames.length-1))];
  ctx.save();ctx.translate(x,y);ctx.scale(flip?-scale:scale,scale);
  if(shadow){
   const radius=key==='bat'?110:key==='run'?52:78;
   for(let i=0;i<4;i++){
    ctx.fillStyle='#160e2240';ctx.globalAlpha=.34;ctx.beginPath();
    ctx.ellipse(3,1,radius-i*8,13-i*2,-.03,0,7);ctx.fill()
   }
   ctx.globalAlpha=1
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
 function swing(ms){
  if(ms<0||ms>=730)return 0;
  if(ms<100)return ms*.0027;
  if(ms<380)return .27+.33*(ms-100)/280;
  return .6+.4*(ms-380)/350
 }
 function frameData(key,index){
  const frames=clips?.[key]?.[1];
  return frames?.[Math.min(index,frames.length-1)]
 }
 function field(ctx,x,y,size,red,t,moving,no,a){
  const running=moving&&!a?.action;
  const stride=a?.runner?'run':'runField';
  const ready=a?.runner?'lead':a?.catcher?'squat':'stand';
  const mode=a?.action||(running?stride+(a?.away?'Away':''):ready);
  const frame=a?.frame??(running?(t%490)/490:0);
  return draw(ctx,mode,frame,red,x,y,size*.111,no,!!a?.flip,false)
 }
 return {draw,pitch,swing,field,studio,frameData,count:key=>clips?.[key]?.[1].length||0,engine:()=>engine,failed:()=>failure}
})();
