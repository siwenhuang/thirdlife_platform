// Orthographic sprites, lit per pixel from Blender triangle normals. The browser only decodes the atlases.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
import {apply,clips,frames,out} from './pose.mjs';
import assert from 'node:assert/strict';
const {parts,palette,engine}=JSON.parse(readFileSync(out+'/mesh.json','utf8'));
const {floor,ceil,min,max,round,abs,hypot}=Math;
function png(name,w,h,pixels){
 const u=n=>{const v=Buffer.alloc(4);v.writeUInt32BE(n>>>0);return v};
 const block=(key,buf)=>{
  const b=Buffer.concat([Buffer.from(key),buf]);let c=-1;
  for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}
  return Buffer.concat([u(buf.length),b,u(~c)])
 };
 const raw=Buffer.alloc((w*4+1)*h);
 for(let y=0;y<h;y++)pixels.copy(raw,(w*4+1)*y+1,w*4*y,w*4*(y+1));
 writeFileSync(name,Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),block('IHDR',Buffer.concat([u(w),u(h),Buffer.from([8,6,0,0,0])])),block('IDAT',deflateSync(raw,{level:2})),block('IEND',Buffer.alloc(0))]))
}
const materials=Object.keys(palette);
for(const [key,[points,indices]] of Object.entries(parts)){
 const ns=points.map(()=>[0,0,0]);
 for(const f of indices){
  const [color,i,j,k]=f;f[0]=materials.indexOf(color);
  const a=points[i],b=points[j],c=points[k];
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
  const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
  for(const n of [ns[i],ns[j],ns[k]]){n[0]+=nx;n[1]+=ny;n[2]+=nz}
 }
 for(const n of ns){const l=hypot(...n)||1;for(let i=0;i<3;i++)n[i]/=l}
 parts[key].push(ns)
}
const colors=[{}, {team:'d9253c',shine:'ff6653',navy:'58152c'}].map(overrides=>materials.map(k=>[...Buffer.from(overrides[k]||palette[k],'hex')]));
const type=materials.map(k=>({team:.42,navy:.26,wood:.19,black:.39,leather:.21,gold:.42,cream:.08,skin:.09}[k]||.1));
function project(items,scale,key){
 const res=scale*2;
 let lo=1e6,hi=-1e6,top=-1e6,bottom=1e6;
 const list=[];
 for(const [key,m] of items){
  const [points,indices,ns]=parts[key];
  const verts=points.map((v,i)=>{
   const [x,y,z]=apply(m,v),[a,b,c]=ns[i];
   lo=min(x,lo);hi=max(x,hi);top=max(y,top);bottom=min(y,bottom);
   return [x,y,z,m[0]*a+m[1]*b+m[2]*c,m[4]*a+m[5]*b+m[6]*c,m[8]*a+m[9]*b+m[10]*c]
  });
  list.push([verts,indices])
 }
 const ox=6-2*floor(lo*scale),oy=6+2*ceil(top*scale),w=ox+2*ceil(hi*scale)+6,h=oy-2*floor(bottom*scale)+6;
 const length=w*h,depth=new Float32Array(length).fill(-1e6),normal=new Float32Array(length*3),mat=new Uint8Array(length);
 const sn=420,shadow=new Float32Array(sn*sn).fill(-1e6);
 function raster(points,tris,light){
  const width=light?sn:w,height=light?sn:h,buffer=light?shadow:depth;
  for(const [color,i,j,k] of tris){
   const a=points[i],b=points[j],c=points[k],dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1];
   const det=dx*ey-dy*ex;
   if(abs(det)<1e-6)continue;
   const x0=max(0,ceil(min(a[0],b[0],c[0]))),x1=min(width-1,floor(max(a[0],b[0],c[0])));
   const y0=max(0,ceil(min(a[1],b[1],c[1]))),y1=min(height-1,floor(max(a[1],b[1],c[1])));
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const u=((x-a[0])*ey-(y-a[1])*ex)/det;
    if(u<-.00001||u>1.00001)continue;
    const v=((y-a[1])*dx-(x-a[0])*dy)/det,r=1-u-v;
    if(r<-.00001||v<-.00001)continue;
    const z=a[2]*r+b[2]*u+c[2]*v,p=x+y*width;
    if(buffer[p]>=z)continue;
    buffer[p]=z;
    if(light)continue;
    mat[p]=color;for(let l=0;l<3;l++)normal[p*3+l]=a[l+3]*r+b[l+3]*u+c[l+3]*v
   }
  }
 }
 for(const [v,f] of list){
  raster(v.map(([x,y,z])=>[210+.78*(x+.63*z),313-.78*(y-1.15*z),z]),f,true);
  for(const a of v){a[0]=ox+res*a[0];a[1]=oy-res*a[1]}
  raster(v,f,false)
 }
 const images=[Buffer.alloc(length*4),Buffer.alloc(length*4)];
 for(let i=0;i<length;i++){
  const z=depth[i],x=i%w,y=floor(i/w);
  if(z< -1e5){
   if(x&&x<w-1&&max(depth[i+1],depth[i-1],depth[i-w],depth[i+w])>-1e5)
    for(const buf of images)buf.writeUInt32BE(0x171630c4,i*4);
   continue
  }
  const a=normal[i*3],b=normal[i*3+1],c=normal[i*3+2],l=hypot(a,b,c)||1;
  const nx=a/l,ny=b/l,nz=abs(c/l);
  const sx=round(210+.78*((x-ox)/res+.63*z)),sy=round(313-.78*((oy-y)/res-1.15*z));
  let vis=1;
  for(const o of [0,-1,1,-sn,sn])if(shadow[sx+sy*sn+o]>z+4.6)vis-=.126;
  const rim=max(0,nx*.64+ny*.66-nz*.32)**3;
  const diffuse=max(0,-.38*nx+.7*ny+.6*nz);
  const shine=max(0,-.24*nx+.43*ny+.87*nz)**32*type[mat[i]]*vis;
  const dark=(depth[i-1]>z+12||depth[i-w]>z+12)?.77:1;
  const lift=materials[mat[i]]==='skin'?.105:materials[mat[i]]==='white'?.19:0;
  const light=(.64+lift+.08*ny+(.47*diffuse+.05)*vis)*dark;
  const gloss=255*shine+rim*91;
  for(let team=0;team<2;team++){
   const col=colors[team][mat[i]],buf=images[team],p=i*4;
   buf[p]=min(255,col[0]*light+gloss);
   buf[p+1]=min(255,col[1]*light+gloss+4);
   buf[p+2]=min(255,col[2]*(light*.91+.084)+gloss+10);
   buf[p+3]=255
  }
 }
 const body=items.find(([shape])=>shape==='jersey')[1];
 const number=apply(body,[0,-6,-31]);
 const small=images.map(src=>{
  const buf=Buffer.alloc(w*h);
  for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
   const i=4*(x+y*w),j=i+4*w,p=y*w+x*2;
   const a=src[i+3],b=src[i+7],c=src[j+3],d=src[j+7],sum=a+b+c+d;
   if(!sum)continue;
   for(let k=0;k<3;k++)buf[p+k]=round((a*src[i+k]+b*src[i+4+k]+c*src[j+k]+d*src[j+4+k])/sum);
   buf[p+3]=round(sum/4)
  }
  return buf
 });
 const point=(key,p)=>{
  const m=items.find(([name])=>name===key);
  return m?apply(m[1],p).slice(0,2).map(round):null
 };
 const track=point('bat',[0,143,0])||point('ball',[0,0,0])||(key==='throw'?point('hand',[-9,9,5]):point('mitt',[0,1,12]));
 return {w:w/2,h:h/2,images:small,meta:[w/2,h/2,ox/2,oy/2,scale,round(number[0]),round(number[1]),round(-body[10]*100)/100,...(track||[])]}
}
const preview=process.argv.includes('--preview');
if(!preview&&process.argv.includes('--production'))assert.match(engine,/^Blender /);
const folder=out+'/atlas';mkdirSync(folder,{recursive:true});
const manifest={engine,clips:{},detail:{}};
const groups=preview?{preview:['bat','pitch','back','model','run','scoop','reach','catcher','punch','heavy','throw','stand']}:
 {plate:['bat'],pitcher:['pitch'],mound:['back','catcher'],field:['dive','slide','stand','run','runAway','scoop','reach','throw','lead','squat','runField','runFieldAway'],fight:['guard','punch','heavy','block','stun'],studio:['model'],review:['run','scoop','reach','throw','punch','heavy'],delivery:['pitch'],action:['dive','slide']};
