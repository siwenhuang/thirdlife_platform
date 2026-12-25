import {CourtError} from "./games/court-career.ts";
import { BallError } from "./games/baseball.ts";
import { checkPlay, digest, nonce, playKey, ticket, tokenOK } from "./play.ts";
// 路由：頁面、靜態檔、API。
import type { IncomingMessage, ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import { createGunzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { readFile, stat } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import { extname, join, normalize } from "node:path";
import type { Store, Account } from "./store.ts";
import { gamePage } from "../survivor/index.ts";
import { replay } from "../survivor/sim.js";
import type { AuthResult } from "./auth.ts";
import type { LoreEntry } from "./lore.ts";
import { gamesIndex } from "./games/index-page.ts";
import { tabletopHtml } from "./games/tabletop-pages.ts";
import { httpGranter, httpTitles, type Granter, type TitleFetcher, type World } from "./worlds.ts";
import { page as pageWrap } from "./pages.ts";
import * as P from "./pages.ts";
import { BODY_MAX, DUP_WINDOW_MS, TITLE_MAX, checkNickname, checkText, floodCheck, muted, parseChapter } from "./rules.ts";
import { WORLD_TAGS, checkTag } from "./tags.ts";
import { FB_MAX, IG_MAX, THREADS_MAX, fbText, igCaption, socialTexts, threadLink, threadsIntent, threadsParts, type Source } from "./social.ts";
import { SocialError, type Publishers } from "./meta.ts";
import type { Channel, LogEntry } from "./store.ts";
import { AGENT_OPS } from "./agent.ts";
import { ImgError, RetryLater, type Images } from "./images/service.ts";
import type { ImgTask } from "./images/gcp.ts";

export interface Deps {
  store: Store;
  auth: (header: string | undefined) => Promise<AuthResult>;
  site: P.SiteConfig;
  adminEmails: string[];
  novelKey: string;
  publicDir: string;
  homeHtml: string;
  /** 更新說明（content/updates.md，第一行 # 標題）；沒有就顯示「整理中」。 */
  updates?: string;
  lore: LoreEntry[];
  /** 可以跨網域讀帳號層 API 的來源（各世界官網）。 */
  corsOrigins: RegExp;
  /** 開放申請的遊戲，與放行時呼叫遊戲開通 API 的函式（測試可換掉）。 */
  worlds?: World[];
  grant?: Granter;
  titles?: TitleFetcher;
  /** 直接發文到 FB、Threads、IG 的工具；沒設的平台是複製模式。 */
  publishers?: Publishers;
  /** AI 代理的金鑰（AGENT_API_KEY）；空字串＝不開。 */
  agentKey?: string;
  /** AI 代理在討論區發文時用誰的帳號（平台帳號的 Email）。 */
  agentAs?: string;
  /** 產圖（核心 platform/IMAGE_GEN.md）；沒設就關掉 img-* 操作。 */
  images?: Images;
  /** 驗 Cloud Tasks 回呼 /api/tasks/img 的權杖（OIDC）；沒設＝不收回呼（本機用同程序佇列）。 */
  taskAuth?: (header: string | undefined) => Promise<boolean>;
  now?: () => number;
}

/** 每個請求是誰、從哪裡來、送了什麼：寫系統紀錄用。 */
interface Ctx {
  via: LogEntry["via"];
  actor: string;
  body?: unknown;
  error?: string;
}

/** 系統紀錄裡的內容：長字串截短，圖只記大小，整筆最多 4000 字。 */
export function summarize(body: unknown): string {
  if (body === undefined) return "";
  const s = JSON.stringify(body, (k, v) => {
    if (k === "data" && typeof v === "string") return `[圖 ${Math.round((v.length * 3) / 4 / 1024)} KB]`;
    if (typeof v === "string" && v.length > 300) return `${v.slice(0, 300)}…（共 ${[...v].length} 字）`;
    return v;
  });
  return s.length > 4000 ? s.slice(0, 4000) + "…" : s;
}

const TYPES: Record<string, string> = {
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".ico": "image/x-icon",
};

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const THREADS_PER_PAGE = 30;

export function createHandler(d: Deps) {
  const now = d.now ?? (() => Date.now());
  const s = d.store;
  const worlds = d.worlds ?? [];
  const grant = d.grant ?? httpGranter;
  const fetchTitles = d.titles ?? httpTitles;
  /** 只留下開放中的遊戲代號、去重。 */
  const cleanGames = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).map(String))].filter((g) => worlds.some((w) => w.id === g));
  const ctxs = new WeakMap<IncomingMessage, Ctx>();
  const ctx = (req: IncomingMessage) => {
    let c = ctxs.get(req);
    if (!c) ctxs.set(req, (c = { via: "web", actor: "" }));
    return c;
  };

  async function readJson(req: IncomingMessage, max = 1_000_000, privateBody = false): Promise<any> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      size += (c as Buffer).length;
      if (size > max) throw new HttpError(413, "內容太大");
      chunks.push(c as Buffer);
    }
    if (!size) return {};
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!privateBody) ctx(req).body = body;
      return body;
    } catch {
      throw new HttpError(400, "格式不對");
    }
  }

  function send(res: ServerResponse, status: number, body: string | Buffer, type: string, extra: Record<string, string> = {}) {
    res.writeHead(status, { "content-type": type, "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", ...extra });
    res.end(body);
  }
  const json = (res: ServerResponse, status: number, data: unknown, extra: Record<string, string> = {}) => send(res, status, JSON.stringify(data), "application/json; charset=utf-8", { "cache-control": "no-store", ...extra });
  const html = (res: ServerResponse, status: number, o: Parameters<typeof P.layout>[1], main: string) => send(res, status, P.layout(d.site, o, main), "text/html; charset=utf-8", { "cache-control": "no-cache" });

  async function who(req: IncomingMessage) {
    const r = await d.auth(req.headers.authorization);
    if (!r.ok) throw new HttpError(r.status, r.reason);
    ctx(req).actor = r.email || r.uid;
    return r;
  }
  const isAdmin = (email: string) => !!email && d.adminEmails.includes(email.toLowerCase());
  async function admin(req: IncomingMessage) {
    const w = await who(req);
    if (!isAdmin(w.email)) throw new HttpError(403, "沒有後台權限");
    ctx(req).via = "admin";
    return w;
  }
  async function member(req: IncomingMessage): Promise<Account> {
    const w = await who(req);
    const a = await s.account(w.uid);
    if (!a) throw new HttpError(403, "請先到帳號頁取一個暱稱");
    if (a.banned) throw new HttpError(403, `帳號已停用：${a.banReason || "違反使用規則"}`);
    return a;
  }

  async function serveStatic(res: ServerResponse, urlPath: string): Promise<boolean> {
    const clean = normalize(decodeURIComponent(urlPath)).replace(/^([/\\])+/, "");
    if (clean.startsWith("..")) return false;
    const file = join(d.publicDir, clean);
    try {
      if (!(await stat(file)).isFile()) return false;
    } catch {
      return false;
    }
    const ext = extname(file);
    send(res, 200, await readFile(file), TYPES[ext] || "application/octet-stream", { "cache-control": ext === ".html" ? "public, no-cache" : ext === ".js" || ext === ".css" ? "public, max-age=300" : "public, max-age=86400" });
    return true;
  }

  /** 討論區發新主題（一般會員、管理員、AI 代理共用）。 */
  async function newThread(a: Account, b: any): Promise<number> {
    const board = await s.board(Number(b.board));
    if (!board || board.hidden) throw new HttpError(404, "看板不存在");
    if (board.name === "公告" && !isAdmin(a.email)) throw new HttpError(403, "公告板只有管理員能發文");
    const title = checkText(b.title, TITLE_MAX, "標題");
    if (!title.ok) throw new HttpError(400, title.reason);
    const body = checkText(b.body, BODY_MAX, "內容");
    if (!body.ok) throw new HttpError(400, body.reason);
    const tag = checkTag(b.tag);
    if (!tag.ok) throw new HttpError(400, tag.reason);
    await forumPost(a, body.value);
    return s.createThread(board.id, title.value, a.uid, a.nickname, body.value, now(), tag.value);
  }
  async function newReply(a: Account, b: any): Promise<number> {
    const t = await s.thread(Number(b.thread));
    if (!t || t.deleted) throw new HttpError(404, "文章不存在");
    if (t.locked) throw new HttpError(403, "這篇已鎖定");
    const body = checkText(b.body, BODY_MAX, "內容");
    if (!body.ok) throw new HttpError(400, body.reason);
    await forumPost(a, body.value);
    return s.reply(t.id, a.uid, a.nickname, body.value, now());
  }

  // ── 社群發文：先發在討論區，再從這裡發到 FB、Threads、IG ──
  async function sourceOf(threadId: unknown): Promise<Source> {
    const t = await s.thread(Number(threadId));
    if (!t || t.deleted) throw new HttpError(404, "文章不存在");
    const first = (await s.posts(t.id))[0];
    const board = await s.board(t.boardId);
    return { id: t.id, title: t.title, body: first && !first.deleted ? first.body : "", board: board?.name ?? "討論區", tag: t.tag };
  }
  const modes = () => ({ fb: d.publishers?.fb ? "api" : "copy", threads: d.publishers?.threads ? "api" : "copy", ig: d.publishers?.ig ? "api" : "copy" });
  const cleanMsg = (x: unknown, max: number) => {
    const v = String(x ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim();
    return v && [...v].length <= max ? v : null;
  };
  async function socialSend(by: string, b: any) {
    const src = await sourceOf(b.thread);
    const channel = String(b.channel) as Channel;
    if (!["fb", "threads", "ig"].includes(channel)) throw new HttpError(400, "平台只能是 fb、threads、ig");
    const mode = b.mode === "copy" || b.mode === "draft" ? b.mode : "api";
    const link = threadLink(src, d.site.origin);
    let message: string;
    let parts: string[] = [];
    let imageUrl: string | null = null;
    if (channel === "threads") {
      parts = Array.isArray(b.parts) ? b.parts.map((x: unknown) => cleanMsg(x, THREADS_MAX)) : threadsParts(src, d.site.origin).parts;
      if (!parts.length || parts.some((x) => !x)) throw new HttpError(400, `Threads 每則不能空白、最多 ${THREADS_MAX} 字`);
      message = parts.join("\n\n——\n\n");
    } else {
      const m = b.message === undefined ? (channel === "fb" ? fbText(src, d.site.origin).message : igCaption(src, d.site.origin)) : cleanMsg(b.message, channel === "fb" ? FB_MAX : IG_MAX);
      if (!m) throw new HttpError(400, `內容不能空白、最多 ${channel === "fb" ? FB_MAX : IG_MAX} 字`);
      message = m;
    }
    if (mode !== "copy") {
      // 圖：IG 一定要；FB、Threads 有給才帶（FB 草稿不帶圖）
      if (b.image != null && Number.isInteger(Number(b.image)) && (await s.image(Number(b.image)))) imageUrl = `${d.site.origin}/social/img/${Number(b.image)}.jpg`;
      else if (typeof b.imageUrl === "string" && /^https:\/\/\S+$/.test(b.imageUrl)) imageUrl = b.imageUrl;
      else if (b.image != null || b.imageUrl != null) throw new HttpError(400, "找不到這張圖：image 要是 social-image 回的編號，imageUrl 要是公開的 https 網址");
      else if (channel === "ig" && d.publishers?.ig) throw new HttpError(400, "IG 一定要有圖：先上傳文字卡（social-image）再帶 image，或帶 imageUrl（公開的 https JPEG）");
    }
    const base = { threadId: src.id, channel, message, link, by };
    const pub = d.publishers?.[channel];
    if (mode === "copy" || !pub) {
      const item = await s.addSocial({ ...base, extId: null, url: null, status: "copied", error: "" }, now());
      return { item, mode: "copy", intent: channel === "threads" ? threadsIntent(parts[0], link) : null };
    }
    try {
      let r: { id: string; url: string | null; error?: string | null };
      if (channel === "fb") r = await d.publishers!.fb!.publish(message, link, mode === "draft", imageUrl);
      else if (channel === "threads") r = await d.publishers!.threads!.publish(parts, link, imageUrl, typeof b.replyTo === "string" && /^\d+$/.test(b.replyTo) ? b.replyTo : null);
      else r = await d.publishers!.ig!.publish(imageUrl!, message);
      const status = r.error ? "partial" : mode === "draft" ? "draft" : "published";
      const item = await s.addSocial({ ...base, extId: r.id, url: r.url, status, error: r.error ?? "" }, now());
      return { item, mode: "api" };
    } catch (e) {
      const reason = e instanceof SocialError ? e.message : "發文時出錯了";
      if (!(e instanceof SocialError)) console.error(e);
      await s.addSocial({ ...base, extId: null, url: null, status: "failed", error: reason }, now());
      throw new HttpError(502, reason);
    }
  }

  async function forumPost(a: Account, body: string) {
    const m = await s.mute(a.uid);
    if (muted(m, now())) throw new HttpError(403, `你目前被禁言${m?.reason ? `：${m.reason}` : ""}`);
    const t = now();
    const startOfDay = t - ((t + 8 * 3600_000) % 86400_000); // 台灣時間的今天
    const why = floodCheck(await s.postCount(a.uid, startOfDay), await s.lastBodies(a.uid, t - DUP_WINDOW_MS), body);
    if (why) throw new HttpError(429, why);
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string, url: URL) {
    const m = req.method ?? "GET";

    if (path === "/api/rpg/play/challenge" && m === "POST") {
      if (!playKey()) throw new HttpError(503,"尚未設定 Google Play 授權公鑰");
      const id = ticket(), challenge = nonce();
      await s.playChallenge(digest(id),challenge,now());
      return json(res,200,{id,nonce:challenge});
    }
    if (path === "/api/rpg/play/verify" && m === "POST") {
      const b = await readJson(req,16384,true);
      const proof = checkPlay(b?.data,b?.signature,now());
      const claim = b?.link===true && proof?.owned ? ticket() : null;
      if (!proof || !tokenOK(b?.id) || !await s.playProof(digest(b.id),proof,claim && digest(claim),now()))
        throw new HttpError(403,"授權無效或已過期，請重新驗證");
      return json(res,200,{owned:proof.owned,claim});
    }
    if ((path === "/api/rpg/play/bind" && m==="POST") || (path === "/api/rpg/play/status" && m==="GET")) {
      const w = await who(req);
      if (!w.google || !w.email) throw new HttpError(403,"請使用 Google 帳號登入");
      const a = await s.account(w.uid);
      if (a?.banned) throw new HttpError(403,"帳號已停用");
      if (m==="POST") {
        const body = await readJson(req,1024,true);
        if (body?.email !== w.email) throw new HttpError(409,"登入帳號已變更，請重新整理後確認");
        const claim = body?.claim;
        if (!tokenOK(claim) || !await s.playBind(w.uid,digest(claim),now()))
          throw new HttpError(409,"連結已使用、過期或授權已綁定其他帳號。請回 Android 版重新驗證。");
      }
      return json(res,200,{email:w.email,owned:await s.playOwned(w.uid,now())});
    }
    if (path === "/api/basketball/rank") {
      const a=await member(req);
      if(m==="GET")return json(res,200,await s.courtRank.summary(a.uid));
      if(m!=="POST")throw new HttpError(405,"不支援的操作");
      if(!req.headers["content-type"]?.startsWith("application/json"))throw new HttpError(415,"需要 JSON");
      const b=await readJson(req,512,true);
      if(b?.owner!==a.uid)throw new HttpError(403,"登入帳號已變更");
      try{return json(res,200,await s.courtRank.queue(a.uid,b.action,b.rev,now()))}
      catch(err){if(err instanceof CourtError)throw new HttpError(err.status,err.message);throw err}
    }
    if (path === "/api/basketball/config" && m === "GET") return json(res,200,d.site.client);
    if (path === "/api/basketball/profile") {
      if(m!=="GET" && m!=="POST") throw new HttpError(405,"不支援的操作");
      const a=await member(req);
      if(m==="GET") return json(res,200,await s.courtCareer.load(a.uid,a.nickname));
      if(!req.headers["content-type"]?.startsWith("application/json")) throw new HttpError(415,"需要 JSON");
      const b=await readJson(req,4096,true);
      try { return json(res,200,await s.courtCareer.save(a.uid,b,now())); }
      catch(err){ if(err instanceof CourtError)throw new HttpError(err.status,err.message); throw err; }
    }
    if (path === "/api/baseball/config" && m === "GET")return json(res,200,d.site.client);
    if (path === "/api/baseball/board" && m === "GET"){
      return json(res,200,{players:await s.ballCareer.leaderboard(url.searchParams.get("sort")??"rating")});
    }
    if(path==="/api/baseball/league"&&(m==="GET"||m==="POST")){
      if(m==="GET"&&!req.headers.authorization)return json(res,200,await s.ballLeague.load("",now()));
      const a=await member(req);
      try{
        if(m==="GET")return json(res,200,await s.ballLeague.load(a.uid,now()));
        const b=await readJson(req,4096,true);
        const result=await s.ballLeague.act(a.uid,b,now(),req.headers["x-ball-player"]);
        return json(res,200,result);
      }catch(err){
        if(err instanceof BallError)throw new HttpError(err.status,err.message);
        throw err;
      }
    }
    if (path === "/api/baseball/profile" && (m==="GET"||m==="POST")){
      const a=await member(req);
      if(m==="GET")return json(res,200,{...await s.ballCareer.load(a.uid,a.nickname),quality:await s.ballLeague.quality(a.uid)});
      const b=await readJson(req,8192,true);
      try{return json(res,200,await s.ballCareer.save(a.uid,b,now()))}
      catch(err){
        if(err instanceof BallError)throw new HttpError(err.status,err.message);
        throw err;
      }
    }
    if (path === "/api/baseball/room" && m === "POST") {
      if (!req.headers["content-type"]?.startsWith("application/json")) throw new HttpError(415, "需要 JSON");
      const b=await readJson(req, 2048, true);
      try {
        const uid=req.headers.authorization?(await member(req)).uid:undefined;
        const quality=uid&&b?.card?await s.ballLeague.quality(uid):undefined;
        const result=await s.baseball(req.headers["x-ball-player"],b,now,uid,quality);
        return json(res,200,result);
      } catch (err) {
        if(err instanceof BallError)throw new HttpError(err.status,err.message);
        throw err;
      }
    }
    if (path === "/api/survivor" && (m === "GET" || m === "POST")) {
      const a = await member(req);
      const day = Math.floor((now() + 8 * 3600_000) / 86400_000);
      if (m === "GET") return json(res, 200, { day, nickname: a.nickname });
      const b = await readJson(req, 32000);
      ctx(req).body = { day: b?.day, weapon: b?.weapon };
      if (b?.day !== day && b?.day !== day - 1) throw new HttpError(400, "挑戰已過期");
      const result = replay(b.day, b.weapon, b.moves);
      if (!result) throw new HttpError(400, "無法重現這場戰鬥");
      return json(res, 200, result);
    }
    // ── 帳號 ──
    if (path === "/api/me" && m === "GET") {
      const w = await who(req);
      const a = await s.account(w.uid);
      if (a) await s.touch(w.uid, w.email, now());
      return json(res, 200, { account: a, admin: isAdmin(w.email), googleName: w.name });
    }
    if (path === "/api/me" && m === "POST") {
      const w = await who(req);
      const b = await readJson(req);
      const nick = checkNickname(b.nickname, isAdmin(w.email));
      if (!nick.ok) throw new HttpError(400, nick.reason);
      if (await s.nicknameTaken(nick.value, w.uid)) throw new HttpError(409, "這個暱稱已經有人用了");
      const a = await s.account(w.uid);
      const games = cleanGames(b.games);
      if (!a) {
        const created = await s.createAccount(w.uid, w.email, nick.value, now());
        await s.requestGames(w.uid, games, now());
        return json(res, 200, { account: created });
      }
      if (a.banned) throw new HttpError(403, "帳號已停用");
      await s.updateAccount(w.uid, { nickname: nick.value });
      return json(res, 200, { account: await s.account(w.uid) });
    }
    // 遊戲權限：列出開放的遊戲與自己的申請；已註冊的人之後再補申請
    if (path === "/api/me/games" && m === "GET") {
      const w = await who(req);
      return json(res, 200, { worlds: worlds.map((x) => ({ id: x.id, name: x.name })), requests: await s.gameRequests(w.uid) });
    }
    if (path === "/api/me/games" && m === "POST") {
      const a = await member(req);
      const games = cleanGames((await readJson(req)).games);
      if (!games.length) throw new HttpError(400, "請選擇要申請的遊戲");
      await s.requestGames(a.uid, games, now());
      return json(res, 200, { requests: await s.gameRequests(a.uid) });
    }
    // 給各世界官網與遊戲拉帳號層資料（核心 platform/CONCEPT.md：平台只記錄帳號層）
    if (path === "/api/v1/account") {
      const origin = String(req.headers.origin ?? "");
      const cors: Record<string, string> = d.corsOrigins.test(origin) ? { "access-control-allow-origin": origin, "access-control-allow-headers": "authorization", "access-control-allow-methods": "GET", vary: "origin" } : {};
      if (m === "OPTIONS") return send(res, 204, "", "text/plain", cors);
      const w = await who(req);
      const a = await s.account(w.uid);
      if (!a) return json(res, 404, { error: "還沒在平台註冊", register: `${d.site.origin}/account` }, cors);
      return json(res, 200, { uid: a.uid, nickname: a.nickname, avatar: a.avatar, titles: a.titles, createdAt: a.createdAt, banned: a.banned }, cors);
    }

    // ── 討論區 ──
    if (path === "/api/forum/thread" && m === "POST") {
      const a = await member(req);
      return json(res, 200, { id: await newThread(a, await readJson(req)) });
    }
    if (path === "/api/forum/reply" && m === "POST") {
      const a = await member(req);
      return json(res, 200, { id: await newReply(a, await readJson(req)) });
    }
    if (path === "/api/forum/like" && m === "POST") {
      const a = await member(req);
      const b = await readJson(req);
      const p = await s.post(Number(b.post));
      if (!p || p.deleted) throw new HttpError(404, "這則不存在");
      if (p.uid === a.uid) throw new HttpError(400, "不能幫自己按讚");
      return json(res, 200, await s.toggleLike(p.id, a.uid, now()));
    }
    if (path === "/api/forum/liked" && m === "GET") {
      const w = await who(req);
      return json(res, 200, { ids: await s.likedIn(Number(url.searchParams.get("thread")), w.uid) });
    }

    // ── 產圖佇列的回呼（Cloud Tasks 帶 OIDC 權杖）：一張圖或一次審圖。暫時的錯誤回 503 讓 Cloud Tasks 重試 ──
    if (path === "/api/tasks/img" && m === "POST") {
      if (!d.images || !d.taskAuth || !(await d.taskAuth(req.headers.authorization))) throw new HttpError(401, "不是佇列的回呼");
      const t = (await readJson(req)) as ImgTask;
      const attempt = Number(req.headers["x-cloudtasks-taskretrycount"]) || 0;
      try {
        await d.images.runTask(t, attempt);
      } catch (e) {
        if (e instanceof RetryLater) return json(res, 503, { error: e.message });
        throw e;
      }
      return json(res, 200, { ok: true });
    }

    // ── 小說送稿腳本（tools/novel_send.py）──
    if (path.startsWith("/api/novel/")) {
      if (!d.novelKey) throw new HttpError(404, "小說 API 沒有開");
      ctx(req).via = "script";
      ctx(req).actor = "novel_send";
      if (!keyOk(req.headers["x-novel-key"], d.novelKey)) throw new HttpError(401, "小說金鑰不對");
      return novelApi(req, res, path.slice("/api/novel/".length), url, "script");
    }

    // ── AI 代理（核心 platform/AGENT_API.md）：金鑰等同後台權限，每一次呼叫都寫系統紀錄 ──
    if (path.startsWith("/api/agent/")) {
      const c = ctx(req);
      c.via = "agent";
      c.actor = `agent:${String(req.headers["x-agent-name"] ?? "ai").replace(/[^\w.-]/g, "").slice(0, 30) || "ai"}`;
      if (!d.agentKey) throw new HttpError(404, "AI 代理 API 沒有開");
      if (!keyOk(req.headers["x-agent-key"], d.agentKey)) throw new HttpError(401, "AI 代理金鑰不對");
      return agentApi(req, res, path.slice("/api/agent/".length), url, c.actor);
    }

    // ── 後台 ──
    if (path.startsWith("/api/admin/")) {
      const w = await admin(req);
      return adminApi(req, res, path.slice("/api/admin/".length), url, w.email);
    }
    throw new HttpError(404, "沒有這個 API");
  }

  function keyOk(got: unknown, want: string): boolean {
    const a = Buffer.from(String(got ?? ""));
    const b = Buffer.from(want);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** AI 代理：先處理只有代理用得到的（查詢、用指定帳號發文），其餘和後台同一套。 */
  async function agentApi(req: IncomingMessage, res: ServerResponse, op: string, url: URL, by: string) {
    const m = req.method ?? "GET";
    const q = url.searchParams;
    if (m === "GET") {
      if (op === "help") return json(res, 200, { ops: AGENT_OPS, tags: WORLD_TAGS.map((t) => ({ key: t.key, name: t.name })), social: modes(), postAs: d.agentAs || null });
      if (op === "boards") return json(res, 200, { boards: await s.boards(true) });
      if (op === "threads") {
        const board = Number(q.get("board"));
        const p = Math.max(1, Number(q.get("p")) || 1);
        const list = board ? await s.threads(board, THREADS_PER_PAGE, (p - 1) * THREADS_PER_PAGE, q.get("tag") ?? "") : await s.recentThreads(THREADS_PER_PAGE);
        return json(res, 200, { threads: list });
      }
      if (op === "thread") {
        const t = await s.thread(Number(q.get("id")));
        if (!t) throw new HttpError(404, "文章不存在");
        return json(res, 200, { thread: t, posts: await s.posts(t.id), social: await s.socialPosts(t.id) });
      }
      if (op === "accounts") {
        const kw = (q.get("q") ?? "").toLowerCase();
        return json(res, 200, { accounts: (await s.accounts(1000)).filter((a) => !kw || `${a.nickname} ${a.email} ${a.uid}`.toLowerCase().includes(kw)).slice(0, 200) });
      }
    }
    if (m === "POST" && (op === "forum-thread" || op === "forum-reply")) {
      const a = await s.accountByEmail(d.agentAs ?? "");
      if (!a) throw new HttpError(400, "AGENT_AS 指定的帳號還沒在平台註冊，AI 代理不能發文");
      const b = await readJson(req);
      return json(res, 200, { id: op === "forum-thread" ? await newThread(a, b) : await newReply(a, b), as: a.nickname });
    }
    return adminApi(req, res, op, url, by);
  }

  async function workOf(slug: unknown) {
    const w = await s.work(String(slug ?? ""));
    if (!w) throw new HttpError(404, "沒有這部作品");
    return w;
  }

  async function novelApi(req: IncomingMessage, res: ServerResponse, op: string, url: URL, _by: string) {
    if (op === "list" && req.method === "GET") {
      const w = await workOf(url.searchParams.get("work"));
      return json(res, 200, { work: w, chapters: await s.chapters(w.id, true) });
    }
    const b = await readJson(req);
    if (op === "work") {
      const slug = String(b.slug ?? "");
      if (!/^[a-z0-9-]{1,40}$/.test(slug)) throw new HttpError(400, "代號只能用小寫英數字和 -");
      const old = await s.work(slug);
      const w = await s.saveWork({ slug, title: String(b.title ?? old?.title ?? slug).slice(0, 60), author: String(b.author ?? old?.author ?? "席溫").slice(0, 30), intro: String(b.intro ?? old?.intro ?? "").slice(0, 2000), sort: Number(b.sort ?? old?.sort ?? 0), published: b.published ?? old?.published ?? false });
      return json(res, 200, { work: w });
    }
    if (op === "chapter") {
      const w = await workOf(b.work);
      const parsed = typeof b.src === "string" ? parseChapter(b.src) : { no: null, title: "", body: String(b.body ?? "") };
      const no = Number(b.no ?? parsed.no);
      const title = String(b.title ?? parsed.title).trim();
      const body = typeof b.src === "string" ? parsed.body : String(b.body ?? "");
      if (!Number.isInteger(no) || no < 0 || no > 9999) throw new HttpError(400, "章號不對（原稿裡找不到「## 第N章」時要另外給 no）");
      if (!title) throw new HttpError(400, "章名是空的");
      if (!body.trim()) throw new HttpError(400, "正文是空的");
      if (body.length > 60000) throw new HttpError(400, "一章最多六萬字");
      const c = await s.saveChapter(w.id, no, title.slice(0, 60), body, typeof b.publish === "boolean" ? b.publish : undefined, now());
      return json(res, 200, { chapter: { no: c.no, title: c.title, published: c.published, chars: [...c.body].length } });
    }
    if (op === "publish") {
      const w = await workOf(b.work);
      const nos = (Array.isArray(b.nos) ? b.nos : [b.no]).map(Number).filter(Number.isInteger);
      await s.publishChapters(w.id, nos, !!b.published);
      return json(res, 200, { ok: true, nos });
    }
    throw new HttpError(404, "沒有這個操作");
  }

  /** 產圖：後台與 AI 代理共用（核心 platform/IMAGE_GEN.md）。圖檔網址照呼叫的人給（後台或代理）。 */
  async function imgApi(req: IncomingMessage, res: ServerResponse, op: string, url: URL, by: string) {
    const im = d.images;
    if (!im) throw new HttpError(404, "產圖沒有開");
    const q = url.searchParams;
    const base = ctx(req).via === "agent" ? "/api/agent" : "/api/admin";
    if (req.method === "GET") {
      if (op === "img-status") return json(res, 200, { ...im.enabled(), styles: await im.styles() });
      if (op === "img-batches") return json(res, 200, { batches: await im.list(q.get("project") ?? "") });
      if (op === "img-batch") {
        const r = await im.detail(q.get("id"));
        for (const j of r.jobs) for (const i of j.items as any[]) if (i.status === "done") i.url = { full: `${base}/img-file?id=${i.id}`, thumb: `${base}/img-file?id=${i.id}&size=thumb` };
        return json(res, 200, r);
      }
      if (op === "img-file") {
        const f = await im.file(q.get("id"), q.get("size") ?? "full");
        return send(res, 200, f.data, f.type, { "cache-control": "private, max-age=86400", "content-disposition": `inline; filename="${f.name}"` });
      }
      if (op === "img-decisions") return json(res, 200, await im.decisions(q.get("id")));
      if (op === "img-refs") return json(res, 200, { refs: await im.refs(q.get("project")) });
      if (op === "img-styles") return json(res, 200, { styles: await im.styles() });
      if (op === "img-ledger") {
        const o = { month: q.get("month") ?? "", project: q.get("project") ?? "" };
        if (q.get("format") === "csv") {
          const c = await im.ledgerCsv(o);
          return send(res, 200, c.csv, "text/csv; charset=utf-8", { "content-disposition": `attachment; filename="${c.name}"` });
        }
        return json(res, 200, await im.ledger(o));
      }
      throw new HttpError(404, "沒有這個操作");
    }
    if (op === "img-ref") {
      const b = await readJson(req, 12_000_000);
      return json(res, 200, await im.putRef(b.project, b.path, b.data));
    }
    const b = await readJson(req, 4_000_000);
    if (op === "img-batch") {
      const spec = b.spec ?? (Array.isArray(b.jobs) ? b : null);
      if (!spec) throw new HttpError(400, "要帶 spec（批次檔，和 ai-image-studio 的 jobs.json 同格式）");
      return json(res, 200, await im.createBatch(spec, { project: b.project, batch: b.batchName, review: typeof b.review === "boolean" ? b.review : undefined, autoPick: !!b.autoPick, maxRounds: b.maxRounds, by }));
    }
    if (op === "img-pick") return json(res, 200, await im.pick(b.batch, b, by));
    if (op === "img-retry") return json(res, 200, await im.retry(b.batch, b.job, b, by));
    if (op === "img-draft") return json(res, 200, await im.draft(b, by));
    if (op === "img-style") return json(res, 200, { style: await im.saveStyle(b) });
    if (op === "img-flags") {
      await im.setFlags(b.batch, b);
      return json(res, 200, { ok: true });
    }
    throw new HttpError(404, "沒有這個操作");
  }

  async function adminApi(req: IncomingMessage, res: ServerResponse, op: string, url: URL, by: string) {
    if (op.startsWith("img-")) {
      try {
        return await imgApi(req, res, op, url, by);
      } catch (e) {
        if (e instanceof ImgError) throw new HttpError(e.status, e.message);
        throw e;
      }
    }
    if (req.method === "GET") {
      if (op === "overview") {
        const works = await s.works(true);
        return json(res, 200, {
          accounts: await s.accounts(),
          boards: await s.boards(true),
          works: await Promise.all(works.map(async (w) => ({ ...w, chapters: await s.chapters(w.id, true) }))),
          posts: await s.recentPosts(60),
          worlds: worlds.map((x) => ({ id: x.id, name: x.name })),
          gameRequests: await s.gameRequests(),
        });
      }
      if (op === "chapter") {
        const w = await workOf(url.searchParams.get("work"));
        const c = await s.chapter(w.id, Number(url.searchParams.get("no")));
        if (!c) throw new HttpError(404, "沒有這一章");
        return json(res, 200, { chapter: c });
      }
      if (op === "novel-list") {
        const w = await workOf(url.searchParams.get("work"));
        return json(res, 200, { work: w, chapters: await s.chapters(w.id, true) });
      }
      if (op === "social-list") return json(res, 200, { modes: modes(), tags: WORLD_TAGS, threads: await s.recentThreads(40), boards: await s.boards(true), items: await s.socialPosts(undefined, 100) });
      if (op === "social") {
        const src = await sourceOf(url.searchParams.get("thread"));
        return json(res, 200, { modes: modes(), source: src, ...socialTexts(src, d.site.origin), items: await s.socialPosts(src.id) });
      }
      if (op === "logs") {
        const q = url.searchParams;
        return json(res, 200, { logs: await s.logs({ via: q.get("via") ?? undefined, q: q.get("q") ?? undefined, before: Number(q.get("before")) || undefined, limit: Number(q.get("limit")) || 100 }) });
      }
      throw new HttpError(404, "沒有這個操作");
    }
    if (op === "work" || op === "chapter" || op === "publish") return novelApi(req, res, op, url, by);
    if (op === "social-image") {
      const b = await readJson(req, 6_000_000);
      const data = String(b.data ?? "").replace(/^data:image\/jpeg;base64,/, "");
      if (!/^[A-Za-z0-9+/]+=*$/.test(data) || data.length < 100) throw new HttpError(400, "圖要是 JPEG 的 base64");
      const buf = Buffer.from(data, "base64");
      if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new HttpError(400, "IG 只收 JPEG");
      if (buf.length > 4_000_000) throw new HttpError(413, "圖最大 4 MB");
      const id = await s.addImage(data, now());
      return json(res, 200, { id, url: `${d.site.origin}/social/img/${id}.jpg` });
    }
    const b = await readJson(req);
    if (op === "social-send") return json(res, 200, await socialSend(by, b));
    if (op === "chapter-delete") {
      const w = await workOf(b.work);
      await s.deleteChapter(w.id, Number(b.no));
      return json(res, 200, { ok: true });
    }
    if (op === "board") {
      const name = String(b.name ?? "").trim().slice(0, 20);
      if (!name) throw new HttpError(400, "看板名稱是空的");
      await s.saveBoard({ id: b.id ? Number(b.id) : undefined, name, descr: String(b.descr ?? "").slice(0, 80), sort: Number(b.sort ?? 0), hidden: !!b.hidden });
      return json(res, 200, { ok: true });
    }
    if (op === "post-delete") {
      await s.deletePost(Number(b.id));
      return json(res, 200, { ok: true });
    }
    if (op === "thread") {
      const tag = b.tag === undefined ? undefined : checkTag(b.tag);
      if (tag && !tag.ok) throw new HttpError(400, tag.reason);
      await s.setThread(Number(b.id), { pinned: b.pinned, locked: b.locked, deleted: b.deleted, tag: tag?.value });
      return json(res, 200, { ok: true });
    }
    if (op === "mute") {
      const days = b.days == null ? null : Number(b.days);
      await s.setMute(String(b.uid), days == null ? null : now() + days * 86400_000, String(b.reason ?? "").slice(0, 100), by, now());
      return json(res, 200, { ok: true });
    }
    if (op === "unmute") {
      await s.unmute(String(b.uid));
      return json(res, 200, { ok: true });
    }
    // 一次放行：把這個人所有待放行（或上次失敗）的遊戲申請，逐一呼叫遊戲的開通 API
    if (op === "grant") {
      const a = await s.account(String(b.uid));
      if (!a) throw new HttpError(404, "找不到這個帳號");
      if (a.banned) throw new HttpError(400, "這個帳號已停用");
      const want = Array.isArray(b.games) ? cleanGames(b.games) : null;
      const todo = (await s.gameRequests(a.uid)).filter((r) => r.status !== "granted" && (!want || want.includes(r.game)));
      const results: { game: string; ok: boolean; reason?: string }[] = [];
      for (const r of todo) {
        const w = worlds.find((x) => x.id === r.game);
        const out = w ? await grant(w, { uid: a.uid, email: a.email, nickname: a.nickname }) : ({ ok: false, reason: "這個遊戲已經不開放申請" } as const);
        await s.setGameRequest(a.uid, r.game, out.ok ? "granted" : "failed", out.ok ? "" : out.reason, by, now());
        results.push({ game: r.game, ok: out.ok, ...(out.ok ? {} : { reason: out.reason }) });
      }
      return json(res, 200, { results });
    }
    if (op === "import-guanzhu") return json(res, 200, await s.importGuanzhu(now()));
    // 匯入稱號：逐一問各遊戲要送的稱號名單，加進帳號層（只加不減、可重複按）；一個遊戲失敗不影響另一個。
    if (op === "import-titles") {
      const results: { game: string; added: number; had: number; missing: number; error?: string }[] = [];
      for (const w of worlds) {
        const r = { game: w.id, added: 0, had: 0, missing: 0 } as (typeof results)[number];
        try {
          for (const x of await fetchTitles(w)) {
            const out = await s.addTitle(x.uid, x.title);
            if (out === "added") r.added++; else if (out === "had") r.had++; else r.missing++;
          }
        } catch (e: any) {
          r.error = String(e?.message ?? e).slice(0, 200);
        }
        results.push(r);
      }
      return json(res, 200, { results });
    }
    if (op === "ban") {
      await s.setBan(String(b.uid), !!b.banned, String(b.reason ?? "").slice(0, 100));
      return json(res, 200, { ok: true });
    }
    throw new HttpError(404, "沒有這個操作");
  }

  async function pages(req: IncomingMessage, res: ServerResponse, path: string, url: URL) {
    let mm: RegExpExecArray | null;
    if (path === "/") return html(res, 200, { title: "第三人生", path }, d.homeHtml);
    if (path === "/games") return html(res, 200, { title: "小遊戲", path, desc: "第三人生平台上讓人消遣的小遊戲：不用登入，不屬於任何一個世界。" }, gamesIndex());
    if (path === "/games/tabletop")
      return html(res, 200, { title: "一頁江湖：武俠桌遊", path, desc: "一顆 d20、紙筆就能玩的武俠桌遊：一頁規則加五個預製角色與一個單場劇本，可列印、可下載 PDF，2～5 人，一場 20～30 分鐘。" }, pageWrap(`<a href="/games">小遊戲</a> ／ 一頁江湖`, tabletopHtml("zh")));
    if (path === "/games/tabletop/en")
      return html(res, 200, { title: "One-Page Jianghu: a wuxia tabletop game", path, lang: "en", desc: "A free one-page wuxia tabletop game: one d20, pencil and paper, five ready-made characters and a one-shot scenario. Printable, with PDF downloads. 2 to 5 players, 20 to 30 minutes." }, pageWrap(`<a href="/games">小遊戲</a> ／ One-Page Jianghu`, tabletopHtml("en")));
    if (path === "/updates") return html(res, 200, { title: "更新說明", path, desc: "第三人生平台的更新說明，新的在最上面。" }, P.updatesPage(d.updates ?? ""));
    if (path === "/lore") return html(res, 200, { title: "設定集", path, desc: "第三人生的世界觀、勢力與武學，不劇透。" }, P.loreIndex(d.lore));
    if ((mm = /^\/lore\/([\w-]+)$/.exec(path))) {
      const e = d.lore.find((x) => x.slug === mm![1]);
      if (e) return html(res, 200, { title: e.title, path, desc: e.summary }, P.lorePage(e, d.lore));
    }
    if (path === "/novel") return html(res, 200, { title: "原著小說", path }, P.novelIndex(await s.works()));
    if ((mm = /^\/novel\/([a-z0-9-]+)$/.exec(path))) {
      const w = await s.work(mm[1]);
      if (w?.published) return html(res, 200, { title: `《${w.title}》`, path, desc: w.intro.slice(0, 120) || undefined }, P.novelWork(w, await s.chapters(w.id)));
    }
    if ((mm = /^\/novel\/([a-z0-9-]+)\/(\d+)$/.exec(path))) {
      const w = await s.work(mm[1]);
      if (w?.published) {
        const chs = await s.chapters(w.id);
        const i = chs.findIndex((c) => c.no === Number(mm![2]));
        const c = i >= 0 ? await s.chapter(w.id, chs[i].no) : null;
        if (c) return html(res, 200, { title: `第 ${c.no} 章 ${c.title}`, path, desc: `《${w.title}》${c.body.replace(/\s+/g, "").slice(0, 80)}` }, P.novelChapter(w, c, chs[i - 1], chs[i + 1]));
      }
    }
    if (path === "/forum") return html(res, 200, { title: "討論區", path }, P.forumIndex(await s.boards()));
    if ((mm = /^\/forum\/b\/(\d+)$/.exec(path))) {
      const b = await s.board(Number(mm[1]));
      if (b && !b.hidden) {
        const p = Math.max(1, Number(url.searchParams.get("p")) || 1);
        const tg = checkTag(url.searchParams.get("tag"));
        const tag = tg.ok ? tg.value : "";
        const ts = await s.threads(b.id, THREADS_PER_PAGE + 1, (p - 1) * THREADS_PER_PAGE, tag);
        return html(res, 200, { title: b.name, path, scripts: ["forum"] }, P.forumBoard(b, ts.slice(0, THREADS_PER_PAGE), p, ts.length > THREADS_PER_PAGE, tag));
      }
    }
    if ((mm = /^\/forum\/t\/(\d+)$/.exec(path))) {
      const t = await s.thread(Number(mm[1]));
      const b = t && !t.deleted ? await s.board(t.boardId) : null;
      if (t && b && !b.hidden) return html(res, 200, { title: t.title, path, scripts: ["forum"] }, P.forumThread(b, t, await s.posts(t.id)));
    }
    if (path === "/survivor") return send(res, 200, gamePage.replace("__CONFIG__", () => JSON.stringify(d.site.client).replace(/</g, "\\u003c")), "text/html; charset=utf-8", {"cache-control":"no-cache"});
    if (path === "/account") return html(res, 200, { title: "帳號", path }, P.accountPage());
    if (path === "/admin") return html(res, 200, { title: "後台", path, scripts: ["admin"] }, P.adminPage());
    return html(res, 404, { title: "找不到", path }, P.notFound());
  }

  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname.replace(/\/+$/, "") || "/";
    let mm: RegExpExecArray | null;
    try {
      // Godot uses relative URLs. Keep the trailing slash and stream the large game files.
      if (path === "/rpg" && url.pathname !== "/rpg/") {
        return send(res, 308, "", "text/plain", { location: "/rpg/" + url.search });
      }
      const court = path === "/games/basketball" || path.startsWith("/games/basketball/");
      if (court && req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "", "text/plain");
      if (court || path === "/rpg" || path.startsWith("/rpg/")) {
        const name = court ? path.slice("/games/basketball/".length) || "index.html" : path === "/rpg" ? "index.html" : path.slice(5);
        const extra = court && ["loading.css", "dusk.jpg", "OFL.txt"].includes(name);
        if (!extra && !/^index[.a-zA-Z0-9_-]*\.(html|js|wasm|pck|png|json|webmanifest|ico)$/.test(name))
          return send(res, 404, "", "text/plain");
        const packed = /\.(wasm|pck)$/.test(name);
        const file = join(d.publicDir, court ? "basketball" : "rpg", name + (packed ? ".gz" : ""));
        const info = await stat(file).catch(() => null);
        if (!info?.isFile()) return send(res, 404, "", "text/plain");
        const gzip = packed && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers["accept-encoding"] ?? "");
        const tag = 'W/"' + info.size + "-" + Math.trunc(info.mtimeMs) + '"';
        res.setHeader("cache-control", "public, no-cache");
        res.setHeader("etag", tag);
        if (packed) res.setHeader("vary", "Accept-Encoding");
        if (req.headers["if-none-match"] === tag) { res.writeHead(304); res.end(); return; }
        res.setHeader("content-type", TYPES[extname(name)] || "application/octet-stream");
        res.setHeader("x-content-type-options", "nosniff");
        if (gzip) res.setHeader("content-encoding", "gzip");
        if (req.method === "HEAD") { res.end(); return; }
        const input = createReadStream(file);
        try {
          if (packed && !gzip) await pipeline(input, createGunzip(), res);
          else await pipeline(input, res);
        } catch { res.destroy(); }
        return;
      }
      if (path === "/healthz") return send(res, 200, "ok", "text/plain");
      if (path === "/favicon.ico") return send(res, 301, "", "text/plain", { location: "/assets/favicon.svg" });
      if (path.startsWith("/api/")) return await api(req, res, path, url);
      if ((mm = /^\/social\/img\/(\d+)\.jpg$/.exec(path))) {
        const data = await s.image(Number(mm[1]));
        if (data) return send(res, 200, Buffer.from(data, "base64"), "image/jpeg", { "cache-control": "public, max-age=31536000, immutable" });
      }
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "", "text/plain");
      // 試玩與動畫分開，兩個入口都不需要登入或讀取角色。
      if (path === "/games/baseball-sw.js")
        return send(res,200,await readFile(join(d.publicDir,"assets/baseball/push.js")),"text/javascript; charset=utf-8",{"cache-control":"no-cache","service-worker-allowed":"/games/baseball"});
      if (path === "/games/baseball" || path === "/games/baseball/preview") {
        const file = path === "/games/baseball" ? "index.html" : "preview.html";
        if (await serveStatic(res, "/assets/baseball/" + file)) return;
      }
      if ((path.startsWith("/assets/") || path.startsWith("/js/")) && (await serveStatic(res, path))) return;
      return await pages(req, res, path, url);
    } catch (e) {
      if (e instanceof HttpError) {
        ctx(req).error = e.message;
        return json(res, e.status, { error: e.message });
      }
      console.error(e);
      ctx(req).error = "伺服器出錯了";
      return json(res, 500, { error: "伺服器出錯了，請稍後再試" });
    } finally {
      // 系統紀錄：會改資料的 API（不管成功或失敗），加上 AI 代理的每一次呼叫
      const c = ctxs.get(req);
      const method = req.method ?? "GET";
      if (path.startsWith("/api/") && path !== "/api/baseball/room" && path !== "/api/baseball/league" && !path.startsWith("/api/tasks/") && method !== "OPTIONS" && (method !== "GET" || c?.via === "agent")) {
        const detail = [c?.error ? `錯誤：${c.error}` : "", method === "GET" && url.search ? url.search : "", summarize(c?.body)].filter(Boolean).join(" ");
        await s.log({ via: c?.via ?? "web", actor: c?.actor || "（沒登入）", action: `${method} ${path}`, status: res.statusCode, detail }, now()).catch((err) => console.error("寫系統紀錄失敗", err));
      }
    }
  };
}
