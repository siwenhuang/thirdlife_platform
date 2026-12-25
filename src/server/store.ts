import {courtRank,rankSchema} from "./games/court-rank.ts";
import {courtCareer,courtSchema} from "./games/court-career.ts";
import {ballLeague,leagueSchema} from "./games/ball-league.ts";
import { ballCareer, careerSchema } from "./games/ball-career.ts";
import { baseballRooms } from "./games/baseball.ts";
// 平台的資料：帳號、討論區、原著小說、社群發文、系統紀錄。和館主共用同一個資料庫，資料表一律用 tl_ 開頭，不碰館主的 mkt_ 表。
// 平台只記錄帳號層；各遊戲自己的資料留在遊戲那邊（核心 platform/CONCEPT.md）。
import type pg from "pg";

export interface Account {
  uid: string;
  email: string;
  nickname: string;
  avatar: string; // 大頭照網址；空字串＝用預設
  titles: string[]; // 稱號（各世界匯出，全系列共用）
  createdAt: number;
  lastAt: number;
  banned: boolean;
  banReason: string;
}
export interface Board {
  id: number;
  name: string;
  descr: string;
  sort: number;
  hidden: boolean;
  threads: number;
  lastAt: number | null;
}
export interface Thread {
  id: number;
  boardId: number;
  title: string;
  uid: string;
  author: string;
  pinned: boolean;
  locked: boolean;
  deleted: boolean;
  createdAt: number;
  lastAt: number;
  lastAuthor: string;
  replies: number;
  tag: string; // 世界標籤（tags.ts），空字串＝全系列
}
export interface Post {
  id: number;
  threadId: number;
  uid: string;
  author: string;
  body: string;
  createdAt: number;
  deleted: boolean;
  likes: number;
}
export interface Mute {
  uid: string;
  until: number | null; // null＝永久
  reason: string;
}
export interface Work {
  id: number;
  slug: string;
  title: string;
  author: string;
  intro: string;
  sort: number;
  published: boolean;
}
export interface Chapter {
  id: number;
  workId: number;
  no: number;
  title: string;
  body: string; // 原稿（markdown），顯示時才轉
  published: boolean;
  createdAt: number;
  updatedAt: number;
}
export type ChapterMeta = Omit<Chapter, "body">;
export type Channel = "fb" | "threads" | "ig";
export interface SocialPost {
  id: number;
  threadId: number;
  channel: Channel;
  message: string; // Threads 拆成好幾則時用空行加「——」接起來
  link: string | null;
  extId: string | null; // 平台上的貼文編號
  url: string | null;
  status: "published" | "draft" | "copied" | "partial" | "failed";
  error: string;
  by: string;
  createdAt: number;
}
/** 系統紀錄：所有會改資料的動作，加上 AI 代理的每一次呼叫。 */
export interface LogEntry {
  id: number;
  at: number;
  via: "web" | "admin" | "agent" | "script";
  actor: string; // Email 或 uid；AI 代理是「agent:名稱」
  action: string; // 「POST /api/forum/thread」
  status: number;
  detail: string; // 送來的內容（長字串截短）或錯誤
}

/** 註冊時順便申請的遊戲權限。status：pending 待放行、granted 已開通、failed 放行時遊戲回錯（note 是原因，可再放行一次）。 */
export interface GameRequest {
  uid: string;
  game: string;
  status: "pending" | "granted" | "failed";
  note: string;
  requestedAt: number;
  decidedAt: number | null;
  decidedBy: string;
}

type Q = Pick<pg.Pool, "query"|"connect">;
const ms = (v: unknown) => (v == null ? null : new Date(v as string).getTime());
const n = (v: unknown) => Number(v);