for(const [sheet,keys] of Object.entries(groups)){
 const width=preview?1080:sheet==='review'?3584:3072;
 let x=0,y=0,row=0;
 const pack=[];
 for(const key of keys){
  const arr=frames(key),meta=[];
  const res=preview?.78:({plate:1.5,pitcher:.76,mound:1.65,field:.54,fight:.95,studio:1.72,review:1.26,delivery:1.64,action:1.42})[sheet];
  const anim=preview?[arr[key==='pitch'?25:key==='punch'?5:key==='scoop'?6:key==='run'?3:0]]:arr;
  for(const items of anim){
   const s=project(items,res,key);
   if(x+s.w+4>width){x=0;y+=row+4;row=0}
   meta.push([x,y,...s.meta]);pack.push({x,y,...s});x+=s.w+4;row=max(row,s.h)
  }
  const bucket=['review','delivery','action'].includes(sheet)?manifest.detail:manifest.clips;
  bucket[key]=[sheet,meta]
 }
 const height=y+row;
 console.log(engine,sheet,width,height,pack.length);
 assert.ok(height<=4096);
 for(const [team,name] of ['blue','red'].entries()){
  const buf=Buffer.alloc(width*height*4);
  for(const s of pack)for(let j=0;j<s.h;j++)s.images[team].copy(buf,4*((s.y+j)*width+s.x),j*s.w*4,(j+1)*s.w*4);
  if(preview)for(let i=0;i<buf.length;i+=4)if(!buf[i+3])buf.writeUInt32BE(0x79aacaFF,i);
  png(folder+'/'+sheet+'-'+name+'.png',width,height,buf)
 }
}
writeFileSync(folder+'/roster.json',JSON.stringify(manifest))
