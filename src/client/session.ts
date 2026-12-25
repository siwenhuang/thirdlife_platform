// 瀏覽器端的登入：沿用大俠的 Firebase Google 登入（和《我是大俠》《我是館主》共用帳號）。
// 開發模式（DEV_AUTH）改成輸入代號。

declare global {
  interface Window {
    TL: { firebase: { apiKey: string; authDomain: string; projectId: string } | null; dev: boolean };
  }
}

const FIREBASE = "https://www.gstatic.com/firebasejs/10.12.2";
export const esc = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface Account {
  uid: string;
  nickname: string;
  avatar: string;
  titles: string[];
  createdAt: number;
  banned: boolean;
  banReason: string;
}
export interface Me {
  account: Account | null;
  admin: boolean;
  googleName: string;
}

let fb: { auth: any; U: any } | null = null;
let ready: Promise<boolean> | null = null;

/** 回傳目前有沒有登入（等 Firebase 恢復上次的登入狀態）。 */
export function init(): Promise<boolean> {
  if (ready) return ready;
  ready = (async () => {
    if (window.TL.dev) return !!localStorage.getItem("tl-dev");
    if (!window.TL.firebase?.apiKey) return false;
    const [A, U] = await Promise.all([import(/* @vite-ignore */ `${FIREBASE}/firebase-app.js`), import(/* @vite-ignore */ `${FIREBASE}/firebase-auth.js`)]);
    const app = A.initializeApp(window.TL.firebase);
    const auth = U.getAuth(app);
    fb = { auth, U };
    return new Promise<boolean>((resolve) => {
      const off = U.onAuthStateChanged(auth, (u: unknown) => {
        off();
        resolve(!!u);
      });
    });
  })();
  return ready;
}

export async function signIn(): Promise<void> {
  if (window.TL.dev) {
    const name = prompt("開發模式：輸入一個英數字代號")?.trim();
    if (name && /^[\w-]{1,24}$/.test(name)) {
      localStorage.setItem("tl-dev", name);
      location.reload();
    }
    return;
  }
  await init();
  if (!fb) throw new Error("伺服器還沒設定登入");
  const provider = new fb.U.GoogleAuthProvider();
  try {
    await fb.U.signInWithPopup(fb.auth, provider);
    location.reload();
  } catch (err: any) {
    if (/popup/.test(err?.code ?? "")) return void fb.U.signInWithRedirect(fb.auth, provider);
    throw err;
  }
}

export async function signOut(): Promise<void> {
  if (window.TL.dev) localStorage.removeItem("tl-dev");
  else if (fb) await fb.U.signOut(fb.auth);
  location.reload();
}

export async function token(expectedUid?:string): Promise<string> {
  if (window.TL.dev) {
    const uid="dev:"+(localStorage.getItem("tl-dev")??"");
    if(expectedUid&&uid!==expectedUid)throw new Error("帳號已切換，請重新整理");
    return uid;
  }
  const u = fb?.auth.currentUser;
  if (!u) throw new Error("請先登入");
  if(expectedUid&&u.uid!==expectedUid)throw new Error("帳號已切換，請重新整理");
  return u.getIdToken();
}

export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${await token()}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `出錯了（${r.status}）`);
  return data as T;
}

/** 帶登入權杖下載檔案（圖片不能用 <img src> 直接帶權杖），回傳物件網址。 */
export async function apiBlobUrl(path: string): Promise<string> {
  const r = await fetch(path, { headers: { authorization: `Bearer ${await token()}` } });
  if (!r.ok) throw new Error(`下載失敗（${r.status}）`);
  return URL.createObjectURL(await r.blob());
}

let mePromise: Promise<Me | null> | null = null;
/** 目前登入的人在平台上的帳號；沒登入回 null。 */
export function me(): Promise<Me | null> {
  if (!mePromise)
    mePromise = (async () => {
      if (!(await init())) return null;
      try {
        return await api<Me>("/api/me");
      } catch {
        return null;
      }
    })();
  return mePromise;
}
