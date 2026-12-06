// 後台：帳號、討論區、原著小說、社群發文、產圖、系統紀錄。只有 ADMIN_EMAILS 裡的帳號進得來（伺服器每個 API 都會再檢查）。
import { api, esc, me } from "./session.ts";
import { drawCard, loadFonts, type Card } from "./card.ts";
import { mountImages } from "./admin-images.ts";

const root = document.getElementById("admin-app")!;
let data: any;
let accQ = "";
let tab = location.hash.slice(1) || "dash";
let socialId = 0; // 社群分頁正在編的討論區主題
if (tab.startsWith("social:")) {
  socialId = Number(tab.slice(7)) || 0;
  tab = "social";
}
let imgSub = ""; // 產圖分頁：list、new、styles 或批次編號
if (tab.startsWith("images:")) {
  imgSub = tab.slice(7);
  tab = "images";
}
let soc: any = null; // 社群分頁的資料
let socOne: any = null; // 正在編的那一篇轉好的文字
let logs: any[] = [];
let logF = { via: "", q: "" };

const fmt = (t: number | null) => (t ? new Date(t).toLocaleString("zh-TW", { hour12: false }) : "");

async function load() {
  data = await api("/api/admin/overview");
  if (tab === "social") {
    soc = await api("/api/admin/social-list");
    socOne = socialId ? await api(`/api/admin/social?thread=${socialId}`) : null;
  }
  if (tab === "logs") logs = (await api(`/api/admin/logs?limit=200&via=${encodeURIComponent(logF.via)}&q=${encodeURIComponent(logF.q)}`)).logs;
  render();
}

function tabs() {
  const groups: [string, string[][]][] = [
    ["", [["dash", "儀表板"]]],
    ["營運", [["grants", "遊戲開通"], ["accounts", "帳號"], ["forum", "討論區"]]],
    ["內容", [["novel", "原著小說"], ["social", "社群發文"], ["images", "產圖"]]],
    ["系統", [["logs", "系統紀錄"]]],
  ];
  return `<nav class="anav" aria-label="後台分頁">${groups.map(([g, items]) => `${g ? `<div class="anav-g">${g}</div>` : ""}${items.map(([k, v]) => `<button data-tab="${k}" class="${tab === k ? "on" : ""}">${v}</button>`).join("")}`).join("")}</nav>`;
}

const DAY = 86400_000;
function dashTab(): string {
  const now = Date.now();
  const accts: any[] = data.accounts;
  const posts: any[] = data.posts;
  const works: any[] = data.works;
  const chapters = works.flatMap((w) => w.chapters.map((c: any) => ({ ...c, work: w })));
  const drafts = chapters.filter((c) => !c.published);
  const kpi = (label: string, value: string | number, sub = "", to = "", warn = false) =>
    `<${to ? `button data-tab="${to}"` : "div"} class="kpi${warn ? " warn" : ""}"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ""}</${to ? "button" : "div"}>`;
  const days: { d: string; n: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const t0 = new Date(now - i * DAY);
    days.push({ d: `${t0.getMonth() + 1}/${t0.getDate()}`, n: accts.filter((a) => new Date(a.createdAt).toDateString() === t0.toDateString()).length });
  }
  const mx = Math.max(1, ...days.map((x) => x.n));
  const banned = accts.filter((a) => a.banned).length;
  const recentAcc = accts.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  const li = (l: string, r: string) => `<li><span>${l}</span><small class="note">${r}</small></li>`;
  return `<div class="kpis">
    ${kpi("帳號", accts.length, `停用 ${banned}`, "accounts")}
    ${kpi("24 小時活躍", accts.filter((a) => now - a.lastAt < DAY).length, `7 天 ${accts.filter((a) => now - a.lastAt < 7 * DAY).length} 人`, "accounts")}
    ${kpi("近 7 天新帳號", accts.filter((a) => now - a.createdAt < 7 * DAY).length, "", "accounts")}
    ${kpi("作品", `${works.filter((w) => w.published).length} / ${works.length}`, "公開 / 全部", "novel")}
    ${kpi("章節", `${chapters.filter((c) => c.published).length} / ${chapters.length}`, `草稿 ${drafts.length}`, "novel", drafts.length > 0)}
    ${kpi("討論區看板", data.boards.length, `隱藏 ${data.boards.filter((b: any) => b.hidden).length}`, "forum")}
    ${kpi("24 小時發言", posts.filter((p) => now - p.createdAt < DAY).length, `最近 ${posts.length} 則內`, "forum")}
  </div>
  <div class="dgrid">
    <div class="dcard"><h3>近 14 天新帳號</h3><div class="spark">${days.map((x) => `<div title="${x.d}：${x.n}"><i style="height:${Math.round((x.n / mx) * 100)}%"></i><small>${x.n || ""}</small></div>`).join("")}</div><p class="note">${days[0].d} → ${days[13].d}，共 ${days.reduce((a, x) => a + x.n, 0)} 個（只算列出的前 200 個帳號）</p></div>
    <div class="dcard"><h3>待公開的章節（${drafts.length}）</h3>${drafts.length ? `<ul class="dlist">${drafts.slice(0, 8).map((c) => `<li><span>《${esc(c.work.title)}》第 ${c.no} 章 ${esc(c.title)}</span><button class="btn" data-pub="${esc(c.work.slug)}:${c.no}:1">公開</button></li>`).join("")}</ul>` : '<p class="note">沒有草稿。</p>'}</div>
    <div class="dcard"><h3>最近的發言</h3>${posts.length ? `<ul class="dlist">${posts.slice(0, 6).map((p) => li(`${esc(p.author)}：${esc(p.body.slice(0, 28))}`, fmt(p.createdAt))).join("")}</ul>` : '<p class="note">還沒有發言。</p>'}</div>
    <div class="dcard"><h3>最新註冊</h3><ul class="dlist">${recentAcc.map((a) => li(esc(a.nickname), fmt(a.createdAt))).join("") || '<li class="note">沒有帳號</li>'}</ul></div>
  </div>`;
}

