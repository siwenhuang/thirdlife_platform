// 共用投打規則。建置時同一份程式也會提供給球場與牛棚。
export type Gear = {px:number[];bx:number[];focus:number;signature:number;title:string;bat:number};
export type Usage = {gear?:Gear; thrown?:number[]; activated?:boolean};
export const thresholds=[0,3,8,15,24];
export const batNames=["磁力甜區","瞬間專注","重砲覺醒"];
export const pitches=[
  {name:"直球",speed:146,ms:785}, {name:"滑球",speed:132,ms:870}, {name:"變速球",speed:115,ms:1000},
  {name:"曲球",speed:119,ms:965}, {name:"指叉球",speed:136,ms:842}, {name:"伸卡球",speed:141,ms:813},
  {name:"烈焰直球",speed:161,ms:712}, {name:"星落指叉",speed:131,ms:876}, {name:"幻影蝴蝶",speed:110,ms:1040}
];
export function rank(x=0){return thresholds.filter(n=>x>=n).length}
export function pitchStats(kind:number,gear?:Gear){
  const base=pitches[kind],lv=rank(gear?.px[kind]),signature=gear?.signature===kind;
  const gain=lv-1+(signature?1:0);
  const speed=base.speed+gain*([0,6].includes(kind)?2:1);
  return {lv,signature,speed,ms:Math.round(base.ms*base.speed/speed),bend:kind===0?1:1+.075*gain,
    label:signature&&gear.title?gear.title:base.name};
}
export function batBoost(gear?:Gear){
  const index=gear?.bat,lv=rank(index===undefined?0:gear?.bx[index]);
  return {radius:index===0?.12+.03*lv:0,window:index===1?30+8*lv:0,power:index===2?.09+.02*lv:0};
}
export function activate(player:Usage,use:unknown){
  if(use!==true)return undefined;
  if(!player.gear||player.activated)throw new RangeError("打者技能每場只能使用一次");
  player.activated=true;
  return player.gear;
}
export function grade(skills:number[],ball:{x:number;y:number;kind:number;ms?:number},a:{x:number;y:number;t:number;strong:boolean},boost=0,gear?:Gear){
  const [contact,power,timing]=skills,skill=batBoost(gear);
  const err=a.t-(ball.ms??pitches[ball.kind].ms);
  const q=1-Math.hypot(err/((a.strong?114:156)+timing*5+boost+skill.window),
    Math.hypot((a.x-ball.x)*.86,a.y-ball.y)/((a.strong?.44:.67)+.021*contact+skill.radius));
  const homer=(a.strong?.61:.82)-power*.022-skill.power;
  const level=q<0?0:q<.18?1:q>=homer?4:q<.45?2:3;
  return {level,err:Math.round(err),points:[0,0,100,200,500][level],name:["揮棒落空","界外球","一壘安打","二壘安打","全壘打"][level]};
}
export function grow(gear:Gear,usage:Usage){
  const next={...gear,px:gear.px.slice(),bx:gear.bx.slice()};
  const match=usage.gear??gear;
  for(const i of [match.focus,match.focus,...usage.thrown??[]])next.px[i]=Math.min(24,next.px[i]+1);
  if(usage.activated)next.bx[match.bat]=Math.min(24,next.bx[match.bat]+2);
  return next;
}
