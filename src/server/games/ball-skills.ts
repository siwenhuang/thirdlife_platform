// 共用投打規則。建置時同一份程式也會提供給球場與牛棚。
export type Gear = {px:number[];bx:number[];focus:number;signature:number;title:string;bat:number;paths?:number[];stars?:number[];kit?:number[];quality?:number[]};
export type Usage = {gear?:Gear; thrown?:number[]; activated?:boolean};
export const equipment=[
  {slot:"球棒",names:["白樺巧打棒","黑楓重砲棒"],effects:["擊球 +1","力量 +1"]},
  {slot:"手套",names:["疾風投手套","旋流投手套"],effects:["球速 +2 km/h","非直球變化量 +8%"]},
  {slot:"護腕",names:["節拍護腕","追球護腕"],effects:["時機 +1","擊球 +1"]}
];
export const rarities=["普通","稀有","史詩","傳說"];
export const upgradeCosts=[10,30,60];
export function itemPower(i:number,tier:number){
  if(i===2)return 2+tier;
  if(i===3)return 8+4*tier;
  return [1,1.25,1.5,2][tier];
}
export function itemEffect(i:number,tier:number){
  const n=itemPower(i,tier);
  return ["擊球 +"+n,"力量 +"+n,"球速 +"+n+" km/h","非直球變化量 +"+n+"%","時機 +"+n,"擊球 +"+n][i];
}
function bonus(g:Gear|undefined,i:number){
  return g?.kit?.[Math.floor(i/2)]===i%2+1?itemPower(i,g.quality?.[i]??0):0;
}
export function equipped(skills:number[],gear?:Gear){
  return [skills[0]+bonus(gear,0)+bonus(gear,5),skills[1]+bonus(gear,1),skills[2]+bonus(gear,4)];
}
export function division(rating:number){
  return rating>=1400?"鑽石":rating>=1250?"白金":rating>=1100?"黃金":rating>=950?"白銀":"青銅";
}
export const thresholds=[0,3,8,15,24];
export const batNames=["磁力甜區","瞬間專注","重砲覺醒"];
export const pitches=[
  {name:"直球",speed:146,ms:785}, {name:"滑球",speed:132,ms:870}, {name:"變速球",speed:115,ms:1000},
  {name:"曲球",speed:119,ms:965}, {name:"指叉球",speed:136,ms:842}, {name:"伸卡球",speed:141,ms:813},
  {name:"烈焰直球",speed:161,ms:712}, {name:"星落指叉",speed:131,ms:876}, {name:"幻影蝴蝶",speed:110,ms:1040}
];
export function rank(x=0){return thresholds.filter(n=>x>=n).length}
// 路線分投打兩欄。突破進度依序為九種球路、三招打擊技，各自累積。
export function tier(lv:number){return lv>=5?3:lv>=3?2:1}
export function pitchStats(kind:number,gear?:Gear){
  const base=pitches[kind],lv=rank(gear?.px[kind]),signature=gear?.signature===kind;
  const gain=lv-1+(signature?1:0)+(gear?.stars?.[kind]===3?1:0);
  const path=signature?gear.paths?.[0]:0;
  const pressure=path===1&&lv===5?8:0,lateRead=path===2&&lv===5;
  const speed=base.speed+bonus(gear,2)+gain*([0,6].includes(kind)?2:1)+(path===1?tier(lv):0);
  return {lv,signature,speed,pressure,lateRead,ms:Math.round(base.ms*base.speed/speed),bend:kind===0?1:1+.075*gain+bonus(gear,3)/100+(path===2?.05*tier(lv):0),
    label:signature&&gear.title?gear.title:base.name};
}
export function batBoost(gear?:Gear){
  const index=gear?.bat,lv=rank(index===undefined?0:gear?.bx[index]);
  const path=gear?.paths?.[1],gain=lv+(index!==undefined&&gear?.stars?.[9+index]===3?1:0);
  return {
    radius:(index===0?.12+.03*gain:0)+(path===1?.025*tier(lv):path===2&&lv===5?.04:0),
    window:(index===1?30+8*gain:0)+(path===1&&lv===5?12:0),
    power:(index===2?.09+.02*gain:0)+(path===2?.015*tier(lv):0)
  };
}
export function activate(player:Usage,use:unknown){
  if(use!==true)return undefined;
  if(!player.gear||player.activated)throw new RangeError("打者技能每場只能使用一次");
  player.activated=true;
  return player.gear;
}
export function grade(skills:number[],ball:{x:number;y:number;kind:number;ms?:number;pressure?:number},a:{x:number;y:number;t:number;strong:boolean},boost=0,gear?:Gear){
  const [contact,power,timing]=skills,skill=batBoost(gear);
  const err=a.t-(ball.ms??pitches[ball.kind].ms);
  const q=1-Math.hypot(err/((a.strong?114:156)+timing*5+boost+skill.window-(ball.pressure??0)),
    Math.hypot((a.x-ball.x)*.86,a.y-ball.y)/((a.strong?.44:.67)+.021*contact+skill.radius));
  const homer=(a.strong?.61:.82)-power*.022-skill.power;
  const level=q<0?0:q<.18?1:q>=homer?4:q<.45?2:3;
  return {level,err:Math.round(err),points:[0,0,100,200,500][level],name:["揮棒落空","界外球","一壘安打","二壘安打","全壘打"][level]};
}
export function grow(gear:Gear,usage:Usage){
  const next={...gear,px:gear.px.slice(),bx:gear.bx.slice(),stars:gear.stars?.slice()??Array<number>(12).fill(0)};
  const match=usage.gear??gear;
  for(const i of [match.focus,match.focus,...usage.thrown??[]])next.px[i]=Math.min(24,next.px[i]+1);
  if(usage.activated)next.bx[match.bat]=Math.min(24,next.bx[match.bat]+2);
  // 進場前已滿級才開始突破，同一球種單場最多一次。
  for(const i of new Set([match.focus,...usage.thrown??[]])){
    if(match.px[i]===24&&gear.px[i]===24)next.stars[i]=Math.min(3,next.stars[i]+1);
  }
  if(usage.activated&&match.bx[match.bat]===24&&gear.bx[match.bat]===24){
    const i=9+match.bat;
    next.stars[i]=Math.min(3,next.stars[i]+1);
  }
  return next;
}
