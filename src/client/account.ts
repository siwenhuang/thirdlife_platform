// 每一頁都載入：右上角顯示登入狀態；在 /account 頁面時畫出帳號頁（Google 登入就是註冊）。
import { api, esc, me, signIn, signOut, type Me } from "./session.ts";

const nav = document.getElementById("nav-me");

function nickForm(m: Me | null, err = ""): string {
  const cur = m?.account?.nickname ?? "";
  return `<form class="box" id="nick-form">
    <label>${cur ? "修改暱稱" : "取一個暱稱"}</label>
    <input type="text" id="nick" maxlength="12" value="${esc(cur)}" placeholder="2～12 個字，中文、英數字或底線" autocomplete="off">
    <p class="note">暱稱就是你在第三人生的名字，會跟著你走進每一個世界，全系列不能重複。</p>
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
  const m = await me();
  if (!m) {
    root.innerHTML = `<p>用 Google 帳號登入，就完成註冊。帳號和《我是大俠》《我是館主》共用。</p>
      <button class="btn primary" id="login">Google 登入</button><p class="err" id="login-err"></p>
      <p class="note">登入即表示你同意遵守討論區的使用規則。未滿十八歲請在法定代理人同意後使用。</p>`;
    document.getElementById("login")!.addEventListener("click", () => signIn().catch((e) => (document.getElementById("login-err")!.textContent = "登入沒有完成：" + e.message)));
    return;
  }
  const a = m.account;
  const back = backUrl();
  root.innerHTML = `${a && back && !a.banned ? `<div class="box"><p>註冊好了，現在可以回到遊戲開通。</p><a class="btn primary" href="${esc(back)}">回到遊戲</a></div>` : ""}${
    a
      ? `<div class="card"><h3>${esc(a.nickname)}</h3><p class="note">加入於 ${new Date(a.createdAt).toLocaleDateString("zh-TW")}</p>
        ${a.banned ? `<p class="err">帳號已停用：${esc(a.banReason)}</p>` : ""}
        <p>稱號：${a.titles.length ? a.titles.map((t) => `<span class="chip">${esc(t)}</span>`).join("") : '<span class="note">還沒有稱號，到各個世界去拿吧。</span>'}</p>
        <p class="note">前世紀錄：還沒有。角色在任何世界結束一段人生，都會記在這裡。</p></div>`
      : `<p>歡迎，${esc(m.googleName || "旅人")}。最後一步：</p>`
  }${nickForm(m)}
  <p style="margin-top:24px">${m.admin ? '<a href="/admin">進入後台</a>　' : ""}<a href="#" id="logout">登出</a></p>`;
  document.getElementById("logout")!.addEventListener("click", (e) => {
    e.preventDefault();
    void signOut();
  });
  document.getElementById("nick-form")!.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = document.getElementById("nick-err")!;
    err.textContent = "";
    try {
      await api("/api/me", { nickname: (document.getElementById("nick") as HTMLInputElement).value });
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
