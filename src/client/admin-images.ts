// 後台「產圖」分頁：批次列表、新批次（貼 jobs.json 或請 Claude 起草）、審圖（AI 分數與首選、選用／不要／重產）、
// 專案風格說明與參考圖。伺服器 API 是 /api/admin/img-*，和 AI 代理同一套（核心 platform/IMAGE_GEN.md）。
import { api, apiBlobUrl, esc } from "./session.ts";

const ASPECTS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
const STATUS: Record<string, string> = { generating: "產圖中", reviewing: "AI 審圖中", ready: "等人選", picked: "已選定", needs_human: "AI 覺得都不行", failed: "產圖失敗" };
const DEC: Record<string, string> = { approve: "已選用", reject: "不要" };

let el: HTMLElement;
let view = "list"; // list | new | styles | <批次編號>
let st: any = null; // img-status
let batches: any[] = [];
let one: any = null; // 正在看的那一批
let draft = ""; // 新批次的 JSON
let timer: number | undefined;
const blobs = new Map<string, string>();

const fmt = (t: number | null) => (t ? new Date(t).toLocaleString("zh-TW", { hour12: false }) : "");
const say = (ok: string, err = "") => {
  const m = document.getElementById("msg");
  const e = document.getElementById("err");
  if (m) m.textContent = ok;
  if (e) e.textContent = err;
};

export async function mountImages(root: HTMLElement, sub: string) {
  el = root;
  view = sub || "list";
  if (!el.dataset.bound) {
    el.dataset.bound = "1";
    el.addEventListener("click", onClick);
    el.addEventListener("submit", onSubmit);
  }
  await load();
}

function go(v: string) {
  view = v;
  location.hash = v === "list" ? "images" : `images:${v}`;
  void load();
}

async function load() {
  clearTimeout(timer);
  try {
    st = await api("/api/admin/img-status");
    if (view === "list") batches = (await api("/api/admin/img-batches")).batches;
    else if (/^\d+$/.test(view)) one = await api(`/api/admin/img-batch?id=${view}`);
    render();
  } catch (x: any) {
    el.innerHTML = `<p class="err">${esc(x.message)}</p>`;
    return;
  }
  // 還在產圖或審圖：每 6 秒自動更新
  if (/^\d+$/.test(view) && one?.jobs.some((j: any) => j.status === "generating" || j.status === "reviewing")) timer = window.setTimeout(() => void load(), 6000);
}

function header(): string {
  const warn = [!st.generate ? "還不能產圖（沒有設定 IMG_BUCKET）" : "", !st.claude ? "沒有設定 Claude（ANTHROPIC_API_KEY）：不會審圖、不能起草" : ""].filter(Boolean);
  return `<div class="tbtns"><button class="btn${view === "list" ? " primary" : ""}" data-iv="list">批次</button> <button class="btn${view === "new" ? " primary" : ""}" data-iv="new">新批次</button> <button class="btn${view === "styles" ? " primary" : ""}" data-iv="styles">風格說明與參考圖</button></div>
  <p class="note">產圖：${esc(st.model ?? "未設定")}　審圖：${esc(st.reviewModel ?? "未設定")}　起草：${esc(st.draftModel ?? "未設定")}</p>${warn.map((w) => `<p class="err">${esc(w)}</p>`).join("")}`;
}

function listView(): string {
  if (!batches.length) return '<p class="note">還沒有批次。按「新批次」開始。</p>';
  const rows = batches
    .map((b) => {
      const jobs = Object.entries(b.jobs as Record<string, number>).map(([k, v]) => `${STATUS[k] ?? k} ${v}`).join("、");
      return `<tr><td><a href="#images:${b.id}" data-iv="${b.id}">${esc(b.project)} / ${esc(b.name)}</a></td><td>${esc(b.purpose)}</td><td>${esc(jobs)}</td><td>${b.images}</td><td>${b.claudeUsd ? `US$${b.claudeUsd.toFixed(3)}` : ""}</td><td>${b.autoPick ? "AI 直接選" : ""}</td><td class="note">${esc(b.createdBy)}<br>${fmt(b.createdAt)}</td></tr>`;
    })
    .join("");
  return `<table class="tbl"><tr><th>批次</th><th>用途</th><th>各組</th><th>張數</th><th>Claude</th><th></th><th>建立</th></tr>${rows}</table>`;
}

