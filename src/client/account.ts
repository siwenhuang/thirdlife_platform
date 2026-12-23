// 每一頁都載入：右上角顯示登入狀態；在 /account 頁面時畫出帳號頁（Google 登入就是註冊）。
import { api, esc, me, signIn, signOut, type Me } from "./session.ts";

const nav = document.getElementById("nav-me");

interface GameInfo { worlds: { id: string; name: string }[]; requests: { game: string; status: string; note: string }[] }
const STATUS: Record<string, string> = { pending: "等待放行", granted: "已開通", failed: "開通失敗，等管理員重試" };

function gamePick(g: GameInfo | null): string {
  if (!g?.worlds.length) return "";
  return `<label>順便申請遊戲權限</label><div id="game-pick">${g.worlds.map((w) => `<label style="display:block"><input type="checkbox" name="games" value="${esc(w.id)}"> ${esc(w.name)}</label>`).join("")}</div>
    <p class="note">勾選的遊戲會排進管理員的放行清單，放行後自動開通，不用到各遊戲再申請。</p>`;
}
function gameStatus(g: GameInfo | null): string {
  if (!g?.worlds.length) return "";
  const mine = new Map(g.requests.map((r) => [r.game, r]));
  const rows = g.worlds.map((w) => {
    const r = mine.get(w.id);
    return `<li>${esc(w.name)}：${r ? `${STATUS[r.status] ?? r.status}${r.status === "failed" && r.note ? `（${esc(r.note)}）` : ""}` : `<label><input type="checkbox" name="more" value="${esc(w.id)}"> 申請權限</label>`}</li>`;
  });
  return `<form class="box" id="games-form"><h3>遊戲權限</h3><ul>${rows.join("")}</ul>${g.worlds.some((w) => !mine.has(w.id)) ? '<button class="btn">送出申請</button><p class="err" id="games-err"></p>' : ""}</form>`;
}

function nickForm(m: Me | null, err = "", g: GameInfo | null = null): string {
  const cur = m?.account?.nickname ?? "";
  return `<form class="box" id="nick-form">
    <label>${cur ? "修改暱稱" : "取一個暱稱"}</label>
    <input type="text" id="nick" maxlength="12" value="${esc(cur)}" placeholder="2～12 個字，中文、英數字或底線" autocomplete="off">
    <p class="note">暱稱就是你在第三人生的名字，會跟著你走進每一個世界，全系列不能重複。</p>
    ${cur ? "" : gamePick(g)}
    <button class="btn primary">${cur ? "儲存" : "完成註冊"}</button>
    <p class="err" id="nick-err">${esc(err)}</p>
  </form>`;
}

// 從遊戲過來註冊的（?back=遊戲網址）：註冊好以後給一顆「回到遊戲」。只認第三人生自己的網站。
const BACK_OK = /^https:\/\/(([a-z0-9-]+\.)?thirdlifegame\.app|wulin-rpg\.web\.app)(\/|$)/;
function backUrl(): string | null {
  const b = new URLSearchParams(location.search).get("back") ?? "";
  return BACK_OK.test(b) ? b : null;
}

