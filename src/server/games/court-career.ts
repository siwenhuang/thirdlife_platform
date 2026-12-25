import type pg from "pg";

export const courtSchema = `create table if not exists tl_basketball_profiles (
  uid text primary key references tl_accounts(uid), rev integer not null, profile text not null, saved bigint not null)`;

export class CourtError extends Error {
  constructor(message:string, readonly status=400){ super(message); }
}
function int(v:unknown,max:number): v is number {
  return typeof v==="number" && Number.isSafeInteger(v) && v>=0 && v<=max;
}
function list(v:unknown,len:number,max:number): v is number[] {
  return Array.isArray(v) && v.length===len && v.every(x=>int(x,max));
}

// Only transferable career data. Never accept a room token, account identity,
// computed level or a match result for a competitive leaderboard here.
export function courtProfile(p:any){
  if(p?.version!==1 || typeof p.nick!=="string" || !p.nick.trim() || [...p.nick].length>8 ||
    /[\u0000-\u001f\u007f]/u.test(p.nick) || !int(p.number,99) || [0,11,35].includes(p.number) ||
    !int(p.role,4) || !int(p.hair,3) || !int(p.skill,2) || !int(p.games,1e7) || !int(p.wins,p.games))
    throw new CourtError("球員資料不完整，請重新編輯球員");
  const {nick,number,role,hair,skill,games,wins,learned,mastery,builds,paths}=p;
  if(!Array.isArray(learned)||!list(learned,Math.min(3,learned.length),2)||!learned.includes(skill)||
    new Set(learned).size!==learned.length||learned.length>games+1||!list(mastery,3,4)||
    mastery.some((n,i)=>n>0&&!learned.includes(i))||mastery.reduce((a,b)=>a+b,0)>games)
    throw new CourtError("招式熟練度或拜師紀錄有誤");
  const budget=3+Math.min(19,Math.floor((games*60+wins*25+(games?40:0))/100));
  if(!Array.isArray(builds)||builds.length!==5||!builds.every(b=>list(b,6,5)&&b.reduce((a,v)=>a+v,0)<=budget))
    throw new CourtError("位置配點超過上限");
  if(!Array.isArray(paths)||paths.length!==3||!paths.every((t,i)=>list(t,2,2)&&(!t[0]||mastery[i]>=1)&&(!t[1]||mastery[i]>=3)))
    throw new CourtError("天賦尚未解鎖");
  const kit=p.kit===undefined?[0,0,0,0,0,0]:p.kit;
  const lv=budget-2;
  if(!list(kit,6,8)||kit.slice(0,3).some(v=>v&&[1,3,7,12][(v-1)>>1]>lv)||
     kit.slice(3).some((v,i)=>v&&(v>6||[1,4,8][i]>lv||kit.indexOf(v,3)!==i+3)))
    throw new CourtError("裝備等級或符文配置有誤");
  return {version:1,nick:nick.trim(),number,role,hair,skill,games,wins,learned,mastery,builds,paths,kit};
}

export function courtCareer(db:Pick<pg.Pool,"query">){
  return {
    async load(uid:string,nickname:string){
      const {rows:[r]}=await db.query("select rev,profile,saved from tl_basketball_profiles where uid=$1",[uid]);
      return {uid,nickname,rev:r?.rev??0,saved:Number(r?.saved??0),profile:r?JSON.parse(r.profile):null};
    },
    async save(uid:string,b:any,time:number){
      if(b?.owner!==uid)throw new CourtError("登入帳號已變更",403);
      if(!int(b.rev,2147483646))throw new CourtError("存檔版本錯誤");
      const body=JSON.stringify(courtProfile(b.profile));
      const {rows}=b.rev===0
        ? await db.query("insert into tl_basketball_profiles(uid,rev,profile,saved) values($1,1,$2,$3) returning rev",[uid,body,time])
          .catch(err=>{if(err.code==="23505")return {rows:[]};throw err})
        : await db.query("update tl_basketball_profiles set rev=rev+1,profile=$2,saved=$3 where uid=$1 and rev=$4 returning rev",[uid,body,time,b.rev]);
      if(!rows.length)throw new CourtError("其他裝置已更新，請比較兩份存檔",409);
      return {rev:rows[0].rev,saved:time};
    }
  };
}