function novelTab(): string {
  const works = data.works
    .map(
      (w: any) => `<div class="card" style="margin-bottom:18px">
      <h3>《${esc(w.title)}》 <span class="note">${esc(w.slug)}・${w.published ? "公開" : "未公開"}</span></h3>
      <form class="work-form" data-slug="${esc(w.slug)}">
        <input type="text" name="title" value="${esc(w.title)}" placeholder="書名">
        <input type="text" name="author" value="${esc(w.author)}" placeholder="作者">
        <textarea name="intro" placeholder="簡介（不劇透）" style="min-height:80px">${esc(w.intro)}</textarea>
        <label><input type="checkbox" name="published" ${w.published ? "checked" : ""}> 作品公開</label>　排序 <input type="text" name="sort" value="${w.sort}" style="width:60px">
        <button class="btn">儲存作品</button>
      </form>
      <table class="tbl" style="margin-top:12px"><tr><th>章</th><th>章名</th><th>狀態</th><th>更新</th><th></th></tr>
      ${w.chapters
        .map(
          (c: any) => `<tr><td>${c.no}</td><td>${esc(c.title)}</td><td>${c.published ? '<span class="ok">公開</span>' : '<span class="note">草稿</span>'}</td><td class="note">${fmt(c.updatedAt)}</td>
          <td><button class="btn" data-pub="${esc(w.slug)}:${c.no}:${c.published ? 0 : 1}">${c.published ? "下架" : "公開"}</button> <button class="btn" data-edit="${esc(w.slug)}:${c.no}">編輯</button></td></tr>`,
        )
        .join("")}</table>
      <details style="margin-top:12px"><summary>新增或覆蓋一章（貼原稿）</summary>
        <form class="ch-form" data-slug="${esc(w.slug)}">
          <input type="text" name="no" placeholder="章號（原稿有「## 第N章」可留空）">
          <textarea name="src" placeholder="貼上整章原稿，會從「## 第N章　章名」那一行開始讀"></textarea>
          <label><input type="checkbox" name="publish"> 存完直接公開</label>
          <button class="btn">儲存這一章</button>
        </form></details>
    </div>`,
    )
    .join("");
  return `${works || '<p class="note">還沒有作品。</p>'}
  <form class="box" id="new-work"><h3>新增作品</h3>
    <input type="text" name="slug" placeholder="代號（網址用，小寫英數字和 -，例如 sword）">
    <input type="text" name="title" placeholder="書名（不含書名號）">
    <button class="btn">新增</button></form>
  <div id="editor"></div>`;
}

