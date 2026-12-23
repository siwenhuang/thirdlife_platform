// 伺服器產生的頁面：首頁、設定集、原著小說、討論區、帳號、後台。
// 閱讀類頁面整頁由伺服器產生（搜尋引擎看得到）；要登入的動作由 /js/*.js 補上。
import { esc, renderMd } from "./md.ts";
import type { Board, Chapter, ChapterMeta, Post, Thread, Work } from "./store.ts";
import type { LoreEntry } from "./lore.ts";
import { chapterLabel } from "./rules.ts";
import { WORLD_TAGS, tagOf } from "./tags.ts";

const tagChip = (tag: string) => {
  const t = tagOf(tag);
  return t ? `<span class="chip tag">${esc(t.name)}</span>` : "";
};

export interface SiteConfig {
  origin: string; // https://thirdlifegame.app
  gaId: string;
  client: { firebase: { apiKey: string; authDomain: string; projectId: string } | null; dev: boolean };
}

const FB_PAGE = "https://www.facebook.com/profile.php?id=61596549371319";

function fmtDate(t: number | null): string {
  if (t == null) return "";
  const d = new Date(t + 8 * 3600 * 1000); // 台灣時間
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

interface LayoutOpts {
  title: string;
  desc?: string;
  path: string;
  scripts?: string[];
  ogImage?: string;
  /** <html lang>，預設 zh-Hant-TW（英文頁用 en） */
  lang?: string;
}

export function layout(cfg: SiteConfig, o: LayoutOpts, main: string): string {
  const full = o.title === "第三人生" ? "第三人生｜你只有一個角色" : `${o.title}｜第三人生`;
  const desc = o.desc ?? "第三人生：一個帳號、一個角色。帶著他到不同的世界，活下一段人生。";
  const og = o.ogImage ?? `${cfg.origin}/assets/promo/og.png`;
  // GA_ID 可以是 GA4 評估 ID（G-）或 Google 代碼／代碼管理工具的容器 ID（GTM-）
  const gid = esc(cfg.gaId);
  // Account URLs may carry a one-use Play claim in the fragment.
  const ga = !cfg.gaId || o.path === "/account"
    ? ""
    : cfg.gaId.startsWith("GTM-")
      ? `<script async src="https://www.googletagmanager.com/gtm.js?id=${gid}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());</script>`
      : `<script async src="https://www.googletagmanager.com/gtag/js?id=${gid}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${gid}');</script>`;
  const nav = [
    ["/lore", "設定集"],
    ["/novel", "原著小說"],
    ["/forum", "討論區"],
    ["/games", "小遊戲"],
    ["/#worlds", "世界"],
  ]
    .map(([h, t]) => `<a href="${h}"${o.path.startsWith(h) && h !== "/#worlds" ? ' style="color:var(--text)"' : ""}>${t}</a>`)
    .join("");
  const scripts = (o.scripts ?? []).map((s) => `<script type="module" src="/js/${s}.js"></script>`).join("");
  return `<!DOCTYPE html>
<html lang="${esc(o.lang ?? "zh-Hant-TW")}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(full)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(full)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(og)}">
<meta property="og:url" content="${esc(cfg.origin + o.path)}">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/assets/site.css">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
${ga}
<script>window.TL=${JSON.stringify(cfg.client).replace(/</g, "\\u003c")}</script>
</head>
<body>
<header class="top">
  <div class="wrap">
    <a class="brand" href="/" style="color:var(--text);text-decoration:none">第三人生<span>by 席溫</span></a>
    <nav>${nav}<a href="/account" class="me" id="nav-me">登入</a></nav>
  </div>
</header>
${main}
<footer>
  <div class="wrap">
    <div class="links">
      <a href="/lore">設定集</a><a href="/novel">原著小說</a><a href="/forum">討論區</a><a href="/games">小遊戲</a><a href="/updates">更新說明</a>
      <a href="${FB_PAGE}" target="_blank" rel="noopener">Facebook 粉專</a>
      <a href="mailto:siwengame999@gmail.com">聯絡我們</a>
    </div>
    <p>© 2026 席溫資訊工作室・第三人生的所有世界由席溫創作，製作過程大量使用 AI。</p>
  </div>
</footer>
<script type="module" src="/js/account.js"></script>
${scripts}
</body>
</html>`;
}

export const page = (crumb: string, body: string) => `<div class="page"><div class="wrap">${crumb ? `<div class="crumb">${crumb}</div>` : ""}${body}</div></div>`;

// ── 設定集 ──
export function loreIndex(entries: LoreEntry[]): string {
  const items = entries.map((e) => `<li><a href="/lore/${esc(e.slug)}">${esc(e.title)}</a><span class="meta">${esc(e.summary)}</span></li>`).join("");
  return page(
    "",
    `<h1>設定集</h1><p class="sub" style="color:var(--dim)">這個世界的規矩、勢力與武學。不劇透，沒看過小說也能讀。</p><ul class="list">${items || '<li class="note">整理中。</li>'}</ul>`,
  );
}
export function lorePage(e: LoreEntry, all: LoreEntry[]): string {
  const i = all.findIndex((x) => x.slug === e.slug);
  const prev = all[i - 1];
  const next = all[i + 1];
  return page(
    `<a href="/lore">設定集</a> ／ ${esc(e.title)}`,
    `<article class="prose"><h1>${esc(e.title)}</h1>${renderMd(e.body, { links: true, minHeading: 2 })}</article>
    <div class="pager"><span>${prev ? `<a href="/lore/${esc(prev.slug)}">← ${esc(prev.title)}</a>` : ""}</span><span>${next ? `<a href="/lore/${esc(next.slug)}">${esc(next.title)} →</a>` : ""}</span></div>`,
  );
}

// ── 原著小說 ──
export function novelIndex(works: Work[]): string {
  const items = works
    .map((w) => `<div class="card" style="margin-bottom:16px"><h3><a href="/novel/${esc(w.slug)}">《${esc(w.title)}》</a></h3><p class="note">作者：${esc(w.author)}</p>${w.intro ? `<div class="prose">${renderMd(w.intro)}</div>` : ""}</div>`)
    .join("");
  return page("", `<h1>原著小說</h1><p style="color:var(--dim)">第三人生的故事。</p>${items || '<p class="note">第一部作品整理中。</p>'}`);
}
export function novelWork(w: Work, chs: ChapterMeta[]): string {
  const items = chs.map((c) => `<li><a href="/novel/${esc(w.slug)}/${c.no}">${chapterLabel(c.no)}　${esc(c.title)}</a><span class="meta">${fmtDate(c.updatedAt).slice(0, 10)}</span></li>`).join("");
  return page(
    `<a href="/novel">原著小說</a> ／ 《${esc(w.title)}》`,
    `<h1>《${esc(w.title)}》</h1><p class="note">作者：${esc(w.author)}・已公開 ${chs.length} 章</p>${w.intro ? `<div class="prose">${renderMd(w.intro)}</div>` : ""}<h2 style="margin-top:32px">目錄</h2><ul class="list">${items || '<li class="note">還沒有公開的章節。</li>'}</ul>`,
  );
}
export function novelChapter(w: Work, c: Chapter, prev: ChapterMeta | undefined, next: ChapterMeta | undefined): string {
  const nav = `<div class="pager"><span>${prev ? `<a href="/novel/${esc(w.slug)}/${prev.no}">← ${chapterLabel(prev.no)}</a>` : ""}</span><a href="/novel/${esc(w.slug)}">目錄</a><span>${next ? `<a href="/novel/${esc(w.slug)}/${next.no}">${chapterLabel(next.no)} →</a>` : ""}</span></div>`;
  return page(
    `<a href="/novel">原著小說</a> ／ <a href="/novel/${esc(w.slug)}">《${esc(w.title)}》</a> ／ ${chapterLabel(c.no)}`,
    `<article><h1>${chapterLabel(c.no)}　${esc(c.title)}</h1><div class="novel">${renderMd(c.body, { sceneBreaks: true, minHeading: 99 })}</div></article>${nav}`,
  );
}

// ── 討論區 ──
export function forumIndex(boards: Board[]): string {
  const items = boards
    .map((b) => `<li><span><a href="/forum/b/${b.id}">${esc(b.name)}</a><br><span class="note">${esc(b.descr)}</span></span><span class="meta">${b.threads} 篇${b.lastAt ? `・${fmtDate(b.lastAt)}` : ""}</span></li>`)
    .join("");
  return page("", `<h1>討論區</h1><p style="color:var(--dim)">全系列共用。用 Google 登入、取好暱稱就能發文。</p><ul class="list">${items}</ul>`);
}
export function forumBoard(b: Board, threads: Thread[], pageNo: number, more: boolean, tag = ""): string {
  const q = tag ? `&tag=${encodeURIComponent(tag)}` : "";
  const filter = `<p class="tags">${[["", "全部"], ...WORLD_TAGS.map((t) => [t.key, t.name])].map(([k, v]) => (k === tag ? `<b>${esc(v)}</b>` : `<a href="/forum/b/${b.id}${k ? `?tag=${k}` : ""}">${esc(v)}</a>`)).join("　")}</p>`;
  const items = threads
    .map((t) => `<li><span>${t.pinned ? '<span class="chip">置頂</span>' : ""}${t.locked ? '<span class="chip">鎖定</span>' : ""}${tagChip(t.tag)}<a href="/forum/t/${t.id}">${esc(t.title)}</a><br><span class="note">${esc(t.author)}</span></span><span class="meta">${t.replies} 回・${esc(t.lastAuthor)} ${fmtDate(t.lastAt)}</span></li>`)
    .join("");
  const pager = `<div class="pager"><span>${pageNo > 1 ? `<a href="/forum/b/${b.id}?p=${pageNo - 1}${q}">← 上一頁</a>` : ""}</span><span>${more ? `<a href="/forum/b/${b.id}?p=${pageNo + 1}${q}">下一頁 →</a>` : ""}</span></div>`;
  return page(
    `<a href="/forum">討論區</a> ／ ${esc(b.name)}`,
    `<h1>${esc(b.name)}</h1><p class="note">${esc(b.descr)}</p>${filter}<ul class="list">${items || '<li class="note">還沒有文章，來發第一篇。</li>'}</ul>${pager}
    <div id="forum-new" data-board="${b.id}" data-tag="${esc(tag)}" data-tags="${esc(JSON.stringify(WORLD_TAGS.map((t) => [t.key, t.name])))}"></div>`,
  );
}
export function forumThread(b: Board, t: Thread, posts: Post[]): string {
  const items = posts
    .map((p, i) =>
      p.deleted
        ? `<div class="post gone" id="p${p.id}"><span class="who">#${i + 1}</span><div class="body">這則已被刪除。</div></div>`
        : `<div class="post" id="p${p.id}" data-id="${p.id}" data-uid="${esc(p.uid)}"><span class="who">${esc(p.author)}</span><span class="when">#${i + 1}・${fmtDate(p.createdAt)}</span><div class="body">${esc(p.body)}</div><div class="acts"><button type="button" data-like="${p.id}">♥ <span>${p.likes}</span></button></div></div>`,
    )
    .join("");
  return page(
    `<a href="/forum">討論區</a> ／ <a href="/forum/b/${b.id}">${esc(b.name)}</a>`,
    `<h1>${tagChip(t.tag)}${esc(t.title)}</h1>${t.locked ? '<p class="note">這篇已鎖定，不能回覆。</p>' : ""}<div id="posts">${items}</div>
    <div id="forum-reply" data-thread="${t.id}" data-locked="${t.locked ? 1 : 0}"></div><p id="forum-admin" data-thread="${t.id}" hidden><a href="/admin#social:${t.id}">發到社群（FB／Threads／IG）</a></p>`,
  );
}

// ── 帳號、後台 ──
export function accountPage(): string {
  return page("", `<h1>帳號</h1><div id="account-app"><p class="note">載入中…</p></div>`);
}
export function adminPage(): string {
  return page("", `<h1>後台</h1><div id="admin-app"><p class="note">載入中…</p></div>`);
}
export function notFound(): string {
  return page("", `<h1>找不到這一頁</h1><p><a href="/">回首頁</a></p>`);
}

// ── 更新說明（content/updates.md）──
export function updatesPage(src: string): string {
  const body = src.replace(/^#\s+.*\n?/, "");
  return page("", `<article class="prose"><h1>更新說明</h1>${body.trim() ? renderMd(body, { links: true, minHeading: 2 }) : '<p class="note">整理中。</p>'}</article>`);
}