function newView(): string {
  const projects = [...new Set([...(st.styles as any[]).map((s) => s.project), ...batches.map((b) => b.project), "wulin-rpg", "wulin-guanzhu", "thirdlife-comic"])];
  return `<datalist id="img-projects">${projects.map((p) => `<option value="${esc(p)}">`).join("")}</datalist>
  <form class="box" id="img-draft"><h3>請 Claude 起草</h3>
    <p class="note">打一句需求，Claude 照這個專案的風格說明寫成批次檔，你看過再送出。</p>
    <label>專案 <input name="project" list="img-projects" required placeholder="wulin-rpg"></label>
    <label>批號 <input name="batch" placeholder="n002"></label>
    <label>每組張數 <input name="n" type="number" min="1" max="8" value="4" style="width:70px"></label>
    <label>比例 <select name="aspect"><option value="">照風格預設</option>${ASPECTS.map((a) => `<option>${a}</option>`).join("")}</select></label>
    <textarea name="brief" required placeholder="例：林曉在萬華夜市吃宵夜，直向，夜景霓虹"></textarea>
    <button class="btn primary"${st.claude ? "" : " disabled"}>起草</button></form>
  <form class="box" id="img-new"><h3>送出批次</h3>
    <p class="note">貼上 ai-image-studio 的 jobs.json（同格式），或用上面起草的結果。參考圖要先到「風格說明與參考圖」上傳。</p>
    <textarea name="spec" style="min-height:320px;font-family:monospace;font-size:13px" required>${esc(draft)}</textarea>
    <label><input type="checkbox" name="review"${st.claude ? " checked" : " disabled"}> 產完交給 Claude 審圖</label>
    <label><input type="checkbox" name="autoPick"${st.claude ? "" : " disabled"}> AI 直接選用首選</label>
    <label>全部不合格時 AI 自動重產 <input name="maxRounds" type="number" min="0" max="5" value="2" style="width:60px"> 輪</label>
    <div><button class="btn primary"${st.generate ? "" : " disabled"}>送出產圖</button></div></form>`;
}

function stylesView(): string {
  const list = (st.styles as any[]).map((s) => styleForm(s)).join("");
  return `${list}${styleForm(null)}
  <form class="box" id="img-ref"><h3>上傳參考圖</h3>
    <p class="note">路徑照 repo 裡的寫（例：art/raw/style_base.png），批次檔的 refs 寫同一個路徑就會用到。</p>
    <label>專案 <input name="project" required placeholder="wulin-guanzhu"></label>
    <label>路徑 <input name="path" required placeholder="art/raw/style_base.png" style="width:280px"></label>
    <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required>
    <button class="btn primary">上傳</button><p class="note" id="ref-list"></p></form>`;
}
function styleForm(s: any): string {
  const df = s?.defaults ?? {};
  return `<form class="box img-style"><h3>${s ? esc(s.project) : "新增專案的風格說明"}</h3>
    ${s ? `<input type="hidden" name="project" value="${esc(s.project)}">` : `<label>專案 <input name="project" required placeholder="wulin-rpg"></label>`}
    <textarea name="guide" placeholder="畫風、固定要加在 prompt 裡的段落、禁止事項……（英文段落請原文貼上，Claude 起草時會逐字放進每個 prompt）">${esc(s?.guide ?? "")}</textarea>
    <label>預設比例 <select name="aspect"><option value="">—</option>${ASPECTS.map((a) => `<option${df.aspect_ratio === a ? " selected" : ""}>${a}</option>`).join("")}</select></label>
    <label>尺寸 <select name="size"><option value="">—</option>${["1K", "2K", "4K"].map((a) => `<option${df.image_size === a ? " selected" : ""}>${a}</option>`).join("")}</select></label>
    <label>每組張數 <input name="n" type="number" min="1" max="8" value="${esc(df.n ?? "")}" style="width:60px"></label>
    <label>預設參考圖 <input name="refs" value="${esc((df.refs ?? []).join(", "))}" placeholder="art/raw/style_base.png" style="width:280px"></label>
    ${s ? `<button class="btn" type="button" data-refs="${esc(s.project)}">看參考圖</button> ` : ""}<button class="btn primary">儲存</button></form>`;
}

