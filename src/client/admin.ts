// 後台：帳號、討論區、原著小說。只有 ADMIN_EMAILS 裡的帳號進得來（伺服器每個 API 都會再檢查）。
import { api, esc, me } from "./session.ts";

const root = document.getElementById("admin-app")!;
let data: any;
let tab = location.hash.slice(1) || "novel";

const fmt = (t: number | null) => (t ? new Date(t).toLocaleString("zh-TW", { hour12: false }) : "");

async function load() {
  data = await api("/api/admin/overview");
  render();
}

function tabs() {
  const t = [
    ["novel", "原著小說"],
    ["forum", "討論區"],
    ["accounts", "帳號"],
  ];
  return `<div class="tabs">${t.map(([k, v]) => `<button data-tab="${k}" class="${tab === k ? "on" : ""}">${v}</button>`).join("")}</div><p class="ok" id="msg"></p><p class="err" id="err"></p>`;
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

function accountsTab(): string {
  const rows = data.accounts
    .map((a: any) => `<tr><td>${esc(a.nickname)}</td><td class="note">${esc(a.email)}</td><td class="note">${fmt(a.createdAt)}</td><td class="note">${fmt(a.lastAt)}</td>
      <td>${a.banned ? `<span class="err">停用：${esc(a.banReason)}</span> <button class="btn" data-ban="${esc(a.uid)}:0">恢復</button>` : `<button class="btn" data-ban="${esc(a.uid)}:1">停用</button>`} <button class="btn" data-mute="${esc(a.uid)}">禁言</button></td></tr>`)
    .join("");
  return `<div class="box"><h3>匯入館主玩家</h3><p class="note">把《我是館主》已經取了暱稱的玩家搬進平台帳號，他們不用再註冊一次。已經在平台的會跳過；暱稱和平台上別人撞名的也跳過，那些人要自己到平台取暱稱。可以重複按。</p><button class="btn" data-import="guanzhu">匯入</button><p class="note" id="import-out"></p></div>
  <p class="note">共 ${data.accounts.length} 個帳號（最多列 200 個）。</p><table class="tbl"><tr><th>暱稱</th><th>Email</th><th>註冊</th><th>最近</th><th></th></tr>${rows}</table>`;
}

function render() {
  root.innerHTML = tabs() + (tab === "novel" ? novelTab() : tab === "forum" ? forumTab() : accountsTab());
  root.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      tab = b.dataset.tab!;
      location.hash = tab;
      render();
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
  if (f.id === "edit-form")
    return void act(() => api("/api/admin/chapter", { work: f.dataset.slug, no: Number(f.dataset.no), title: fd.get("title"), body: fd.get("body") }), "這一章已更新");
});

root.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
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
