// 同房共享投打時間軸。只在出招、投打、換人時寫入，任何執行個體都能重算格鬥狀態。
import {randomInt} from "node:crypto";

export class BallError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
type Member={seat:number;key:string;skills:number[];scores:(number|null)[];walks?:number;played?:boolean};
type Ball={kind:number;x:number;y:number;start:number;hbp:boolean;boost:number};
type Move={seat:number;at:number;move:number;target:number};
type Fight={start:number;actions:Move[];seed:number};
type Play={name:string;points:number;err:number|null;level:number;at:number};
export type Duel={
  turn:number;pitcher:number;batter:number;due:number;used:boolean[];special:number[];support:number[];
  ball?:Ball;play?:Play;fight?:Fight;next?:number;
};
type Game={id:string;end:number;duel?:Duel};
const flight=[785,870,1000,965,842,813,712,876,1040];
const side=(i:number)=>Math.floor(i/3);
const atSeat=(team:Member[],n:number)=>team.find(q=>q.seat===n)!;
const duration=12000;
const strikeDelay=[260,580];
const recover=[610,1050,880,950];
function lineup(turn:number,players:Member[],now:number,used:boolean[],special:number[]=[]):Duel {
  const pair=Math.floor(turn/2)%3;
  const opposite=3+(pair+Math.floor(turn/6))%3;
  const [pitcher,batter]=turn%2?[opposite,pair]:[pair,opposite];
  return {turn,pitcher,batter,used,special,support:[],due:now+(atSeat(players,pitcher).key?8500:2600)};
}
export const firstDuel=(players:Member[],now:number)=>lineup(0,players,now,[false,false]);
function pitch(d:Duel,now:number,kind:number,x:number,y:number,hbp:boolean){
  if(!Number.isInteger(kind)||!flight[kind]||![x,y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1))throw new BallError("球種或落點不正確");
  if(kind>=6){
    if(hbp||d.special.includes(d.pitcher))throw new BallError("每人限一顆技能球，不能搭配觸身球");
    d.special.push(d.pitcher);
  }
  if(hbp&&d.used[side(d.pitcher)])throw new BallError("這隊已用過觸身球");
  if(hbp)d.used[side(d.pitcher)]=true;
  const boost=d.support.reduce((n,i)=>n+(side(i)===side(d.batter)?5:-5),0);
  d.ball={kind,x,y,hbp,boost,start:now+1900};
}
function score(d:Duel,batter:Member,play:Play){
  d.play=play;
  batter.scores[Math.floor(d.turn/6)]=play.points;
  d.next=play.at+1900;
}
export function grade(skills:number[],ball:{x:number;y:number;kind:number},a:{x:number;y:number;t:number;strong:boolean},boost=0){
  const [contact,power,timing]=skills;
  const err=a.t-flight[ball.kind];
  const q=1-Math.hypot(err/((a.strong?114:156)+timing*5+boost),
    Math.hypot((a.x-ball.x)*.86,a.y-ball.y)/((a.strong?.44:.67)+.021*contact));
  const level=q<0?0:q<.18?1:q<.45?2:q<(a.strong?.61:.82)-power*.022?3:4;
  return {level,err:Math.round(err),points:[0,0,100,200,500][level],name:["揮棒落空","界外球","一壘安打","二壘安打","全壘打"][level]};
}