function forumTab(): string {
  const boards = data.boards
    .map(
      (b: any) => `<form class="board-form" data-id="${b.id}" style="display:flex;gap:8px;align-items:center">
      <input type="text" name="name" value="${esc(b.name)}" style="max-width:140px"><input type="text" name="descr" value="${esc(b.descr)}">
      <input type="text" name="sort" value="${b.sort}" style="width:50px"><label style="white-space:nowrap"><input type="checkbox" name="hidden" ${b.hidden ? "checked" : ""}> 隱藏</label><button class="btn">存</button></form>`,
    )
    .join("");
  const posts = data.posts
    .map((p: any) => `<tr><td class="note">${fmt(p.createdAt)}</td><td>${esc(p.author)}</td><td><a href="/forum/t/${p.threadId}#p${p.id}" target="_blank">${esc(p.body.slice(0, 60))}</a>${p.deleted ? ' <span class="note">（已刪）</span>' : ""}</td>
      <td style="white-space:nowrap">${p.deleted ? "" : `<button class="btn" data-del="${p.id}">刪除</button>`} <button class="btn" data-mute="${esc(p.uid)}">禁言</button></td></tr>`)
    .join("");
  return `<h3>看板</h3>${boards}<form class="board-form" data-id="" style="display:flex;gap:8px;margin-top:8px"><input type="text" name="name" placeholder="新看板名稱" style="max-width:140px"><input type="text" name="descr" placeholder="說明"><input type="text" name="sort" value="9" style="width:50px"><button class="btn">新增</button></form>
  <h3 style="margin-top:28px">最近的發言</h3><table class="tbl">${posts}</table>
  <h3 style="margin-top:28px">文章管理</h3><form class="box" id="thread-form"><input type="text" name="id" placeholder="文章編號（網址 /forum/t/ 後面的數字）">
  <button class="btn" data-op="pin">置頂</button> <button class="btn" data-op="unpin">取消置頂</button> <button class="btn" data-op="lock">鎖定</button> <button class="btn" data-op="unlock">解鎖</button> <button class="btn" data-op="delete">刪除整篇</button></form>`;
}

const GSTATUS: Record<string, string> = { pending: "待放行", granted: "已開通", failed: "失敗" };
function grantsTab(): string {
  const names = new Map<string, string>(data.worlds.map((w: any) => [w.id, w.name]));
  const byUid = new Map<string, any[]>();
  for (const r of data.gameRequests) byUid.set(r.uid, [...(byUid.get(r.uid) ?? []), r]);
  const accts = new Map<string, any>(data.accounts.map((a: any) => [a.uid, a]));
  const rows = [...byUid.entries()]
    .map(([uid, rs]) => ({ a: accts.get(uid), rs }))
    .filter((x) => x.a)
    .sort((x, y) => Number(y.rs.some((r) => r.status !== "granted")) - Number(x.rs.some((r) => r.status !== "granted")) || y.a.createdAt - x.a.createdAt);
  const open = rows.filter((x) => x.rs.some((r) => r.status !== "granted"));
  const tr = rows
    .map(({ a, rs }) => {
      const todo = rs.some((r) => r.status !== "granted");
      return `<tr><td>${todo ? `<input type="checkbox" class="gsel" value="${esc(a.uid)}">` : ""}</td><td>${esc(a.nickname)}</td><td class="note">${esc(a.email)}</td><td class="note">${fmt(a.createdAt)}</td>
      <td>${rs.map((r) => `<span class="chip" title="${esc(r.note)}">${esc(names.get(r.game) ?? r.game)}・${GSTATUS[r.status]}${r.status === "failed" ? `：${esc(r.note)}` : ""}</span>`).join("")}</td>
      <td>${todo ? `<button class="btn primary" data-grant="${esc(a.uid)}">一次放行</button>` : ""}</td></tr>`;
    })
    .join("");
  return `<div class="box"><p>玩家註冊時順便勾選想玩的遊戲，這裡一次放行：平台會逐一呼叫各遊戲的開通 API。失敗的（遊戲沒回應、金鑰不對）會留著，修好後再按一次。</p>
  <button class="btn primary" id="grant-all"${open.length ? "" : " disabled"}>全部放行（${open.length} 人）</button> <button class="btn" id="grant-sel">放行勾選的</button></div>
  <div class="tblw"><table class="tbl"><tr><th></th><th>暱稱</th><th>Email</th><th>註冊</th><th>申請的遊戲</th><th></th></tr>${tr || '<tr><td colspan="6" class="note">還沒有人申請遊戲權限。</td></tr>'}</table></div>`;
}