function batchView(): string {
  if (!one) return '<p class="note">載入中…</p>';
  const b = one.batch;
  const hasBest = one.jobs.some((j: any) => j.items.some((i: any) => i.ai?.best) && !j.items.some((i: any) => i.decision === "approve"));
  const jobs = one.jobs.map(jobView).join("");
  return `<h3>${esc(b.project)} / ${esc(b.name)}</h3><p>${esc(b.purpose)}</p>
  <p class="note">${esc(b.createdBy)}　${fmt(b.createdAt)}　產成功 ${b.images} 張　${b.claudeUsd ? `Claude 約 US$${b.claudeUsd.toFixed(3)}` : ""}</p>
  <div class="tbtns">${hasBest ? `<button class="btn primary" data-accept="all">還沒選的組都用 AI 首選</button> ` : ""}<label><input type="checkbox" id="img-auto"${b.autoPick ? " checked" : ""}> 之後審完直接選用 AI 首選</label> <button class="btn" data-decisions="1">下載 decisions.json</button> <button class="btn" data-reload="1">重新整理</button></div>
  ${jobs}`;
}
function jobView(j: any): string {
  const cards = j.items
    .slice()
    .reverse()
    .map((i: any) => {
      const ai = i.ai ? `<span class="imgscore${i.ai.pass ? " pass" : ""}">${i.ai.best ? "★ " : ""}${i.ai.score} 分</span>` : "";
      const pic = i.status === "done" ? `<img data-src="${esc(i.url.thumb)}" data-full="${esc(i.url.full)}" alt="${esc(i.file)}" title="點開看原圖">` : `<div class="imgph">${i.status === "failed" ? `失敗：${esc(i.error)}` : i.status === "running" ? "產圖中…" : "排隊中…"}</div>`;
      const btns = i.status === "done" ? `<button class="btn${i.decision === "approve" ? " primary" : ""}" data-pick="${i.id}:approve">選用</button><button class="btn" data-pick="${i.id}:reject">不要</button>${i.decision ? `<button class="btn" data-pick="${i.id}:">清除</button>` : ""}` : "";
      return `<div class="imgcard dec-${i.decision || "none"}">${pic}<div class="imgmeta"><b>第 ${i.round} 輪 #${i.k}</b> ${ai} ${i.decision ? `<span class="chip">${DEC[i.decision]}</span>` : ""}</div>${i.ai ? `<p class="note">${esc(i.ai.note)}</p>` : ""}${i.decision && i.note ? `<p class="note">${esc(i.by)}：${esc(i.note)}</p>` : ""}<div class="imgbtns">${btns}</div></div>`;
    })
    .join("");
  const busy = j.status === "generating" || j.status === "reviewing";
  return `<section class="imgjob"><h4>${esc(j.name)} <span class="note">${esc(j.id)}</span> <span class="chip">${STATUS[j.status] ?? j.status}</span></h4>
    ${j.summary ? `<p class="note">${esc(j.summary)}</p>` : ""}
    <div class="imggrid">${cards}</div>
    <details><summary class="note">prompt（第 ${j.round} 輪）與重產</summary><form class="img-retry" data-job="${esc(j.id)}"><textarea name="prompt" style="min-height:140px;font-size:13px">${esc(j.prompt)}</textarea>
    <label>張數 <input name="n" type="number" min="1" max="8" value="${j.n}" style="width:60px"></label> <button class="btn"${busy ? " disabled" : ""}>用這個 prompt 重產一輪</button></form></details></section>`;
}

function render() {
  el.innerHTML = `${header()}${view === "list" ? listView() : view === "new" ? newView() : view === "styles" ? stylesView() : batchView()}`;
  // 縮圖帶權杖下載
  el.querySelectorAll<HTMLImageElement>("img[data-src]").forEach((img) => {
    const src = img.dataset.src!;
    const hit = blobs.get(src);
    if (hit) img.src = hit;
    else
      void apiBlobUrl(src).then((u) => {
        blobs.set(src, u);
        img.src = u;
      }, () => (img.alt = "縮圖載入失敗"));
  });
}

async function act(fn: () => Promise<unknown>, ok: string) {
  try {
    await fn();
    await load();
    say(ok);
  } catch (x: any) {
    say("", x.message);
  }
}

