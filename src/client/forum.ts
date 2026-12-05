// 討論區：發新文章、回覆、按讚。內容由伺服器整頁產生，這裡只補需要登入的動作。
import { api, esc, me } from "./session.ts";

function needLogin(el: HTMLElement, what: string, hasLogin: boolean) {
  el.innerHTML = `<p class="note" style="margin-top:20px">${hasLogin ? `<a href="/account">先取一個暱稱</a>才能${what}。` : `<a href="/account">登入</a>後才能${what}。`}</p>`;
}

function form(id: string, withTitle: boolean, button: string, tags: [string, string][] = [], tag = ""): string {
  const pick = withTitle && tags.length
    ? `<label class="note">針對哪個遊戲 <select name="tag"><option value="">不限（全系列）</option>${tags.map(([k, v]) => `<option value="${esc(k)}"${k === tag ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>`
    : "";
  return `<form class="box" id="${id}">
    ${withTitle ? '<input type="text" name="title" maxlength="40" placeholder="標題（40 字內）">' : ""}${pick}
    <textarea name="body" maxlength="2000" placeholder="內容（2000 字內，暫不開放連結）"></textarea>
    <button class="btn primary">${button}</button><p class="err"></p>
  </form>`;
}

async function bind(f: HTMLFormElement, send: (fd: FormData) => Promise<{ id: number }>, after: (id: number) => void) {
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = f.querySelector(".err")!;
    const btn = f.querySelector("button")!;
    err.textContent = "";
    btn.disabled = true;
    try {
      after((await send(new FormData(f))).id);
    } catch (x: any) {
      err.textContent = x.message;
      btn.disabled = false;
    }
  });
}

void (async () => {
  const m = await me();
  const member = !!m?.account && !m.account.banned;

  const nw = document.getElementById("forum-new");
  if (nw) {
    if (!member) needLogin(nw, "發文", !!m);
    else {
      const tags: [string, string][] = JSON.parse(nw.dataset.tags || "[]");
      nw.innerHTML = `<h3 style="margin-top:28px">發新文章</h3>${form("new-form", true, "發文", tags, nw.dataset.tag ?? "")}`;
      await bind(document.getElementById("new-form") as HTMLFormElement, (fd) => api("/api/forum/thread", { board: Number(nw.dataset.board), title: fd.get("title"), body: fd.get("body"), tag: fd.get("tag") ?? "" }), (id) => (location.href = `/forum/t/${id}`));
    }
  }

  const rp = document.getElementById("forum-reply");
  if (rp && rp.dataset.locked !== "1") {
    if (!member) needLogin(rp, "回覆", !!m);
    else {
      rp.innerHTML = form("reply-form", false, "回覆");
      await bind(document.getElementById("reply-form") as HTMLFormElement, (fd) => api("/api/forum/reply", { thread: Number(rp.dataset.thread), body: fd.get("body") }), (id) => {
        location.hash = `p${id}`;
        location.reload();
      });
    }
  }

  // 管理員：這一篇發到社群的捷徑
  const fa = document.getElementById("forum-admin");
  if (fa && m?.admin) fa.hidden = false;

  // 按讚：標出自己按過的
  if (rp && m) {
    const mine = member ? (await api<{ ids: number[] }>(`/api/forum/liked?thread=${rp.dataset.thread}`).catch(() => ({ ids: [] }))).ids : [];
    document.querySelectorAll<HTMLButtonElement>("[data-like]").forEach((b) => {
      const id = Number(b.dataset.like);
      if (mine.includes(id)) b.classList.add("on");
      const own = b.closest<HTMLElement>(".post")?.dataset.uid === m.account?.uid;
      if (!member || own) return;
      b.addEventListener("click", async () => {
        try {
          const r = await api<{ likes: number; liked: boolean }>("/api/forum/like", { post: id });
          b.classList.toggle("on", r.liked);
          b.querySelector("span")!.textContent = String(r.likes);
        } catch (x: any) {
          alert(esc(x.message));
        }
      });
    });
  }
})();