function accountsTab(): string {
  const q = accQ.trim().toLowerCase();
  const rows = data.accounts
    .filter((a: any) => !q || `${a.nickname} ${a.email}`.toLowerCase().includes(q))
    .map((a: any) => `<tr><td>${esc(a.nickname)}</td><td class="note">${esc(a.email)}</td><td class="note">${fmt(a.createdAt)}</td><td class="note">${fmt(a.lastAt)}</td>
      <td>${a.banned ? `<span class="err">停用：${esc(a.banReason)}</span> <button class="btn" data-ban="${esc(a.uid)}:0">恢復</button>` : `<button class="btn" data-ban="${esc(a.uid)}:1">停用</button>`} <button class="btn" data-mute="${esc(a.uid)}">禁言</button></td></tr>`)
    .join("");
  return `<div class="box"><h3>匯入館主玩家</h3><p class="note">把《我是館主》已經取了暱稱的玩家搬進平台帳號，他們不用再註冊一次。已經在平台的會跳過；暱稱和平台上別人撞名的也跳過，那些人要自己到平台取暱稱。可以重複按。</p><button class="btn" data-import="guanzhu">匯入</button><p class="note" id="import-out"></p></div>
  <div class="box"><h3>匯入稱號</h3><p class="note">向各遊戲要「該送的稱號」名單，加進玩家的平台帳號（帳號頁看得到）。純外觀、不加能力；只加不減，可以重複按。例：刀劍神遊單機封測進過 3 天以上的人拿「封測先行者」——封測結束再按。</p><button class="btn" id="import-titles">匯入稱號</button><p class="note" id="titles-out"></p></div>
  <p class="note">共 ${data.accounts.length} 個帳號（最多列 200 個）。</p><input type="text" id="acc-q" placeholder="搜尋暱稱或 Email" value="${esc(accQ)}"><div class="tblw"><table class="tbl"><tr><th>暱稱</th><th>Email</th><th>註冊</th><th>最近</th><th></th></tr>${rows}</table></div>`;
}

// ── 社群發文：先在討論區發好，再從這裡發到 FB、Threads、IG ──
const CH_NAME: Record<string, string> = { fb: "FB 粉專", threads: "Threads", ig: "IG" };
const ST_NAME: Record<string, string> = { published: "已發布", draft: "粉專草稿", copied: "已複製（自己貼）", partial: "只發了一部分", failed: "失敗" };
const modeLabel = (m: string) => (m === "api" ? '<span class="ok">直接發</span>' : '<span class="note">複製模式（沒設權杖）</span>');
const tagName = (k: string) => soc?.tags.find((t: any) => t.key === k)?.name ?? "";
const len = (t: string) => [...t].length;
let card: Card | null = null;