// 伺服器時間決定命中、冷卻與反制。以同一毫秒生效的拳互相交換傷害。
export function battle(f:Fight,players:Member[],now:number){
  const elapsed=Math.min(duration,Math.floor(now-f.start));
  const fighters=Array.from({length:6},(_,seat)=>({seat,hp:100,target:(seat+3)%6,move:-1,
    at:-5000,hit:-5000,guard:-5000,dmg:0,next:0,land:Infinity}));
  const queue=f.actions.slice();
  for(const p of players){
    if(p.key)continue;
    let x=(f.seed+p.seat*13933)>>>0;
    const rand=()=>((x=(Math.imul(1664525,x)+1013904223)>>>0)>>>12);
    for(let at=300+rand()%760;at<=elapsed;at+=830+rand()%640){
      const choice=rand()%10;
      queue.push({at,seat:p.seat,move:choice<5?0:choice<8?1:2,target:(1-side(p.seat))*3+rand()%3});
    }
  }
  queue.sort((a,b)=>a.at-b.at||a.seat-b.seat);
  const total=()=>[0,1].map(i=>fighters.slice(i*3,i*3+3).reduce((v,z)=>v+z.hp,0));
  let end=duration;
  function impacts(until:number){
    for(;;){
      const at=Math.min(...fighters.map(q=>q.land));
      if(at>until||at>end)return;
      const punches=fighters.filter(a=>a.land===at&&a.hp);
      for(const a of punches)a.land=Infinity;
      const blows:{target:number;damage:number}[]=[];
      for(const a of punches){
        const b=fighters[a.target];
        if(!b.hp)continue;
        const since=at-b.at,guard=b.move===2&&since<650&&b.hit<b.at;
        if(b.move===3&&since<370&&b.hit<b.at){b.guard=at;continue}
        if(guard&&a.move===0){b.guard=at;blows.push({target:a.seat,damage:11});continue}
        blows.push({target:b.seat,damage:a.move===0?9:guard?29:21});
      }
      for(const {target,damage} of blows){
        const b=fighters[target];b.hp=Math.max(0,b.hp-damage);
        b.hit=at;b.dmg=damage;b.land=Infinity;b.next=Math.max(b.next,at+235);
      }
      if(total().includes(0)){end=at;return}
    }
  }
  for(const a of queue){
    if(a.at>elapsed)break;
    impacts(a.at);
    if(a.at>=end)break;
    const me=fighters[a.seat];
    if(!me.hp||me.next>a.at)continue;
    if(a.move<2&&!fighters[a.target].hp){
      if(atSeat(players,a.seat).key)continue;
      const other=fighters.find(b=>b.hp&&side(b.seat)!==side(a.seat));if(!other)continue;
      a.target=other.seat;
    }
    Object.assign(me,a,{next:a.at+recover[a.move],land:a.move<2?a.at+strikeDelay[a.move]:Infinity});
  }
  impacts(elapsed);
  const hp=total(),done=elapsed>=end;
  return {start:f.start,end,hp,done,winner:!done||hp[0]===hp[1]?-1:hp[0]>hp[1]?0:1,
    fighters:fighters.map(({land,...a})=>a)};
}
export function publicDuel(d:Duel,players:Member[],now:number){
  return {...d,fight:d.fight?battle(d.fight,players,now):undefined};
}
export function advance(m:Game,players:Member[],now:number){
  const d=m.duel!;
  if(now>=m.end)return false;
  if(d.next!==undefined&&now>=d.next){
    if(d.turn===11)m.end=now;
    else m.duel=lineup(d.turn+1,players,now,d.used,d.special);
    return true;
  }
  if(!d.ball){
    if(now<d.due)return false;
    pitch(d,now,randomInt(6),randomInt(-80,81)/100,randomInt(-80,81)/100,false);
    return true;
  }
  const ball=d.ball,impact=ball.start+flight[ball.kind],batter=atSeat(players,d.batter);
  if(!d.play&&now>=impact){
    if(ball.hbp){
      batter.walks=(batter.walks??0)+1;
      score(d,batter,{points:100,name:"觸身球",level:0,err:null,at:impact});
      d.fight={start:impact+2100,actions:[],seed:randomInt(1,1000000)};
      d.next=d.fight.start+duration+2100;
      return true;
    }
    if(!batter.key){
      const a={x:ball.x+randomInt(-34,35)/100,y:ball.y+randomInt(-34,35)/100,
        t:flight[ball.kind]+randomInt(-123,124),strong:false};
      score(d,batter,{...grade(batter.skills,ball,a,ball.boost),at:impact});
      return true;
    }
    if(now>=impact+1250){
      score(d,batter,{points:0,name:"未出棒",level:0,err:null,at:now});return true;
    }
  }
  if(d.fight&&now<d.fight.start+duration){
    const state=battle(d.fight,players,now);
    if(state.done&&d.next!==d.fight.start+state.end+2100){
      d.next=d.fight.start+state.end+2100;return true;
    }
  }
  return false;
}
export function control(m:Game,players:Member[],p:Member,b:any,now:number){
  const d=m.duel!;
  if(m.id!==b.match||b.turn!==d.turn||now>=m.end)throw new BallError("已換人，請看下一球");
  switch(b.op){
    case "cheer":
      if(d.ball||[d.pitcher,d.batter].includes(p.seat))throw new BallError("本球無法應援");
      if(d.support.includes(p.seat))return false;
      d.support.push(p.seat);return true;
    case "throw":
      if(p.seat!==d.pitcher||d.ball)throw new BallError("現在無法投球");
      pitch(d,now,b.kind,b.x,b.y,b.hbp===true);p.played=true;return true;
    case "bat":{
      const q=d.ball;
      if(p.seat!==d.batter||!q||q.hbp||d.play)throw new BallError("現在無法揮棒");
      if(![b.x,b.y,b.t].every(Number.isFinite)||Math.abs(b.x)>1||Math.abs(b.y)>1||
        typeof b.strong!=="boolean"||b.t<0||b.t>1300||now<q.start||
        now-q.start-b.t < -160||now-q.start-b.t>1150)throw new BallError("出棒逾時或落點有誤");
      p.played=true;score(d,p,{...grade(p.skills,q,b,q.boost),at:now});return true;
    }
    case "strike":{
      const f=d.fight;
      if(!f||now<f.start||now>=f.start+duration)throw new BallError("尚未開戰或已結束");
      const {move,target}=b;
      if(!Number.isInteger(move)||move<0||move>3||!Number.isInteger(target)||target<0||target>5||
          side(target)===side(p.seat))throw new BallError("招式或目標有誤");
      const state=battle(f,players,now),me=state.fighters[p.seat],at=now-f.start;
      if(state.done||!me.hp||me.next>at||move<2&&!state.fighters[target].hp)return false;
      p.played=true;f.actions.push({seat:p.seat,at,move,target});return true;
    }
    default:throw new BallError("操作無效");
  }
}