const toAccount = (r: any): Account => ({
  uid: r.uid,
  email: r.email,
  nickname: r.nickname,
  avatar: r.avatar,
  titles: Array.isArray(r.titles) ? r.titles : JSON.parse(r.titles || "[]"),
  createdAt: ms(r.created_at)!,
  lastAt: ms(r.last_at)!,
  banned: r.banned,
  banReason: r.ban_reason,
});
const toThread = (r: any): Thread => ({
  id: n(r.id),
  boardId: n(r.board_id),
  title: r.title,
  uid: r.uid,
  author: r.author,
  pinned: r.pinned,
  locked: r.locked,
  deleted: r.deleted,
  createdAt: ms(r.created_at)!,
  lastAt: ms(r.last_at)!,
  lastAuthor: r.last_author,
  replies: n(r.replies),
  tag: r.tag ?? "",
});
const toSocial = (r: any): SocialPost => ({ id: n(r.id), threadId: n(r.thread_id), channel: r.channel, message: r.message, link: r.link, extId: r.ext_id, url: r.url, status: r.status, error: r.error, by: r.by_who, createdAt: ms(r.created_at)! });
const toLog = (r: any): LogEntry => ({ id: n(r.id), at: ms(r.at)!, via: r.via, actor: r.actor, action: r.action, status: n(r.status), detail: r.detail });
const toPost = (r: any): Post => ({ id: n(r.id), threadId: n(r.thread_id), uid: r.uid, author: r.author, body: r.body, createdAt: ms(r.created_at)!, deleted: r.deleted, likes: n(r.likes) });
const toWork = (r: any): Work => ({ id: n(r.id), slug: r.slug, title: r.title, author: r.author, intro: r.intro, sort: n(r.sort), published: r.published });
const toChapter = (r: any): Chapter => ({ id: n(r.id), workId: n(r.work_id), no: n(r.no), title: r.title, body: r.body ?? "", published: r.published, createdAt: ms(r.created_at)!, updatedAt: ms(r.updated_at)! });