function historyRows(items: any[]): string {
  if (!items.length) return '<p class="note">還沒發過。</p>';
  return `<div class="tblw"><table class="tbl"><tr><th>時間</th><th>平台</th><th>狀態</th><th>文章</th><th>誰</th></tr>${items
    .map((x) => `<tr><td class="note">${fmt(x.createdAt)}</td><td>${CH_NAME[x.channel]}</td><td>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${ST_NAME[x.status]}</a>` : ST_NAME[x.status]}${x.error ? ` <span class="err">${esc(x.error)}</span>` : ""}</td><td><a href="#social:${x.threadId}" data-soc="${x.threadId}">#${x.threadId}</a></td><td class="note">${esc(x.by)}</td></tr>`)
    .join("")}</table></div>`;
}

function socialTab(): string {
  if (!soc) return '<p class="note">載入中…</p>';
  const m = soc.modes;
  const head = `<p class="note">流程：先在<a href="/forum" target="_blank">討論區</a>發文（針對某個遊戲要選標籤），再到這裡挑那一篇發到社群。主題標籤照文章的標籤自動加。
    FB ${modeLabel(m.fb)}　Threads ${modeLabel(m.threads)}　IG ${modeLabel(m.ig)}</p>`;
  const list = `<div class="tblw"><table class="tbl"><tr><th>主題</th><th>看板</th><th>標籤</th><th>發文</th><th></th></tr>${soc.threads
    .map((t: any) => `<tr${t.id === socialId ? ' class="on"' : ""}><td><a href="/forum/t/${t.id}" target="_blank">${esc(t.title)}</a></td><td class="note">${esc(soc.boards.find((b: any) => b.id === t.boardId)?.name ?? "")}</td><td>${esc(tagName(t.tag)) || '<span class="note">全系列</span>'}</td><td class="note">${esc(t.author)}・${fmt(t.createdAt)}</td><td><button class="btn" data-soc="${t.id}">準備發文</button></td></tr>`)
    .join("")}</table></div>`;
  return `${head}${socOne ? socialEditor() : ""}<h3 style="margin-top:28px">最近的主題</h3>${list}<h3 style="margin-top:28px">發文紀錄</h3>${historyRows(soc.items)}`;
}

function socialEditor(): string {
  const o = socOne;
  const m = o.modes;
  card = card && (card as any)._for === o.source.id ? card : Object.assign({ ...o.ig.card }, { _for: o.source.id });
  const c = card!;
  const api1 = (ch: string, label = "直接發布") => (m[ch] === "api" ? `<button class="btn primary" data-send="${ch}:api">${label}</button> ` : "");
  return `<div class="card" style="margin:18px 0" id="soc-ed"><h3>#${o.source.id}【${esc(tagName(o.source.tag) || o.source.board)}】${esc(o.source.title)} <a class="note" href="${esc(o.link)}" target="_blank">討論區原文</a></h3>
  <div class="socgrid">
    <section><h4>FB 粉專</h4><textarea id="soc-fb" style="min-height:260px">${esc(o.fb)}</textarea>
      ${api1("fb")}${m.fb === "api" ? '<button class="btn" data-send="fb:draft">送粉專草稿</button> ' : ""}<button class="btn" data-send="fb:copy">複製並開 Meta Business Suite</button></section>
    <section><h4>Threads（每則 500 字內，第二則起回覆上一則）</h4>${o.threads
      .map((t: string, i: number) => `<textarea class="soc-th" data-i="${i}" style="min-height:150px">${esc(t)}</textarea><p class="note cnt">${len(t)} / 500</p>`)
      .join("")}
      ${api1("threads")}<button class="btn" data-send="threads:copy">複製第一則並開發文畫面</button></section>
    <section><h4>IG（文字卡 1080×1350 ＋ 說明文字）</h4>
      <canvas id="soc-card" style="width:100%;max-width:360px;border:1px solid var(--line)"></canvas>
      <input type="text" class="soc-cf" data-k="kicker" value="${esc(c.kicker)}" placeholder="印章（2～4 字）">
      <input type="text" class="soc-cf" data-k="title" value="${esc(c.title)}" placeholder="標題">
      <input type="text" class="soc-cf" data-k="lead" value="${esc(c.lead)}" placeholder="第一句">
      <textarea class="soc-cf" data-k="points" placeholder="重點，一行一點（最多五點）" style="min-height:90px">${esc(c.points.join("\n"))}</textarea>
      <textarea id="soc-ig" style="min-height:200px">${esc(o.ig.caption)}</textarea><p class="note">${len(o.ig.caption)} / 2200</p>
      ${api1("ig")}<button class="btn" data-dl="1">下載圖</button> <button class="btn" data-send="ig:copy">複製說明文字</button></section>
  </div><h4>這一篇的發文紀錄</h4>${historyRows(o.items)}</div>`;
}

function paintCard() {
  const cv = document.getElementById("soc-card") as HTMLCanvasElement | null;
  if (!cv || !card) return;
  drawCard(cv, card, (card as any).site, { series: (card as any).series, foot: (card as any).foot });
}

async function cardJpeg(): Promise<Blob> {
  await loadFonts();
  paintCard();
  const cv = document.getElementById("soc-card") as HTMLCanvasElement;
  return new Promise((r, j) => cv.toBlob((b) => (b ? r(b) : j(new Error("畫不出圖"))), "image/jpeg", 0.92));
}
const b64 = (b: Blob) => new Promise<string>((r) => {
  const fr = new FileReader();
  fr.onload = () => r(String(fr.result).split(",")[1]);
  fr.readAsDataURL(b);
});

async function socialSend(ch: string, mode: string) {
  const id = socOne.source.id;
  const body: any = { thread: id, channel: ch, mode };
  let copyText = "";
  if (ch === "fb") copyText = body.message = (document.getElementById("soc-fb") as HTMLTextAreaElement).value;
  if (ch === "threads") {
    body.parts = Array.from(document.querySelectorAll<HTMLTextAreaElement>(".soc-th")).map((t) => t.value);
    copyText = body.parts[0];
  }
  if (ch === "ig") {
    copyText = body.message = (document.getElementById("soc-ig") as HTMLTextAreaElement).value;
    if (mode === "api") body.image = (await api("/api/admin/social-image", { data: await b64(await cardJpeg()) })).id;
  }
  if (mode === "copy") await navigator.clipboard.writeText(copyText).catch(() => {});
  const r = await api("/api/admin/social-send", body);
  if (mode === "copy" && ch === "fb") window.open("https://business.facebook.com/latest/composer", "_blank");
  if (mode === "copy" && r.intent) window.open(r.intent, "_blank");
  return r;
}

// ── 系統紀錄 ──
const VIA_NAME: Record<string, string> = { web: "網站", admin: "後台", agent: "AI 代理", script: "腳本" };
function logsTab(): string {
  return `<p class="note">會改資料的動作（成功或失敗）都記在這裡；AI 代理的每一次呼叫（含查詢）也記。</p>
  <form class="box" id="log-form" style="display:flex;gap:8px;align-items:center"><select name="via"><option value="">全部來源</option>${Object.entries(VIA_NAME).map(([k, v]) => `<option value="${k}"${logF.via === k ? " selected" : ""}>${v}</option>`).join("")}</select>
  <input type="text" name="q" value="${esc(logF.q)}" placeholder="搜尋誰、動作或內容"><button class="btn">篩選</button></form>
  <div class="tblw"><table class="tbl"><tr><th>時間</th><th style="white-space:nowrap">來源</th><th>誰</th><th>動作</th><th style="white-space:nowrap">結果</th><th>內容</th></tr>${logs
    .map((l) => `<tr><td class="note" style="white-space:nowrap">${fmt(l.at)}</td><td style="white-space:nowrap">${VIA_NAME[l.via] ?? esc(l.via)}</td><td class="note" style="white-space:nowrap">${esc(l.actor)}</td><td>${esc(l.action)}</td><td style="white-space:nowrap">${l.status < 400 ? `<span class="ok">${l.status}</span>` : `<span class="err">${l.status}</span>`}</td><td class="note" style="word-break:break-all">${esc(l.detail.slice(0, 300))}</td></tr>`)
    .join("") || '<tr><td colspan="6" class="note">沒有紀錄。</td></tr>'}</table></div>`;
}

function render() {
  root.innerHTML = `<div class="alayout">${tabs()}<div class="amain"><p class="ok" id="msg"></p><p class="err" id="err"></p>${tab === "dash" ? dashTab() : tab === "grants" ? grantsTab() : tab === "novel" ? novelTab() : tab === "forum" ? forumTab() : tab === "social" ? socialTab() : tab === "logs" ? logsTab() : tab === "images" ? '<div id="img-app"></div>' : accountsTab()}</div></div>`;
  if (tab === "images") void mountImages(document.getElementById("img-app")!, imgSub);
  if (tab === "social" && socOne) {
    paintCard();
    void loadFonts().then(paintCard);
  }
  const q = root.querySelector<HTMLInputElement>("#acc-q");
  q?.addEventListener("input", () => {
    accQ = q.value;
    const pos = q.selectionStart ?? accQ.length;
    render();
    const n = root.querySelector<HTMLInputElement>("#acc-q")!;
    n.focus();
    n.setSelectionRange(pos, pos);
  });
  root.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      tab = b.dataset.tab!;
      imgSub = "";
      location.hash = tab;
      if (tab === "social" || tab === "logs") void load();
      else render();
    }),
  );
}

async function act(fn: () => Promise<unknown>, okText: string, reload = true) {
  const msg = document.getElementById("msg")!;
  const err = document.getElementById("err")!;
  msg.textContent = "";
  err.textContent = "";
  try {
    await fn();
    if (reload) await load();
    document.getElementById("msg")!.textContent = okText;
  } catch (x: any) {
    document.getElementById("err")!.textContent = x.message;
  }
}

root.addEventListener("submit", (e) => {
  const f = e.target as HTMLFormElement;
  e.preventDefault();
  const fd = new FormData(f);
  if (f.classList.contains("work-form"))
    return void act(() => api("/api/admin/work", { slug: f.dataset.slug, title: fd.get("title"), author: fd.get("author"), intro: fd.get("intro"), sort: Number(fd.get("sort")), published: fd.get("published") === "on" }), "作品已儲存");
  if (f.id === "new-work") return void act(() => api("/api/admin/work", { slug: fd.get("slug"), title: fd.get("title") }), "已新增作品");
  if (f.classList.contains("ch-form")) {
    const no = String(fd.get("no") ?? "").trim();
    return void act(() => api("/api/admin/chapter", { work: f.dataset.slug, src: fd.get("src"), ...(no ? { no: Number(no) } : {}), ...(fd.get("publish") === "on" ? { publish: true } : {}) }), "章節已儲存");
  }
  if (f.classList.contains("board-form")) return void act(() => api("/api/admin/board", { id: f.dataset.id ? Number(f.dataset.id) : undefined, name: fd.get("name"), descr: fd.get("descr"), sort: Number(fd.get("sort")), hidden: fd.get("hidden") === "on" }), "看板已儲存");
  if (f.id === "log-form") {
    logF = { via: String(fd.get("via") ?? ""), q: String(fd.get("q") ?? "") };
    return void load();
  }
  if (f.id === "edit-form")
    return void act(() => api("/api/admin/chapter", { work: f.dataset.slug, no: Number(f.dataset.no), title: fd.get("title"), body: fd.get("body") }), "這一章已更新");
});

root.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.classList.contains("soc-cf") && card) {
    (card as any)[el.dataset.k!] = el.dataset.k === "points" ? el.value.split("\n").filter((x) => x.trim()) : el.value;
    paintCard();
  }
  if (el.classList.contains("soc-th")) el.nextElementSibling!.textContent = `${len(el.value)} / 500`;
});

root.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest<HTMLElement>("[data-soc]");
  if (a) {
    e.preventDefault();
    socialId = Number(a.dataset.soc);
    location.hash = `social:${socialId}`;
    return void load().then(() => document.getElementById("soc-ed")?.scrollIntoView());
  }
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  if (b.dataset.send) {
    const [ch, mode] = b.dataset.send.split(":");
    if (mode !== "copy" && !confirm(`確定${mode === "draft" ? "送成粉專草稿" : `直接發布到 ${CH_NAME[ch]}`}？`)) return;
    b.disabled = true;
    return void act(() => socialSend(ch, mode), mode === "copy" ? "已複製，貼到發文畫面就好" : mode === "draft" ? "已送到粉專草稿" : `已發布到 ${CH_NAME[ch]}`).finally(() => (b.disabled = false));
  }
  if (b.dataset.dl) {
    return void cardJpeg().then((blob) => {
      const u = URL.createObjectURL(blob);
      const l = document.createElement("a");
      l.href = u;
      l.download = `ig-${socOne.source.id}.jpg`;
      l.click();
      setTimeout(() => URL.revokeObjectURL(u), 5000);
    });
  }
  if (b.dataset.pub) {
    const [work, no, on] = b.dataset.pub.split(":");
    return void act(() => api("/api/admin/publish", { work, nos: [Number(no)], published: on === "1" }), on === "1" ? "已公開" : "已下架");
  }
  if (b.dataset.edit) {
    const [work, no] = b.dataset.edit.split(":");
    void (async () => {
      const { chapter } = await api(`/api/admin/chapter?work=${encodeURIComponent(work)}&no=${no}`);
      document.getElementById("editor")!.innerHTML = `<form class="box" id="edit-form" data-slug="${esc(work)}" data-no="${no}"><h3>編輯第 ${no} 章</h3>
        <input type="text" name="title" value="${esc(chapter.title)}"><textarea name="body" style="min-height:420px">${esc(chapter.body)}</textarea>
        <button class="btn primary">儲存</button> <button class="btn" type="button" data-chdel="${esc(work)}:${no}">刪除這一章</button></form>`;
      document.getElementById("editor")!.scrollIntoView();
    })();
    return;
  }
  if (b.dataset.chdel) {
    if (!confirm("確定刪除這一章？")) return;
    const [work, no] = b.dataset.chdel.split(":");
    return void act(() => api("/api/admin/chapter-delete", { work, no: Number(no) }), "已刪除");
  }
  if (b.dataset.del) {
    if (!confirm("刪除這則發言？")) return;
    return void act(() => api("/api/admin/post-delete", { id: Number(b.dataset.del) }), "已刪除");
  }
  if (b.dataset.mute) {
    const days = prompt("禁言幾天？（留空＝永久，0＝解除）");
    if (days === null) return;
    const reason = days.trim() === "0" ? "" : prompt("原因（玩家看得到）") ?? "";
    if (days.trim() === "0") return void act(() => api("/api/admin/unmute", { uid: b.dataset.mute }), "已解除禁言");
    return void act(() => api("/api/admin/mute", { uid: b.dataset.mute, days: days.trim() ? Number(days) : null, reason }), "已禁言");
  }
  const grantMany = (uids: string[]) =>
    void act(async () => {
      let ok = 0;
      const bad: string[] = [];
      for (const uid of uids) {
        const r = await api("/api/admin/grant", { uid });
        for (const x of r.results) x.ok ? ok++ : bad.push(`${x.game}：${x.reason}`);
      }
      setTimeout(() => (document.getElementById("msg")!.textContent = `開通 ${ok} 筆${bad.length ? `，失敗 ${bad.length} 筆（${bad.slice(0, 3).join("；")}）` : ""}`));
    }, "放行完成");
  if (b.dataset.grant) return grantMany([b.dataset.grant]);
  if (b.id === "grant-all") {
    const uids = (data.accounts as any[]).filter((a) => data.gameRequests.some((r: any) => r.uid === a.uid && r.status !== "granted")).map((a) => a.uid);
    if (uids.length && confirm(`放行 ${uids.length} 人？`)) grantMany(uids);
    return;
  }
  if (b.id === "grant-sel") {
    const uids = Array.from(root.querySelectorAll<HTMLInputElement>(".gsel:checked")).map((x) => x.value);
    if (uids.length) grantMany(uids);
    return;
  }
  if (b.id === "import-titles") {
    return void act(async () => {
      const r = await api("/api/admin/import-titles", {});
      const names = new Map<string, string>(data.worlds.map((w: any) => [w.id, w.name]));
      const out = r.results.map((x: any) => `${names.get(x.game) ?? x.game}：${x.error ? `失敗（${x.error}）` : `新加 ${x.added}、本來就有 ${x.had}${x.missing ? `、平台沒帳號 ${x.missing}` : ""}`}`).join("；");
      setTimeout(() => (document.getElementById("titles-out")!.textContent = out || "沒有開放中的遊戲"));
    }, "匯入完成");
  }
  if (b.dataset.import) {
    return void act(async () => {
      const r = await api("/api/admin/import-guanzhu", {});
      const out = !r.found ? "找不到館主的帳號資料表。" : `搬進 ${r.added} 人${r.skipped.length ? `，跳過 ${r.skipped.length} 人（撞名：${r.skipped.map((x: any) => x.nickname).join("、")}）` : ""}。`;
      setTimeout(() => (document.getElementById("import-out")!.textContent = out));
    }, "匯入完成");
  }
  if (b.dataset.ban) {
    const [uid, on] = b.dataset.ban.split(":");
    const reason = on === "1" ? prompt("停用原因（玩家看得到）") : "";
    if (reason === null) return;
    return void act(() => api("/api/admin/ban", { uid, banned: on === "1", reason }), on === "1" ? "已停用" : "已恢復");
  }
  if (b.dataset.op) {
    e.preventDefault();
    const id = Number((document.querySelector<HTMLInputElement>("#thread-form [name=id]")!).value);
    const op = b.dataset.op;
    const patch = op === "pin" ? { pinned: true } : op === "unpin" ? { pinned: false } : op === "lock" ? { locked: true } : op === "unlock" ? { locked: false } : { deleted: true };
    if (op === "delete" && !confirm("刪除整篇文章？")) return;
    return void act(() => api("/api/admin/thread", { id, ...patch }), "已更新");
  }
});

void (async () => {
  const m = await me();
  if (!m) return void (root.innerHTML = `<p><a href="/account">請先登入</a>。</p>`);
  if (!m.admin) return void (root.innerHTML = `<p class="err">這個帳號沒有後台權限。</p>`);
  await load().catch((x) => (root.innerHTML = `<p class="err">${esc(x.message)}</p>`));
})();
