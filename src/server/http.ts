// 路由：頁面、靜態檔、API。
import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import type { Store, Account } from "./store.ts";
import type { AuthResult } from "./auth.ts";
import type { LoreEntry } from "./lore.ts";
import { gamesIndex } from "./games/index-page.ts";
import { tabletopHtml } from "./games/tabletop-pages.ts";
import { httpGranter, type Granter, type World } from "./worlds.ts";
import { page as pageWrap } from "./pages.ts";
import * as P from "./pages.ts";
import { BODY_MAX, DUP_WINDOW_MS, TITLE_MAX, checkNickname, checkText, floodCheck, muted, parseChapter } from "./rules.ts";

export interface Deps {
  store: Store;
  auth: (header: string | undefined) => Promise<AuthResult>;
  site: P.SiteConfig;
  adminEmails: string[];
  novelKey: string;
  publicDir: string;
  homeHtml: string;
  lore: LoreEntry[];
  /** 可以跨網域讀帳號層 API 的來源（各世界官網）。 */
  corsOrigins: RegExp;
  /** 開放申請的遊戲，與放行時呼叫遊戲開通 API 的函式（測試可換掉）。 */
  worlds?: World[];
  grant?: Granter;
  now?: () => number;
}

const TYPES: Record<string, string> = {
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
  /** 只留下開放中的遊戲代號、去重。 */
  const cleanGames = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).map(String))].filter((g) => worlds.some((w) => w.id === g));

  async function readJson(req: IncomingMessage): Promise<any> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      size += (c as Buffer).length;
      if (size > 1_000_000) throw new HttpError(413, "內容太大");
      chunks.push(c as Buffer);
    }
    if (!size) return {};
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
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
    return r;
  }
  const isAdmin = (email: string) => !!email && d.adminEmails.includes(email.toLowerCase());
  async function admin(req: IncomingMessage) {
    const w = await who(req);
    if (!isAdmin(w.email)) throw new HttpError(403, "沒有後台權限");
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
    send(res, 200, await readFile(file), TYPES[ext] || "application/octet-stream", { "cache-control": ext === ".js" || ext === ".css" ? "public, max-age=300" : "public, max-age=86400" });
    return true;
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
      const b = await readJson(req);
      const board = await s.board(Number(b.board));
      if (!board || board.hidden) throw new HttpError(404, "看板不存在");
      if (board.name === "公告" && !isAdmin(a.email)) throw new HttpError(403, "公告板只有管理員能發文");
      const title = checkText(b.title, TITLE_MAX, "標題");
      if (!title.ok) throw new HttpError(400, title.reason);
      const body = checkText(b.body, BODY_MAX, "內容");
      if (!body.ok) throw new HttpError(400, body.reason);
      await forumPost(a, body.value);
      return json(res, 200, { id: await s.createThread(board.id, title.value, a.uid, a.nickname, body.value, now()) });
    }
    if (path === "/api/forum/reply" && m === "POST") {
      const a = await member(req);
      const b = await readJson(req);
      const t = await s.thread(Number(b.thread));
      if (!t || t.deleted) throw new HttpError(404, "文章不存在");
      if (t.locked) throw new HttpError(403, "這篇已鎖定");
      const body = checkText(b.body, BODY_MAX, "內容");
      if (!body.ok) throw new HttpError(400, body.reason);
      await forumPost(a, body.value);
      return json(res, 200, { id: await s.reply(t.id, a.uid, a.nickname, body.value, now()) });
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

    // ── 小說送稿腳本（tools/novel_send.py）──
    if (path.startsWith("/api/novel/")) {
      if (!d.novelKey) throw new HttpError(404, "小說 API 沒有開");
      if (req.headers["x-novel-key"] !== d.novelKey) throw new HttpError(401, "小說金鑰不對");
      return novelApi(req, res, path.slice("/api/novel/".length), url, "script");
    }

    // ── 後台 ──
    if (path.startsWith("/api/admin/")) {
      const w = await admin(req);
      return adminApi(req, res, path.slice("/api/admin/".length), url, w.email);
    }
    throw new HttpError(404, "沒有這個 API");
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

  async function adminApi(req: IncomingMessage, res: ServerResponse, op: string, url: URL, by: string) {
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
      throw new HttpError(404, "沒有這個操作");
    }
    if (op === "work" || op === "chapter" || op === "publish") return novelApi(req, res, op, url, by);
    const b = await readJson(req);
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
      await s.setThread(Number(b.id), { pinned: b.pinned, locked: b.locked, deleted: b.deleted });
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
        const ts = await s.threads(b.id, THREADS_PER_PAGE + 1, (p - 1) * THREADS_PER_PAGE);
        return html(res, 200, { title: b.name, path, scripts: ["forum"] }, P.forumBoard(b, ts.slice(0, THREADS_PER_PAGE), p, ts.length > THREADS_PER_PAGE));
      }
    }
    if ((mm = /^\/forum\/t\/(\d+)$/.exec(path))) {
      const t = await s.thread(Number(mm[1]));
      const b = t && !t.deleted ? await s.board(t.boardId) : null;
      if (t && b && !b.hidden) return html(res, 200, { title: t.title, path, scripts: ["forum"] }, P.forumThread(b, t, await s.posts(t.id)));
    }
    if (path === "/account") return html(res, 200, { title: "帳號", path }, P.accountPage());
    if (path === "/admin") return html(res, 200, { title: "後台", path, scripts: ["admin"] }, P.adminPage());
    return html(res, 404, { title: "找不到", path }, P.notFound());
  }

  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname.replace(/\/+$/, "") || "/";
    try {
      if (path === "/healthz") return send(res, 200, "ok", "text/plain");
      if (path === "/favicon.ico") return send(res, 301, "", "text/plain", { location: "/assets/favicon.svg" });
      if (path.startsWith("/api/")) return await api(req, res, path, url);
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "", "text/plain");
      if ((path.startsWith("/assets/") || path.startsWith("/js/")) && (await serveStatic(res, path))) return;
      return await pages(req, res, path, url);
    } catch (e) {
      if (e instanceof HttpError) return json(res, e.status, { error: e.message });
      console.error(e);
      return json(res, 500, { error: "伺服器出錯了，請稍後再試" });
    }
  };
}
