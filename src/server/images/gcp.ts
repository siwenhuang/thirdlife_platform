// 產圖用到的 Google Cloud：存取權杖、Cloud Storage（放圖）、Cloud Tasks（排隊）、Vertex AI 的 Gemini（產圖）。
// 全部走 REST、可以換掉 fetch（測試不連網）。在 Cloud Run 上用執行身分（mkt-run）的權杖，不需要任何金鑰。
import { createRemoteJWKSet, jwtVerify } from "jose";

type Fetch = typeof fetch;

/** 取得 Google 的存取權杖：Cloud Run 上問中繼資料伺服器；本機開發可以設 GCP_ACCESS_TOKEN（gcloud auth print-access-token）。 */
export function tokenSource(o: { fetch?: Fetch; envToken?: string; now?: () => number } = {}) {
  const f = o.fetch ?? fetch;
  const now = o.now ?? Date.now;
  let cached: { token: string; until: number } | null = null;
  return async (): Promise<string> => {
    if (o.envToken) return o.envToken;
    if (cached && cached.until > now() + 60_000) return cached.token;
    const r = await f("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", { headers: { "metadata-flavor": "Google" } });
    if (!r.ok) throw new Error(`拿不到 Google 權杖（${r.status}）`);
    const j: any = await r.json();
    cached = { token: j.access_token, until: now() + Number(j.expires_in ?? 300) * 1000 };
    return cached.token;
  };
}
export type Token = () => Promise<string>;

// ── 放圖的地方 ──
export interface Blobs {
  put(name: string, data: Buffer, type: string): Promise<void>;
  get(name: string): Promise<Buffer | null>;
  list(prefix: string, limit?: number): Promise<{ name: string; size: number }[]>;
}

export function gcsBlobs(o: { bucket: string; token: Token; fetch?: Fetch }): Blobs {
  const f = o.fetch ?? fetch;
  const B = encodeURIComponent(o.bucket);
  const auth = async () => ({ authorization: `Bearer ${await o.token()}` });
  return {
    async put(name, data, type) {
      const r = await f(`https://storage.googleapis.com/upload/storage/v1/b/${B}/o?uploadType=media&name=${encodeURIComponent(name)}`, { method: "POST", headers: { ...(await auth()), "content-type": type }, body: new Uint8Array(data) });
      if (!r.ok) throw new Error(`存圖失敗（${r.status}）：${(await r.text()).slice(0, 200)}`);
    },
    async get(name) {
      const r = await f(`https://storage.googleapis.com/storage/v1/b/${B}/o/${encodeURIComponent(name)}?alt=media`, { headers: await auth() });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`讀圖失敗（${r.status}）`);
      return Buffer.from(await r.arrayBuffer());
    },
    async list(prefix, limit = 500) {
      const r = await f(`https://storage.googleapis.com/storage/v1/b/${B}/o?prefix=${encodeURIComponent(prefix)}&maxResults=${limit}&fields=items(name,size)`, { headers: await auth() });
      if (!r.ok) throw new Error(`列出檔案失敗（${r.status}）`);
      const j: any = await r.json();
      return (j.items ?? []).map((x: any) => ({ name: x.name, size: Number(x.size) }));
    },
  };
}

/** 開發與測試用：存在記憶體裡。 */
export function memoryBlobs(): Blobs & { files: Map<string, { data: Buffer; type: string }> } {
  const files = new Map<string, { data: Buffer; type: string }>();
  return {
    files,
    async put(name, data, type) {
      files.set(name, { data, type });
    },
    async get(name) {
      return files.get(name)?.data ?? null;
    },
    async list(prefix, limit = 500) {
      return [...files.entries()].filter(([k]) => k.startsWith(prefix)).slice(0, limit).map(([name, v]) => ({ name, size: v.data.length }));
    },
  };
}

// ── 排隊：每張圖、每次 AI 審圖都是一個工作 ──
export type ImgTask = { kind: "gen"; item: number } | { kind: "review"; batch: number; job: string };
export interface Queue {
  push(t: ImgTask): Promise<void>;
}

