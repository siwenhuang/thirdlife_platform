// 直接用 API 發到 FB 粉專、Threads、IG（Meta 的三個 API）。只在館主（管理員）或 AI 代理按發布時呼叫。
// 權杖只放在 POST 內容（access_token）或 GET 的標頭，不寫進網址，錯誤訊息裡不會出現。沒設權杖的平台是「複製模式」：後台產好文字，自己貼。
// 設定步驟見核心 platform/SOCIAL.md。

const GRAPH = "https://graph.facebook.com/v26.0";
const THREADS = "https://graph.threads.net/v1.0";

export class SocialError extends Error {
  constructor(message: string, readonly code?: number) {
    super(message);
  }
}
export interface Published {
  id: string;
  url: string | null;
}

type Fetch = typeof fetch;
const form = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined) p.set(k, v);
  return p;
};

function client(base: string, token: string, f: Fetch, who: string) {
  const fail = (e: { message?: string; code?: number } | undefined, status: number) => {
    const code = e?.code;
    const why = String(e?.message ?? "沒有說明").slice(0, 200);
    if (code === 190) return new SocialError(`${who} 權杖失效或過期，要重新拿一次（platform/SOCIAL.md）`, code);
    if (code === 10 || code === 200 || (code !== undefined && code >= 200 && code < 300)) return new SocialError(`${who} 說權限不夠（${code}）：${why}（platform/SOCIAL.md 列了要開的權限）`, code);
    return new SocialError(`${who} 回應錯誤（${code ?? status}）：${why}`, code);
  };
  const call = async (path: string, init: { method: "GET" | "POST"; body?: URLSearchParams }) => {
    let res: Response;
    try {
      res = await f(`${base}${path}`, { method: init.method, body: init.body, headers: init.body ? { "content-type": "application/x-www-form-urlencoded" } : { authorization: `Bearer ${token}` } });
    } catch {
      throw new SocialError(`連不到 ${who}，稍後再試`);
    }
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok || data?.error) throw fail(data?.error, res.status);
    return data;
  };
  return {
    post: (path: string, o: Record<string, string | undefined>) => call(path, { method: "POST", body: form({ ...o, access_token: token }) }),
    get: (path: string) => call(path, { method: "GET" }),
  };
}

/** FB 粉專：直接發布，或送成粉專草稿（draft）。帶圖時發成相片貼文（連結放進文字；草稿不帶圖）。 */
export function createFbPage(cfg: { pageId: string; token: string; fetch?: Fetch }) {
  const c = client(GRAPH, cfg.token, cfg.fetch ?? fetch, "FB");
  const permalink = (id: string) => c.get(`/${encodeURIComponent(id)}?fields=permalink_url`).then((x) => (typeof x?.permalink_url === "string" ? x.permalink_url : null), () => null);
  return {
    async publish(message: string, link: string | null, draft = false, imageUrl: string | null = null): Promise<Published> {
      if (imageUrl && !draft) {
        // 相片貼文沒有連結預覽，連結不在文字裡就補在最後
        const text = link && !message.includes(link) ? `${message}\n\n${link}` : message;
        const r = await c.post(`/${encodeURIComponent(cfg.pageId)}/photos`, { url: imageUrl, message: text, published: "true" });
        const id = typeof r?.post_id === "string" ? r.post_id : typeof r?.id === "string" ? r.id : null;
        if (!id) throw new SocialError("FB 沒有回貼文編號");
        return { id, url: await permalink(id) };
      }
      // 先讓 FB 抓一次連結預覽；抓不到照發
      if (link) await c.post("/", { id: link, scrape: "true" }).catch(() => {});
      const r = await c.post(`/${encodeURIComponent(cfg.pageId)}/feed`, { message, link: link ?? undefined, published: draft ? "false" : "true", unpublished_content_type: draft ? "DRAFT" : undefined });
      if (typeof r?.id !== "string") throw new SocialError("FB 沒有回貼文編號");
      return { id: r.id, url: draft ? null : await permalink(r.id) };
    },
  };
}

/**
 * Threads：一則一則發，第二則起回覆上一則（長文拆成串）。每則先建容器再發布。
 * 中途失敗時，已經發出去的照樣回傳（done），錯誤放在 error。
 * replyTo：第一則回覆一則已經發出去的串文（補發中途失敗的後半段時用）。
 * 帶圖時第一則發成圖片貼文（圖片貼文不能有附加連結，連結要寫在文字裡），要等 Threads 抓好圖才能發布。
 */