async function renderAccount(root: HTMLElement) {
  const claim = location.hash.match(/^#rpg-play=([0-9a-f]{64})$/)?.[1];
  const m = await me();
  if (!m) {
    root.innerHTML = `<p>用 Google 帳號登入，就完成註冊。帳號和《我是大俠》《我是館主》共用。</p>
      <button class="btn primary" id="login">Google 登入</button><p class="err" id="login-err"></p>
      <p class="note">登入即表示你同意遵守討論區的使用規則。未滿十八歲請在法定代理人同意後使用。</p>`;
    document.getElementById("login")!.addEventListener("click", () => signIn().catch((e) => (document.getElementById("login-err")!.textContent = "登入沒有完成：" + e.message)));
    return;
  }
  const a = m.account;
  if (claim) {
    root.innerHTML = `<section class="box"><h2>大俠 RPG・綁定完整版</h2>
      <p>目前的 Google 帳號為 <strong id="play-user"></strong>。</p>
      <p>只有在你剛從自己的 Android 遊戲開啟此頁時才確認。每份授權只能綁定一個帳號，無須再次付款。請勿分享此連結。</p>
      <button class="btn primary" id="bind-play">確認綁定</button> <button class="btn" id="switch-play">切換帳號</button>
      <p id="play-feedback" role="status"></p></section>`;
    const info = await api("/api/rpg/play/status").catch(()=>null);
    document.getElementById("play-user")!.textContent = info?.email || m.googleName;
    document.getElementById("switch-play")!.onclick = () => void signOut();
    const btn = document.getElementById("bind-play") as HTMLButtonElement;
    btn.disabled = !info?.email;
    const msg = document.getElementById("play-feedback")!;
    if (btn.disabled) msg.textContent = "無法確認帳號，請重新登入。";
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const result = await api("/api/rpg/play/bind",{claim,email:info.email});
        if (!result.owned) throw Error("請重新驗證");
        history.replaceState(null,"",location.pathname);
        root.innerHTML = '<h2>已解鎖大俠 RPG 完整版</h2><a class="btn primary" href="/rpg/">進入網頁版</a>';
      } catch (e:any) { msg.textContent = e.message; btn.disabled=false; }
    };
    return;
  }
  const g: GameInfo | null = await api("/api/me/games").catch(() => null);
  const play = await api("/api/rpg/play/status").catch(()=>null);
  const back = backUrl();
  root.innerHTML = `${a && back && !a.banned ? `<div class="box"><p>註冊好了，現在可以回到遊戲開通。</p><a class="btn primary" href="${esc(back)}">回到遊戲</a></div>` : ""}${
    a
      ? `<div class="card"><h3>${esc(a.nickname)}</h3><p class="note">加入於 ${new Date(a.createdAt).toLocaleDateString("zh-TW")}</p>
        ${a.banned ? `<p class="err">帳號已停用：${esc(a.banReason)}</p>` : ""}
        <p>稱號：${a.titles.length ? a.titles.map((t) => `<span class="chip">${esc(t)}</span>`).join("") : '<span class="note">還沒有稱號，到各個世界去拿吧。</span>'}</p>
        <p class="note">前世紀錄：還沒有。角色在任何世界結束一段人生，都會記在這裡。</p></div>`
      : `<p>歡迎，${esc(m.googleName || "旅人")}。最後一步：</p>`
  }${play?.owned ? '<section class="box"><h3>大俠 RPG・已綁定 Google Play</h3><a class="btn" href="/rpg/">進入完整版</a></section>' : ""}${a ? gameStatus(g) : ""}${nickForm(m, "", g)}
  <p style="margin-top:24px">${m.admin ? '<a href="/admin">進入後台</a>　' : ""}<a href="#" id="logout">登出</a></p>`;
  document.getElementById("logout")!.addEventListener("click", (e) => {
    e.preventDefault();
    void signOut();
  });
  document.getElementById("games-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const games = Array.from(document.querySelectorAll<HTMLInputElement>("#games-form [name=more]:checked")).map((x) => x.value);
    try {
      await api("/api/me/games", { games });
      location.reload();
    } catch (x: any) {
      document.getElementById("games-err")!.textContent = x.message;
    }
  });
  document.getElementById("nick-form")!.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = document.getElementById("nick-err")!;
    err.textContent = "";
    try {
      await api("/api/me", { nickname: (document.getElementById("nick") as HTMLInputElement).value, games: Array.from(document.querySelectorAll<HTMLInputElement>("#game-pick [name=games]:checked")).map((x) => x.value) });
      location.reload();
    } catch (x: any) {
      err.textContent = x.message;
    }
  });
}

void (async () => {
  const m = await me();
  if (nav) {
    if (m?.account) nav.textContent = m.account.nickname;
    else if (m) nav.textContent = "完成註冊";
  }
  const root = document.getElementById("account-app");
  if (root) await renderAccount(root);
})();