/** Cloud Tasks：把工作排進佇列，Cloud Tasks 帶著 OIDC 權杖回呼 /api/tasks/img；失敗會照佇列設定重試。 */
export function cloudTasksQueue(o: { project: string; location: string; queue: string; url: string; serviceAccount: string; token: Token; fetch?: Fetch }): Queue {
  const f = o.fetch ?? fetch;
  return {
    async push(t) {
      const body = {
        task: {
          dispatchDeadline: "600s",
          httpRequest: { httpMethod: "POST", url: o.url, headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify(t)).toString("base64"), oidcToken: { serviceAccountEmail: o.serviceAccount, audience: o.url } },
        },
      };
      const r = await f(`https://cloudtasks.googleapis.com/v2/projects/${o.project}/locations/${o.location}/queues/${o.queue}/tasks`, { method: "POST", headers: { authorization: `Bearer ${await o.token()}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(`排隊失敗（${r.status}）：${(await r.text()).slice(0, 200)}`);
    },
  };
}

/**
 * 本機開發與測試用：在同一個程序裡跑，暫時的錯誤最多重試 3 次。正式環境不要用（Cloud Run 回完請求後 CPU 會被凍結）。
 * bind 接上真正執行工作的函式；idle() 等所有工作做完（測試用）。
 */
export function inlineQueue(o: { delayMs?: number } = {}) {
  let run: ((t: ImgTask, attempt: number) => Promise<void>) | null = null;
  const pending = new Set<Promise<void>>();
  const start = (t: ImgTask, attempt: number) => {
    const p: Promise<void> = new Promise<void>((r) => setTimeout(r, o.delayMs ?? 0))
      .then(() => run!(t, attempt))
      .catch((e) => {
        if (attempt + 1 < 3) start(t, attempt + 1);
        else console.error("工作放棄", t, e);
      })
      .finally(() => pending.delete(p));
    pending.add(p);
  };
  return {
    bind(fn: (t: ImgTask, attempt: number) => Promise<void>) {
      run = fn;
    },
    async push(t: ImgTask) {
      start(t, 0);
    },
    async idle() {
      while (pending.size) await Promise.all([...pending]);
    },
  };
}

/** 驗 Cloud Tasks 帶來的 OIDC 權杖：Google 簽的、對象是回呼網址、身分是我們的服務帳號。 */
export function oidcVerifier(o: { audience: string; serviceAccount: string }) {
  const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
  return async (header: string | undefined): Promise<boolean> => {
    const m = /^Bearer (.+)$/.exec(header ?? "");
    if (!m) return false;
    try {
      const { payload } = await jwtVerify(m[1], jwks, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: o.audience });
      return payload.email === o.serviceAccount && payload.email_verified === true;
    } catch {
      return false;
    }
  };
}

// ── 產圖：Vertex AI 的 Gemini 圖片模型 ──
export class GenError extends Error {
  constructor(message: string, public transient: boolean, public usage?: GenUsage) {
    super(message);
  }
}
/** Vertex AI 回的 token 數（usageMetadata）：input 是 prompt 加參考圖，output 是產出的圖與文字。 */
export interface GenUsage {
  input: number;
  output: number;
}
export interface GenRequest {
  prompt: string;
  refs: { mime: string; data: Buffer }[];
  aspect: string;
  size: string;
}
export interface GenResult {
  data: Buffer;
  mime: string;
  text: string;
  usage?: GenUsage;
}
export interface Generator {
  model: string;
  generate(r: GenRequest): Promise<GenResult>;
}

export function geminiGenerator(o: { project: string; location: string; model: string; token: Token; fetch?: Fetch }): Generator {
  const f = o.fetch ?? fetch;
  const host = o.location === "global" ? "aiplatform.googleapis.com" : `${o.location}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${o.project}/locations/${o.location}/publishers/google/models/${o.model}:generateContent`;
  return {
    model: o.model,
    async generate(req) {
      const parts = [...req.refs.map((r) => ({ inlineData: { mimeType: r.mime, data: r.data.toString("base64") } })), { text: req.prompt }];
      const body = { contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: req.aspect, imageSize: req.size } } };
      let r: Response;
      try {
        r = await f(url, { method: "POST", headers: { authorization: `Bearer ${await o.token()}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      } catch {
        throw new GenError("連不到 Vertex AI", true);
      }
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) {
        const msg = `Vertex AI 回應錯誤（${r.status}）：${String(j?.error?.message ?? "").slice(0, 300)}`;
        throw new GenError(msg, r.status === 429 || r.status >= 500);
      }
      const um = j?.usageMetadata;
      const usage: GenUsage | undefined = um ? { input: Number(um.promptTokenCount ?? 0), output: Number(um.candidatesTokenCount ?? 0) + Number(um.thoughtsTokenCount ?? 0) } : undefined;
      const cand = j?.candidates?.[0];
      const out = (cand?.content?.parts ?? []) as any[];
      const img = out.find((p) => p.inlineData?.data);
      const text = out.filter((p) => typeof p.text === "string").map((p) => p.text).join("\n").slice(0, 2000);
      if (!img) {
        const why = cand?.finishReason || j?.promptFeedback?.blockReason || "沒有回圖";
        throw new GenError(`Gemini 沒有產出圖片（${why}）${text ? `：${text.slice(0, 200)}` : ""}`, false, usage);
      }
      return { data: Buffer.from(img.inlineData.data, "base64"), mime: img.inlineData.mimeType || "image/png", text, usage };
    },
  };
}

/** 本機試畫面用的假產圖（只在 DEV_AUTH 加 IMG_FAKE=1 時用）：照比例回一張隨機色塊。 */
export function fakeGenerator(): Generator {
  return {
    model: "fake（本機測試）",
    async generate(r) {
      const sharp = (await import("sharp")).default;
      const [w, h] = r.aspect.split(":").map(Number);
      const s = 512 / Math.max(w, h);
      const color = `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0")}`;
      await new Promise((ok) => setTimeout(ok, 800));
      return { data: await sharp({ create: { width: Math.round(w * s), height: Math.round(h * s), channels: 3, background: color } }).png().toBuffer(), mime: "image/png", text: "" };
    },
  };
}