export function createStore(db: Q) {
  return {
    courtRank: courtRank(db),
    courtCareer: courtCareer(db),
    baseball: baseballRooms(db),
    ballLeague:ballLeague(db),
    ballCareer: ballCareer(db),
    async init() {
      const sql = [
        `create table if not exists tl_baseball_rooms (code text primary key, creator text not null, rev integer not null, touched bigint not null, body text not null)`,
        `create index if not exists tl_baseball_rooms_age on tl_baseball_rooms(touched)`,
        `create index if not exists tl_baseball_rooms_owner on tl_baseball_rooms(creator,touched)`,
        `create table if not exists tl_rpg_challenges (id text primary key, nonce integer unique not null, expires bigint not null)`,
        `create table if not exists tl_rpg_play (owner text primary key, uid text unique, issued bigint not null, active boolean not null, claim text unique, expires bigint)`,
        `create table if not exists tl_accounts (uid text primary key, email text not null default '', nickname text not null, avatar text not null default '', titles text not null default '[]', created_at timestamptz not null, last_at timestamptz not null, banned boolean not null default false, ban_reason text not null default '')`,
        courtSchema,
        ...rankSchema,
        ...careerSchema,
        ...leagueSchema,
        `create unique index if not exists tl_accounts_nick on tl_accounts (lower(nickname))`,
        `create table if not exists tl_boards (id bigserial primary key, name text not null, descr text not null default '', sort integer not null default 0, hidden boolean not null default false)`,
        `create table if not exists tl_threads (id bigserial primary key, board_id bigint not null, title text not null, uid text not null, author text not null, pinned boolean not null default false, locked boolean not null default false, deleted boolean not null default false, created_at timestamptz not null, last_at timestamptz not null, last_author text not null, replies integer not null default 0)`,
        `create index if not exists tl_threads_board on tl_threads (board_id, last_at)`,
        `create table if not exists tl_posts (id bigserial primary key, thread_id bigint not null, uid text not null, author text not null, body text not null, created_at timestamptz not null, deleted boolean not null default false, likes integer not null default 0)`,
        `create index if not exists tl_posts_thread on tl_posts (thread_id, id)`,
        `create index if not exists tl_posts_uid on tl_posts (uid, created_at)`,
        `create table if not exists tl_likes (post_id bigint not null, uid text not null, created_at timestamptz not null, primary key (post_id, uid))`,
        `create table if not exists tl_mutes (uid text primary key, until timestamptz, reason text not null default '', muted_by text not null default '', created_at timestamptz not null)`,
        `create table if not exists tl_works (id bigserial primary key, slug text not null unique, title text not null, author text not null default '席溫', intro text not null default '', sort integer not null default 0, published boolean not null default false)`,
        `create table if not exists tl_chapters (id bigserial primary key, work_id bigint not null, no integer not null, title text not null, body text not null, published boolean not null default false, created_at timestamptz not null, updated_at timestamptz not null)`,
        `create table if not exists tl_game_requests (uid text not null, game text not null, status text not null default 'pending', note text not null default '', requested_at timestamptz not null, decided_at timestamptz, decided_by text not null default '', primary key (uid, game))`,
        `create unique index if not exists tl_chapters_no on tl_chapters (work_id, no)`,
        `alter table tl_threads add column if not exists tag text not null default ''`,
        `create table if not exists tl_social (id bigserial primary key, thread_id bigint not null, channel text not null, message text not null, link text, ext_id text, url text, status text not null, error text not null default '', by_who text not null, created_at timestamptz not null)`,
        `create index if not exists tl_social_thread on tl_social (thread_id)`,
        `create table if not exists tl_social_img (id bigserial primary key, data text not null, created_at timestamptz not null)`,
        `create table if not exists tl_logs (id bigserial primary key, at timestamptz not null, via text not null, actor text not null, action text not null, status integer not null, detail text not null default '')`,
        `create index if not exists tl_logs_at on tl_logs (at)`,
      ];
      for (const s of sql) await db.query(s);
      const { rows } = await db.query(`select count(*)::int as c from tl_boards`);
      if (n(rows[0].c) === 0) {
        const seed: [string, string, number][] = [
          ["公告", "平台與各世界的公告", 0],
          ["綜合討論", "第三人生的大小事", 1],
          ["刀劍神遊", "首發世界的討論", 2],
          ["原著小說", "小說的心得與討論，請標明劇透", 3],
          ["意見回饋", "網站與遊戲的問題、建議", 4],
        ];
        for (const [name, descr, sort] of seed) await db.query(`insert into tl_boards (name, descr, sort) values ($1, $2, $3)`, [name, descr, sort]);
      }
    },

    // ── 帳號 ──
    async playChallenge(id:string, nonce:number, now:number) {
      await db.query("delete from tl_rpg_challenges where expires <= $1",[now]);
      await db.query("insert into tl_rpg_challenges values ($1,$2,$3)",[id,nonce,now+300000]);
    },
    async playProof(id:string, proof:{challenge:number;owner:string;owned:boolean;issued:number}, claim:string|null, now:number) {
      const used = await db.query("delete from tl_rpg_challenges where id=$1 and nonce=$2 and expires>$3 returning id",[id,proof.challenge,now]);
      if (!used.rows.length) return false;
      // Never reassign a UID when refreshing or revoking a Play license.
      const result = await db.query(`insert into tl_rpg_play(owner,issued,active,claim,expires) values($1,$2,$3,$4,$5)
        on conflict(owner) do update set issued=excluded.issued,active=excluded.active,claim=excluded.claim,expires=excluded.expires
        where tl_rpg_play.issued < excluded.issued returning owner`,
        [proof.owner,proof.issued,proof.owned,proof.owned ? claim : null,now+600000]);
      return result.rows.length === 1;
    },
    async playBind(uid:string, claim:string, now:number) {
      try {
        const r = await db.query(`update tl_rpg_play set uid=$1,claim=null where claim=$2 and expires>$3
          and active=true and (uid is null or uid=$1) returning owner`,[uid,claim,now]);
        return r.rows.length === 1;
      } catch (err:any) {
        if (err.code==="23505") return false;
        throw err;
      }
    },
    async playOwned(uid:string, now:number) {
      const r = await db.query("select owner from tl_rpg_play where uid=$1 and active=true and issued>$2",[uid,now-30*86400000]);
      return r.rows.length > 0;
    },
    async account(uid: string): Promise<Account | null> {
      const { rows } = await db.query(`select * from tl_accounts where uid = $1`, [uid]);
      return rows[0] ? toAccount(rows[0]) : null;
    },
    /** 加一個稱號（已經有就不動）。回傳：added 加了、had 本來就有、none 平台沒這個帳號。 */
    async addTitle(uid: string, title: string): Promise<"added" | "had" | "none"> {
      const { rows } = await db.query(`select titles from tl_accounts where uid = $1`, [uid]);
      if (!rows[0]) return "none";
      const titles: string[] = Array.isArray(rows[0].titles) ? rows[0].titles : JSON.parse(rows[0].titles || "[]");
      if (titles.includes(title)) return "had";
      await db.query(`update tl_accounts set titles = $2 where uid = $1`, [uid, JSON.stringify([...titles, title])]);
      return "added";
    },
    async nicknameTaken(nickname: string, exceptUid = ""): Promise<boolean> {
      const { rows } = await db.query(`select uid from tl_accounts where lower(nickname) = lower($1) and uid <> $2`, [nickname, exceptUid]);
      return rows.length > 0;
    },
    async createAccount(uid: string, email: string, nickname: string, now: number): Promise<Account> {
      const t = new Date(now);
      await db.query(`insert into tl_accounts (uid, email, nickname, created_at, last_at) values ($1, $2, $3, $4, $4)`, [uid, email, nickname, t]);
      return (await this.account(uid))!;
    },
    async updateAccount(uid: string, patch: { nickname?: string; avatar?: string }): Promise<void> {
      if (patch.nickname !== undefined) await db.query(`update tl_accounts set nickname = $2 where uid = $1`, [uid, patch.nickname]);
      if (patch.avatar !== undefined) await db.query(`update tl_accounts set avatar = $2 where uid = $1`, [uid, patch.avatar]);
    },
    /**
     * 把館主已經取了暱稱的玩家搬進平台帳號（同一個資料庫、同一個 Google 登入，uid 一樣）。
     * 平台已經有這個人、或暱稱和平台上別人撞名的就跳過（撞名的人自己到平台取暱稱）。可以重複跑。
     */
    async importGuanzhu(now: number): Promise<{ found: boolean; added: number; skipped: { nickname: string; why: string }[] }> {
      let rows: any[];
      try {
        ({ rows } = await db.query(`select uid, email, nickname, created_at from mkt_accounts where nickname is not null order by id`));
      } catch {
        return { found: false, added: 0, skipped: [] };
      }
      let added = 0;
      const skipped: { nickname: string; why: string }[] = [];
      for (const r of rows) {
        if (await this.account(r.uid)) continue;
        if (await this.nicknameTaken(r.nickname, r.uid)) {
          skipped.push({ nickname: r.nickname, why: "暱稱和平台上的人撞名" });
          continue;
        }
        const t = r.created_at ? new Date(r.created_at) : new Date(now);
        await db.query(`insert into tl_accounts (uid, email, nickname, created_at, last_at) values ($1, $2, $3, $4, $5)`, [r.uid, r.email ?? "", r.nickname, t, new Date(now)]);
        added++;
      }
      return { found: true, added, skipped };
    },
    async accountByEmail(email: string): Promise<Account | null> {
      if (!email) return null;
      const { rows } = await db.query(`select * from tl_accounts where lower(email) = lower($1) order by created_at limit 1`, [email]);
      return rows[0] ? toAccount(rows[0]) : null;
    },
    async touch(uid: string, email: string, now: number): Promise<void> {
      await db.query(`update tl_accounts set last_at = $2, email = case when $3 = '' then email else $3 end where uid = $1`, [uid, new Date(now), email]);
    },
    async setBan(uid: string, banned: boolean, reason: string): Promise<void> {
      await db.query(`update tl_accounts set banned = $2, ban_reason = $3 where uid = $1`, [uid, banned, reason]);
    },
    async accounts(limit = 200): Promise<Account[]> {
      const { rows } = await db.query(`select * from tl_accounts order by created_at desc limit $1`, [limit]);
      return rows.map(toAccount);
    },

    // ── 遊戲權限申請 ──
    /** 申請遊戲權限；已經開通或已經在排隊的不動，放行失敗的重新排隊。 */
    async requestGames(uid: string, games: string[], now: number): Promise<void> {
      for (const g of games) {
        await db.query(`insert into tl_game_requests (uid, game, requested_at) values ($1, $2, $3) on conflict (uid, game) do update set status = 'pending', note = '' where tl_game_requests.status = 'failed'`, [uid, g, new Date(now)]);
      }
    },
    async gameRequests(uid?: string): Promise<GameRequest[]> {
      const { rows } = uid ? await db.query(`select * from tl_game_requests where uid = $1 order by requested_at`, [uid]) : await db.query(`select * from tl_game_requests order by requested_at`);
      return rows.map((r: any) => ({ uid: r.uid, game: r.game, status: r.status, note: r.note, requestedAt: ms(r.requested_at)!, decidedAt: ms(r.decided_at), decidedBy: r.decided_by }));
    },
    async setGameRequest(uid: string, game: string, status: GameRequest["status"], note: string, by: string, now: number): Promise<void> {
      await db.query(`update tl_game_requests set status = $3, note = $4, decided_by = $5, decided_at = $6 where uid = $1 and game = $2`, [uid, game, status, note, by, new Date(now)]);
    },

    // ── 討論區 ──
    async boards(includeHidden = false): Promise<Board[]> {
      const bs = (await db.query(`select * from tl_boards order by sort, id`)).rows;
      const ts = (await db.query(`select board_id, count(*)::int as c, max(last_at) as m from tl_threads where deleted = false group by board_id`)).rows;
      return bs
        .filter((b: any) => includeHidden || !b.hidden)
        .map((b: any) => {
          const t = ts.find((x: any) => n(x.board_id) === n(b.id));
          return { id: n(b.id), name: b.name, descr: b.descr, sort: n(b.sort), hidden: b.hidden, threads: t ? n(t.c) : 0, lastAt: t ? ms(t.m) : null };
        });
    },
    async board(id: number): Promise<Board | null> {
      return (await this.boards(true)).find((b) => b.id === id) ?? null;
    },
    async saveBoard(b: { id?: number; name: string; descr: string; sort: number; hidden: boolean }): Promise<void> {
      if (b.id) await db.query(`update tl_boards set name = $2, descr = $3, sort = $4, hidden = $5 where id = $1`, [b.id, b.name, b.descr, b.sort, b.hidden]);
      else await db.query(`insert into tl_boards (name, descr, sort, hidden) values ($1, $2, $3, $4)`, [b.name, b.descr, b.sort, b.hidden]);
    },
    async threads(boardId: number, limit = 50, offset = 0, tag = ""): Promise<Thread[]> {
      const { rows } = tag
        ? await db.query(`select * from tl_threads where board_id = $1 and deleted = false and tag = $4 order by pinned desc, last_at desc limit $2 offset $3`, [boardId, limit, offset, tag])
        : await db.query(`select * from tl_threads where board_id = $1 and deleted = false order by pinned desc, last_at desc limit $2 offset $3`, [boardId, limit, offset]);
      return rows.map(toThread);
    },
    /** 所有看板最新的主題（後台社群發文挑文章用）。 */
    async recentThreads(limit = 40): Promise<Thread[]> {
      const { rows } = await db.query(`select * from tl_threads where deleted = false order by created_at desc limit $1`, [limit]);
      return rows.map(toThread);
    },
    async thread(id: number): Promise<Thread | null> {
      const { rows } = await db.query(`select * from tl_threads where id = $1`, [id]);
      return rows[0] ? toThread(rows[0]) : null;
    },
    async posts(threadId: number): Promise<Post[]> {
      const { rows } = await db.query(`select * from tl_posts where thread_id = $1 order by id`, [threadId]);
      return rows.map(toPost);
    },
    async post(id: number): Promise<Post | null> {
      const { rows } = await db.query(`select * from tl_posts where id = $1`, [id]);
      return rows[0] ? toPost(rows[0]) : null;
    },
    async createThread(boardId: number, title: string, uid: string, author: string, body: string, now: number, tag = ""): Promise<number> {
      const t = new Date(now);
      const { rows } = await db.query(`insert into tl_threads (board_id, title, uid, author, created_at, last_at, last_author, tag) values ($1, $2, $3, $4, $5, $5, $4, $6) returning id`, [boardId, title, uid, author, t, tag]);
      const id = n(rows[0].id);
      await db.query(`insert into tl_posts (thread_id, uid, author, body, created_at) values ($1, $2, $3, $4, $5)`, [id, uid, author, body, t]);
      return id;
    },
    async reply(threadId: number, uid: string, author: string, body: string, now: number): Promise<number> {
      const t = new Date(now);
      const { rows } = await db.query(`insert into tl_posts (thread_id, uid, author, body, created_at) values ($1, $2, $3, $4, $5) returning id`, [threadId, uid, author, body, t]);
      await db.query(`update tl_threads set last_at = $2, last_author = $3, replies = replies + 1 where id = $1`, [threadId, t, author]);
      return n(rows[0].id);
    },
    /** 這個帳號在 since 之後發了幾篇（主題＋回覆）。 */
    async postCount(uid: string, since: number): Promise<number> {
      const { rows } = await db.query(`select count(*)::int as c from tl_posts where uid = $1 and created_at >= $2`, [uid, new Date(since)]);
      return n(rows[0].c);
    },
    async lastBodies(uid: string, since: number): Promise<string[]> {
      const { rows } = await db.query(`select body from tl_posts where uid = $1 and created_at >= $2`, [uid, new Date(since)]);
      return rows.map((r: any) => r.body);
    },
    /** 按讚；已經按過就收回。回傳按完之後的讚數與自己有沒有讚。 */
    async toggleLike(postId: number, uid: string, now: number): Promise<{ likes: number; liked: boolean }> {
      const had = (await db.query(`select 1 from tl_likes where post_id = $1 and uid = $2`, [postId, uid])).rows.length > 0;
      if (had) {
        await db.query(`delete from tl_likes where post_id = $1 and uid = $2`, [postId, uid]);
        await db.query(`update tl_posts set likes = likes - 1 where id = $1`, [postId]);
      } else {
        await db.query(`insert into tl_likes (post_id, uid, created_at) values ($1, $2, $3)`, [postId, uid, new Date(now)]);
        await db.query(`update tl_posts set likes = likes + 1 where id = $1`, [postId]);
      }
      const p = await this.post(postId);
      return { likes: p?.likes ?? 0, liked: !had };
    },
    async likedIn(threadId: number, uid: string): Promise<number[]> {
      const { rows } = await db.query(`select l.post_id from tl_likes l join tl_posts p on p.id = l.post_id where p.thread_id = $1 and l.uid = $2`, [threadId, uid]);
      return rows.map((r: any) => n(r.post_id));
    },
    async deletePost(id: number): Promise<void> {
      await db.query(`update tl_posts set deleted = true where id = $1`, [id]);
    },
    async setThread(id: number, patch: { pinned?: boolean; locked?: boolean; deleted?: boolean; tag?: string }): Promise<void> {
      for (const k of ["pinned", "locked", "deleted", "tag"] as const) if (patch[k] !== undefined) await db.query(`update tl_threads set ${k} = $2 where id = $1`, [id, patch[k]]);
    },
    async mute(uid: string): Promise<Mute | null> {
      const { rows } = await db.query(`select * from tl_mutes where uid = $1`, [uid]);
      return rows[0] ? { uid: rows[0].uid, until: ms(rows[0].until), reason: rows[0].reason } : null;
    },
    async setMute(uid: string, until: number | null, reason: string, by: string, now: number): Promise<void> {
      await db.query(`delete from tl_mutes where uid = $1`, [uid]);
      await db.query(`insert into tl_mutes (uid, until, reason, muted_by, created_at) values ($1, $2, $3, $4, $5)`, [uid, until == null ? null : new Date(until), reason, by, new Date(now)]);
    },
    async unmute(uid: string): Promise<void> {
      await db.query(`delete from tl_mutes where uid = $1`, [uid]);
    },
    async recentPosts(limit = 100): Promise<Post[]> {
      const { rows } = await db.query(`select * from tl_posts order by id desc limit $1`, [limit]);
      return rows.map(toPost);
    },

    // ── 社群發文 ──
    async addSocial(x: Omit<SocialPost, "id" | "createdAt">, now: number): Promise<SocialPost> {
      const { rows } = await db.query(
        `insert into tl_social (thread_id, channel, message, link, ext_id, url, status, error, by_who, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning *`,
        [x.threadId, x.channel, x.message, x.link, x.extId, x.url, x.status, x.error, x.by, new Date(now)],
      );
      return toSocial(rows[0]);
    },
    async socialPosts(threadId?: number, limit = 100): Promise<SocialPost[]> {
      const { rows } = threadId
        ? await db.query(`select * from tl_social where thread_id = $1 order by id desc limit $2`, [threadId, limit])
        : await db.query(`select * from tl_social order by id desc limit $1`, [limit]);
      return rows.map(toSocial);
    },
    /** IG 用的圖（JPEG，base64）。存進資料庫，由 /social/img/<編號>.jpg 公開給 IG 抓。 */
    async addImage(b64: string, now: number): Promise<number> {
      const { rows } = await db.query(`insert into tl_social_img (data, created_at) values ($1, $2) returning id`, [b64, new Date(now)]);
      return n(rows[0].id);
    },
    async image(id: number): Promise<string | null> {
      const { rows } = await db.query(`select data from tl_social_img where id = $1`, [id]);
      return rows[0]?.data ?? null;
    },

    // ── 系統紀錄 ──
    async log(e: Omit<LogEntry, "id" | "at">, now: number): Promise<void> {
      await db.query(`insert into tl_logs (at, via, actor, action, status, detail) values ($1, $2, $3, $4, $5, $6)`, [new Date(now), e.via, e.actor, e.action, e.status, e.detail]);
    },
    async logs(f: { via?: string; q?: string; before?: number; limit?: number } = {}): Promise<LogEntry[]> {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.via) where.push(`via = $${args.push(f.via)}`);
      if (f.q) where.push(`(lower(actor) like $${args.push(`%${f.q.toLowerCase()}%`)} or lower(action) like $${args.length} or lower(detail) like $${args.length})`);
      if (f.before) where.push(`id < $${args.push(f.before)}`);
      const lim = Math.min(500, Math.max(1, f.limit ?? 100));
      const { rows } = await db.query(`select * from tl_logs ${where.length ? `where ${where.join(" and ")}` : ""} order by id desc limit ${lim}`, args);
      return rows.map(toLog);
    },

    // ── 原著小說 ──
    async works(includeDraft = false): Promise<Work[]> {
      const { rows } = await db.query(`select * from tl_works order by sort, id`);
      return rows.map(toWork).filter((w: Work) => includeDraft || w.published);
    },
    async work(slug: string): Promise<Work | null> {
      const { rows } = await db.query(`select * from tl_works where slug = $1`, [slug]);
      return rows[0] ? toWork(rows[0]) : null;
    },
    async saveWork(w: { slug: string; title: string; author: string; intro: string; sort: number; published: boolean }): Promise<Work> {
      const old = await this.work(w.slug);
      if (old) await db.query(`update tl_works set title = $2, author = $3, intro = $4, sort = $5, published = $6 where slug = $1`, [w.slug, w.title, w.author, w.intro, w.sort, w.published]);
      else await db.query(`insert into tl_works (slug, title, author, intro, sort, published) values ($1, $2, $3, $4, $5, $6)`, [w.slug, w.title, w.author, w.intro, w.sort, w.published]);
      return (await this.work(w.slug))!;
    },
    async chapters(workId: number, includeDraft = false): Promise<ChapterMeta[]> {
      const { rows } = await db.query(`select id, work_id, no, title, published, created_at, updated_at from tl_chapters where work_id = $1 order by no`, [workId]);
      return rows.map((r: any) => {
        const { body, ...meta } = toChapter(r);
        return meta;
      }).filter((c: ChapterMeta) => includeDraft || c.published);
    },
    async chapter(workId: number, no: number): Promise<Chapter | null> {
      const { rows } = await db.query(`select * from tl_chapters where work_id = $1 and no = $2`, [workId, no]);
      return rows[0] ? toChapter(rows[0]) : null;
    },
    async saveChapter(workId: number, no: number, title: string, body: string, published: boolean | undefined, now: number): Promise<Chapter> {
      const old = await this.chapter(workId, no);
      const t = new Date(now);
      if (old) await db.query(`update tl_chapters set title = $3, body = $4, published = $5, updated_at = $6 where work_id = $1 and no = $2`, [workId, no, title, body, published ?? old.published, t]);
      else await db.query(`insert into tl_chapters (work_id, no, title, body, published, created_at, updated_at) values ($1, $2, $3, $4, $5, $6, $6)`, [workId, no, title, body, published ?? false, t]);
      return (await this.chapter(workId, no))!;
    },
    async publishChapters(workId: number, nos: number[], published: boolean): Promise<void> {
      for (const no of nos) await db.query(`update tl_chapters set published = $3 where work_id = $1 and no = $2`, [workId, no, published]);
    },
    async deleteChapter(workId: number, no: number): Promise<void> {
      await db.query(`delete from tl_chapters where work_id = $1 and no = $2`, [workId, no]);
    },
  };
}
export type Store = ReturnType<typeof createStore>;