export function createThreads(cfg: { userId: string; token: string; fetch?: Fetch; wait?: (ms: number) => Promise<void> }) {
  const c = client(THREADS, cfg.token, cfg.fetch ?? fetch, "Threads");
  const wait = cfg.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const uid = encodeURIComponent(cfg.userId);
  return {
    async publish(parts: string[], link: string | null, imageUrl: string | null = null, replyTo: string | null = null): Promise<Published & { ids: string[]; error: string | null }> {
      const ids: string[] = [];
      let error: string | null = null;
      try {
        for (const [i, text] of parts.entries()) {
          const image = i === 0 && imageUrl;
          const parent = i === 0 ? replyTo ?? undefined : ids[i - 1];
          const body = image
            ? { media_type: "IMAGE", image_url: imageUrl!, text, reply_to_id: parent }
            : { media_type: "TEXT", text, reply_to_id: parent, link_attachment: i === 0 && link && !parent ? link : undefined };
          // 剛發布的串文要過幾秒才能被回覆（太快會回 24「resource does not exist」），重試幾次
          let box: any;
          for (let k = 0; ; k++) {
            try {
              box = await c.post(`/${uid}/threads`, body);
              break;
            } catch (e) {
              if (!(e instanceof SocialError && e.code === 24 && parent && k < 5)) throw e;
              await wait(3000);
            }
          }
          if (typeof box?.id !== "string") throw new SocialError("Threads 沒有回容器編號");
          if (image) {
            for (let k = 0; k < 15; k++) {
              const st = await c.get(`/${encodeURIComponent(box.id)}?fields=status,error_message`);
              if (st?.status === "FINISHED") break;
              if (st?.status === "ERROR" || st?.status === "EXPIRED") throw new SocialError(`Threads 抓不到圖或圖的格式不對${st?.error_message ? `：${String(st.error_message).slice(0, 100)}` : ""}`);
              await wait(2000);
            }
          }
          const r = await c.post(`/${uid}/threads_publish`, { creation_id: box.id });
          if (typeof r?.id !== "string") throw new SocialError("Threads 沒有回貼文編號");
          ids.push(r.id);
        }
      } catch (e) {
        if (!ids.length) throw e;
        error = e instanceof Error ? e.message : String(e);
      }
      const url = await c.get(`/${encodeURIComponent(ids[0])}?fields=permalink`).then((x) => (typeof x?.permalink === "string" ? x.permalink : null), () => null);
      return { id: ids[0], ids, url, error };
    },
  };
}

/** IG：圖（公開網址、JPEG）加說明文字。建容器、等 IG 抓好圖、再發布。 */
export function createIg(cfg: { userId: string; token: string; fetch?: Fetch; wait?: (ms: number) => Promise<void> }) {
  const c = client(GRAPH, cfg.token, cfg.fetch ?? fetch, "IG");
  const wait = cfg.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const uid = encodeURIComponent(cfg.userId);
  return {
    async publish(imageUrl: string, caption: string): Promise<Published> {
      const box = await c.post(`/${uid}/media`, { image_url: imageUrl, caption });
      if (typeof box?.id !== "string") throw new SocialError("IG 沒有回容器編號");
      for (let i = 0; i < 15; i++) {
        const s = await c.get(`/${encodeURIComponent(box.id)}?fields=status_code`);
        if (s?.status_code === "FINISHED") break;
        if (s?.status_code === "ERROR" || s?.status_code === "EXPIRED") throw new SocialError("IG 抓不到圖或圖的格式不對（要 JPEG、4:5～1.91:1）");
        await wait(2000);
      }
      const r = await c.post(`/${uid}/media_publish`, { creation_id: box.id });
      if (typeof r?.id !== "string") throw new SocialError("IG 沒有回貼文編號");
      const url = await c.get(`/${encodeURIComponent(r.id)}?fields=permalink`).then((x) => (typeof x?.permalink === "string" ? x.permalink : null), () => null);
      return { id: r.id, url };
    },
  };
}

export interface Publishers {
  fb: ReturnType<typeof createFbPage> | null;
  threads: ReturnType<typeof createThreads> | null;
  ig: ReturnType<typeof createIg> | null;
}

/** 照環境變數建三個平台的發文工具；沒設的是 null（複製模式）。 */
export function publishersFromEnv(env: Record<string, string | undefined>, f?: Fetch): Publishers {
  const fbToken = env.FB_PAGE_TOKEN ?? "";
  return {
    fb: env.FB_PAGE_ID && fbToken ? createFbPage({ pageId: env.FB_PAGE_ID, token: fbToken, fetch: f }) : null,
    threads: env.THREADS_USER_ID && env.THREADS_TOKEN ? createThreads({ userId: env.THREADS_USER_ID, token: env.THREADS_TOKEN, fetch: f }) : null,
    ig: env.IG_USER_ID && (env.IG_TOKEN || fbToken) ? createIg({ userId: env.IG_USER_ID, token: env.IG_TOKEN || fbToken, fetch: f }) : null,
  };
}