function onClick(e: Event) {
  const t = e.target as HTMLElement;
  const img = t.closest<HTMLImageElement>("img[data-full]");
  if (img) {
    const w = window.open("", "_blank");
    void apiBlobUrl(img.dataset.full!).then((u) => (w ? (w.location.href = u) : window.open(u, "_blank")));
    return;
  }
  const b = t.closest<HTMLElement>("[data-iv],[data-pick],[data-accept],[data-decisions],[data-reload],[data-refs]");
  if (t.id === "img-auto") return void act(() => api("/api/admin/img-flags", { batch: one.batch.id, autoPick: (t as HTMLInputElement).checked }), "已更新");
  if (!b) return;
  e.preventDefault();
  if (b.dataset.iv) return go(b.dataset.iv);
  if (b.dataset.reload) return void load();
  if (b.dataset.pick) {
    const [id, decision] = b.dataset.pick.split(":");
    return void act(() => api("/api/admin/img-pick", { batch: one.batch.id, picks: [{ item: Number(id), decision }] }), decision === "approve" ? "已選用" : decision ? "已標記不要" : "已清除");
  }
  if (b.dataset.accept) return void act(() => api("/api/admin/img-pick", { batch: one.batch.id, acceptAi: true }), "已採用 AI 首選");
  if (b.dataset.decisions)
    return void (async () => {
      const r = await api(`/api/admin/img-decisions?id=${one.batch.id}`);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(r.decisions, null, 1)], { type: "application/json" }));
      a.download = `${r.batch}-decisions.json`;
      a.click();
    })();
  if (b.dataset.refs)
    return void (async () => {
      const r = await api(`/api/admin/img-refs?project=${encodeURIComponent(b.dataset.refs!)}`);
      const out = document.getElementById("ref-list")!;
      out.textContent = `${b.dataset.refs} 的參考圖：${r.refs.map((x: any) => x.path).join("、") || "（沒有）"}`;
      out.scrollIntoView();
    })();
}

function onSubmit(e: Event) {
  const f = e.target as HTMLFormElement;
  e.preventDefault();
  const fd = new FormData(f);
  if (f.id === "img-draft")
    return void (async () => {
      say("Claude 起草中…（大約半分鐘）");
      try {
        const r = await api("/api/admin/img-draft", { project: fd.get("project"), brief: fd.get("brief"), batch: fd.get("batch") || undefined, n: Number(fd.get("n")), aspect_ratio: fd.get("aspect") || undefined });
        draft = JSON.stringify(r.spec, null, 1);
        render();
        say(`起草好了（Claude 約 US$${r.usage.usd.toFixed(3)}），看過再送出。${r.spec.batch ? "" : "記得填批號（batch）。"}`);
      } catch (x: any) {
        say("", x.message);
      }
    })();
  if (f.id === "img-new") {
    let spec: unknown;
    try {
      spec = JSON.parse(String(fd.get("spec")));
    } catch {
      return say("", "批次檔不是正確的 JSON");
    }
    draft = String(fd.get("spec"));
    return void (async () => {
      try {
        const r = await api("/api/admin/img-batch", { spec, review: fd.get("review") === "on", autoPick: fd.get("autoPick") === "on", maxRounds: Number(fd.get("maxRounds")) });
        draft = "";
        go(String(r.batch.id));
        say(`已送出 ${r.images} 張`);
      } catch (x: any) {
        say("", x.message);
      }
    })();
  }
  if (f.classList.contains("img-retry")) return void act(() => api("/api/admin/img-retry", { batch: one.batch.id, job: f.dataset.job, prompt: fd.get("prompt"), n: Number(fd.get("n")) }), "已排入重產");
  if (f.classList.contains("img-style")) {
    const refs = String(fd.get("refs") ?? "").split(/[,\s]+/).filter(Boolean);
    const defaults: any = { refs };
    if (fd.get("aspect")) defaults.aspect_ratio = fd.get("aspect");
    if (fd.get("size")) defaults.image_size = fd.get("size");
    if (fd.get("n")) defaults.n = Number(fd.get("n"));
    return void act(() => api("/api/admin/img-style", { project: fd.get("project"), guide: fd.get("guide"), defaults }), "風格說明已儲存");
  }
  if (f.id === "img-ref") {
    const file = fd.get("file") as File;
    return void act(async () => {
      const data = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.onerror = () => rej(new Error("讀不到檔案"));
        r.readAsDataURL(file);
      });
      await api("/api/admin/img-ref", { project: fd.get("project"), path: fd.get("path"), data });
    }, "參考圖已上傳");
  }
}
