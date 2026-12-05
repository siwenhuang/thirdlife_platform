// 產圖流程：送出批次 → 每張圖排一個工作 → Gemini 產圖、存進 Cloud Storage →
// 一組（job）的這一輪都產完 → Claude 審圖、挑首選 → 批次設了 autoPick 就直接選用；全部不合格就改寫 prompt 重產（有上限）。
// 人（後台）和 AI 代理都可以選圖、重產；選圖紀錄照 ai-image-studio 的 decisions.json 格式匯出。核心 platform/IMAGE_GEN.md。
import sharp from "sharp";
import type { Blobs, GenUsage, Generator, ImgTask, Queue } from "./gcp.ts";
import { GenError } from "./gcp.ts";
import { ClaudeError, type Claude } from "./claude.ts";
import type { Decision, ImgBatch, ImgItem, ImgJob, ImgStore, LedgerRow } from "./store.ts";
import { ASPECTS, BATCH, MAX_N, PROJECT, SIZES, SpecError, cleanRef, itemFile, mimeOf, outBlob, parseSpec, refBlob, thumbBlob } from "./spec.ts";

export class ImgError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
/** 工作要再排一次（暫時的錯誤，例如額度、連線）。 */
export class RetryLater extends Error {}

const GEN_ATTEMPTS = 3;
const REVIEW_ATTEMPTS = 3;
const REF_MAX = 8_000_000;

/**
 * Gemini 的估價（美元）：input 是每百萬輸入 token（prompt 與參考圖），image 是每張產出的圖照尺寸。
 * 預設照 Google 2026-12 的價目（輸出圖每百萬 token 60 美元：1K 約 1120 token ≈ 0.067）。可以用環境變數 IMG_GEMINI_PRICE（JSON）改。
 * 只是估計，實際以 GCP 帳單為準。
 */
export interface GeminiPrice {
  input: number;
  image: Record<string, number>;
}
export const GEMINI_PRICE: GeminiPrice = { input: 0.5, image: { "1K": 0.067, "2K": 0.101, "4K": 0.15 } };
export function parseGeminiPrice(v: string | undefined): GeminiPrice {
  if (!v) return GEMINI_PRICE;
  try {
    const j = JSON.parse(v);
    const input = Number.isFinite(Number(j.input)) ? Number(j.input) : GEMINI_PRICE.input;
    const image = { ...GEMINI_PRICE.image };
    for (const [k, x] of Object.entries(j.image ?? {})) if (Number.isFinite(Number(x))) image[k] = Number(x);
    return { input, image };
  } catch {
    console.warn("IMG_GEMINI_PRICE 不是 JSON，用預設價目");
    return GEMINI_PRICE;
  }
}
export const geminiCost = (p: GeminiPrice, size: string, images: number, u?: GenUsage) => images * (p.image[size] ?? p.image["1K"] ?? 0) + ((u?.input ?? 0) * p.input) / 1e6;

/** 台灣時間的月份：YYYY-MM → [起, 迄)（毫秒）。 */
const TZ = 8 * 3600_000;
export function monthRange(month: string): [number, number] {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new ImgError(400, "月份要寫 YYYY-MM");
  return [Date.UTC(Number(m[1]), Number(m[2]) - 1, 1) - TZ, Date.UTC(Number(m[1]), Number(m[2]), 1) - TZ];
}
export const taipeiMonth = (t: number) => new Date(t + TZ).toISOString().slice(0, 7);
const taipeiDay = (t: number) => new Date(t + TZ).toISOString().slice(0, 10);
const r4 = (x: number) => Math.round(x * 10000) / 10000;

export interface ImagesDeps {
  store: ImgStore;
  blobs: Blobs;
  gen: Generator | null; // 沒設 GCP 時是 null：不能產圖
  claude: Claude | null; // 沒設 ANTHROPIC_API_KEY 時是 null：不審圖、不起草
  queue: Queue;
  now?: () => number;
  prices?: GeminiPrice;
}

async function thumb(data: Buffer): Promise<{ webp: Buffer; width: number; height: number }> {
  const img = sharp(data);
  const meta = await img.metadata();
  const webp = await img.resize(480, 480, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  return { webp, width: meta.width ?? 0, height: meta.height ?? 0 };
}
/** 給 Claude 看的版本：長邊 1024 的 JPEG（省 token，也不會超過單張大小上限）。 */
const preview = (data: Buffer, size = 1024) => sharp(data).resize(size, size, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();

export function createImages(d: ImagesDeps) {
  const s = d.store;
  const now = d.now ?? (() => Date.now());
  const prices = d.prices ?? GEMINI_PRICE;

  async function bookImage(b: ImgBatch, j: ImgJob, it: ImgItem, images: number, u: GenUsage | undefined, note: string) {
    await s.addLedger({ project: b.project, batchId: b.id, batch: b.name, kind: "image", model: d.gen?.model ?? "", input: u?.input ?? 0, output: u?.output ?? 0, images, usd: geminiCost(prices, j.size, images, u), estimated: true, by: b.createdBy, note: `${it.file}（${j.size}）${note}` }, now());
  }

  async function mustBatch(id: unknown): Promise<ImgBatch> {
    const b = await s.batch(Number(id));
    if (!b) throw new ImgError(404, "沒有這一批");
    return b;
  }
  async function mustJob(b: ImgBatch, jobId: unknown): Promise<ImgJob> {
    const j = await s.job(b.id, String(jobId ?? ""));
    if (!j) throw new ImgError(404, `這一批沒有 ${String(jobId)}`);
    return j;
  }

  /** 開新的一輪：插入 n 張待產的圖、排進佇列。 */
  async function queueRound(b: ImgBatch, jobId: string, round: number, n: number, prompt: string) {
    const ids: number[] = [];
    for (let k = 1; k <= n; k++) ids.push(await s.addItem({ batchId: b.id, jobId, round, k, file: itemFile(jobId, round, k), prompt }, now()));
    for (const id of ids) await d.queue.push({ kind: "gen", item: id });
  }

  async function checkRefs(project: string, refs: string[]) {
    const missing: string[] = [];
    for (const r of [...new Set(refs)]) if (!(await d.blobs.get(refBlob(project, r)))) missing.push(r);
    if (missing.length) throw new ImgError(400, `找不到參考圖：${missing.join("、")}（先用 img-ref 上傳，路徑照 repo 裡的寫）`);
  }

  // ── 工作：產一張圖 ──
  async function runGen(itemId: number, attempt: number) {
    const it = await s.item(itemId);
    if (!it || it.status === "done" || it.status === "failed") return;
    const b = (await s.batch(it.batchId))!;
    const j = (await s.job(it.batchId, it.jobId))!;
    if (!d.gen) {
      await s.failItem(it.id, "平台沒有設定產圖（IMG_BUCKET、GCP）", true, now());
      return afterItem(b, j.jobId);
    }
    await s.startItem(it.id);
    try {
      const refs = [];
      for (const r of j.refs) {
        const data = await d.blobs.get(refBlob(b.project, r));
        if (!data) throw new GenError(`參考圖不見了：${r}`, false);
        refs.push({ mime: mimeOf(r), data });
      }
      const out = await d.gen.generate({ prompt: it.prompt, refs, aspect: j.aspect, size: j.size });
      const ext = out.mime === "image/jpeg" ? ".jpg" : out.mime === "image/webp" ? ".webp" : ".png";
      const file = it.file.replace(/\.\w+$/, ext);
      const t = await thumb(out.data);
      const blob = outBlob(b.project, b.name, file);
      const tb = thumbBlob(b.project, b.name, file);
      await d.blobs.put(blob, out.data, out.mime);
      await d.blobs.put(tb, t.webp, "image/webp");
      await s.finishItem(it.id, { file, blob, thumb: tb, mime: out.mime, bytes: out.data.length, width: t.width, height: t.height }, now());
      await bookImage(b, j, it, 1, out.usage, "");
    } catch (e) {
      const transient = e instanceof GenError ? e.transient : true;
      const msg = e instanceof Error ? e.message : String(e);
      if (!(e instanceof GenError)) console.error("產圖出錯", e);
      // 沒產出圖但 Vertex AI 有算 token（例如被擋）：輸入的部分照樣記帳
      if (e instanceof GenError && e.usage) await bookImage(b, j, it, 0, e.usage, `沒有產出：${msg.slice(0, 100)}`);
      const final = !transient || attempt + 1 >= GEN_ATTEMPTS;
      await s.failItem(it.id, msg, final, now());
      if (!final) throw new RetryLater(msg);
    }
    await afterItem(b, j.jobId);
  }

  /** 一張圖結束後：這一輪都結束了，就交給 Claude 審，或等人選。 */
  async function afterItem(b: ImgBatch, jobId: string) {
    const j = (await s.job(b.id, jobId))!;
    const round = (await s.items(b.id, jobId)).filter((i) => i.round === j.round);
    if (round.some((i) => i.status === "queued" || i.status === "running")) return;
    if (!round.some((i) => i.status === "done")) {
      await s.moveJob(b.id, jobId, ["generating"], "failed", now(), { summary: round[0]?.error || "這一輪全部產失敗" });
      return;
    }
    const fresh = (await s.batch(b.id))!;
    if (fresh.review && d.claude) {
      if (await s.moveJob(b.id, jobId, ["generating"], "reviewing", now())) await d.queue.push({ kind: "review", batch: b.id, job: jobId });
    } else await s.moveJob(b.id, jobId, ["generating"], "ready", now());
  }

  // ── 工作：Claude 審一組 ──
  async function runReview(batchId: number, jobId: string, attempt: number) {
    const b = await s.batch(batchId);
    const j = b && (await s.job(batchId, jobId));
    if (!b || !j || j.status !== "reviewing") return;
    const items = (await s.items(batchId, jobId)).filter((i) => i.round === j.round && i.status === "done");
    if (!d.claude || !items.length) {
      await s.moveJob(batchId, jobId, ["reviewing"], "ready", now());
      return;
    }
    const canRetry = j.round - j.firstRound < b.maxRounds;
    let r;
    try {
      const candidates = [];
      for (const it of items) candidates.push({ file: it.file, jpeg: await preview((await d.blobs.get(it.blob))!) });
      const refs = [];
      for (const ref of j.refs.slice(0, 3)) {
        const data = await d.blobs.get(refBlob(b.project, ref));
        if (data) refs.push({ label: ref, jpeg: await preview(data, 768) });
      }
      r = await d.claude.review({ name: j.name, prompt: j.prompt, refs, candidates, canRetry });
    } catch (e) {
      const transient = e instanceof ClaudeError ? e.transient : true;
      const msg = e instanceof Error ? e.message : String(e);
      if (!(e instanceof ClaudeError)) console.error("審圖出錯", e);
      if (transient && attempt + 1 < REVIEW_ATTEMPTS) throw new RetryLater(msg);
      await s.moveJob(batchId, jobId, ["reviewing"], "ready", now(), { summary: `AI 審圖失敗：${msg}` });
      return;
    }
    await s.addUsage(batchId, r.usage);
    await s.addLedger({ project: b.project, batchId, batch: b.name, kind: "review", model: r.usage.model, input: r.usage.input, output: r.usage.output, images: items.length, usd: r.usage.usd, estimated: false, by: b.createdBy, note: `${jobId} 第 ${j.round} 輪` }, now());
    for (const it of items) {
      const x = r.items.find((y) => y.file === it.file);
      if (x) await s.scoreItem(it.id, { score: x.score, pass: x.pass, note: x.issues, best: x.file === r.best });
    }
    const best = items.find((i) => i.file === r.best);
    if (best) {
      if (b.autoPick) {
        await s.decide(best.id, "approve", `AI 首選（${r.items.find((y) => y.file === best.file)?.score ?? "?"} 分）：${r.summary}`, `ai:${d.claude.reviewModel}`, now());
        await s.moveJob(batchId, jobId, ["reviewing"], "picked", now(), { summary: r.summary });
      } else await s.moveJob(batchId, jobId, ["reviewing"], "ready", now(), { summary: r.summary });
      return;
    }
    if (canRetry && r.revisedPrompt) {
      const next = j.round + 1;
      if (await s.moveJob(batchId, jobId, ["reviewing"], "generating", now(), { summary: `第 ${j.round} 輪沒有可用的，AI 改寫 prompt 重產：${r.summary}`, prompt: r.revisedPrompt, round: next })) await queueRound(b, jobId, next, j.n, r.revisedPrompt);
      return;
    }
    await s.moveJob(batchId, jobId, ["reviewing"], "needs_human", now(), { summary: `AI 覺得都不能直接用：${r.summary}` });
  }

  function view(b: ImgBatch, counts: Record<string, number> = {}) {
    const usd = Object.values(b.usage).reduce((a, u) => a + u.usd, 0);
    return { id: b.id, project: b.project, name: b.name, purpose: b.purpose, review: b.review, autoPick: b.autoPick, maxRounds: b.maxRounds, createdBy: b.createdBy, createdAt: b.createdAt, images: b.images, usage: b.usage, claudeUsd: Math.round(usd * 10000) / 10000, jobs: counts };
  }
  const itemView = (i: ImgItem) => ({ id: i.id, job: i.jobId, round: i.round, k: i.k, file: i.file, status: i.status, error: i.error, width: i.width, height: i.height, bytes: i.bytes, ai: i.aiScore == null ? null : { score: i.aiScore, pass: i.aiPass, note: i.aiNote, best: i.aiBest }, decision: i.decision, note: i.decisionNote, by: i.decidedBy, at: i.decidedAt });

  async function setJobAfterDecision(b: ImgBatch, jobId: string) {
    const items = await s.items(b.id, jobId);
    const j = (await s.job(b.id, jobId))!;
    if (items.some((i) => i.decision === "approve")) await s.moveJob(b.id, jobId, ["ready", "needs_human", "picked"], "picked", now());
    else if (j.status === "picked") await s.moveJob(b.id, jobId, ["picked"], "ready", now());
  }

  return {
    enabled: () => ({ generate: !!d.gen, claude: !!d.claude, model: d.gen?.model ?? null, reviewModel: d.claude?.reviewModel ?? null, draftModel: d.claude?.draftModel ?? null }),

    /** 送出一批。opts.review 預設有 Claude 就審；opts.autoPick 預設關（AI 代理可以打開，讓 AI 直接選）。 */
    async createBatch(raw: unknown, o: { project?: string; batch?: string; review?: boolean; autoPick?: boolean; maxRounds?: number; by: string }) {
      let spec;
      try {
        spec = parseSpec(raw, { project: o.project, batch: o.batch });
      } catch (e) {
        if (e instanceof SpecError) throw new ImgError(400, e.message);
        throw e;
      }
      if (!d.gen) throw new ImgError(503, "平台還沒設定產圖（IMG_BUCKET 與 Vertex AI），見核心 platform/IMAGE_GEN.md");
      if (await s.batchByName(spec.project, spec.batch)) throw new ImgError(409, `${spec.project} 已經有批號 ${spec.batch}，換一個`);
      await checkRefs(spec.project, spec.jobs.flatMap((j) => j.refs));
      const maxRounds = o.maxRounds === undefined ? 2 : Math.max(0, Math.min(5, Math.floor(Number(o.maxRounds)) || 0));
      const id = await s.createBatch({ project: spec.project, name: spec.batch, purpose: spec.purpose, spec: spec.raw, review: o.review ?? !!d.claude, autoPick: !!o.autoPick, maxRounds, createdBy: o.by }, now());
      const b = (await s.batch(id))!;
      for (const j of spec.jobs) await s.addJob({ batchId: id, jobId: j.id, name: j.name, prompt: j.prompt, aspect: j.aspect, size: j.size, n: j.n, refs: j.refs, firstRound: j.round, round: j.round, status: "generating" }, now());
      for (const j of spec.jobs) await queueRound(b, j.id, j.round, j.n, j.prompt);
      return { batch: view(b), images: spec.jobs.reduce((a, j) => a + j.n, 0) };
    },

    /** 佇列回呼：attempt 是第幾次重試（Cloud Tasks 的 X-CloudTasks-TaskRetryCount）。 */
    async runTask(t: ImgTask, attempt = 0) {
      if (t.kind === "gen") return runGen(Number(t.item), attempt);
      if (t.kind === "review") return runReview(Number(t.batch), String(t.job), attempt);
    },

    async list(project = "") {
      const bs = await s.batches(project, 100);
      const counts = await s.jobCounts(bs.map((b) => b.id));
      return bs.map((b) => view(b, Object.fromEntries(counts.filter((c) => c.batchId === b.id).map((c) => [c.status, c.c]))));
    },

    async detail(batchId: unknown) {
      const b = await mustBatch(batchId);
      const jobs = await s.jobs(b.id);
      const items = await s.items(b.id);
      const counts: Record<string, number> = {};
      for (const j of jobs) counts[j.status] = (counts[j.status] ?? 0) + 1;
      return { batch: view(b, counts), jobs: jobs.map((j) => ({ id: j.jobId, name: j.name, status: j.status, round: j.round, firstRound: j.firstRound, n: j.n, aspect: j.aspect, size: j.size, refs: j.refs, prompt: j.prompt, summary: j.summary, items: items.filter((i) => i.jobId === j.jobId).map(itemView) })) };
    },

    /** 圖檔：full 原圖、thumb 縮圖。 */
    async file(itemId: unknown, size: string) {
      const it = await s.item(Number(itemId));
      if (!it || it.status !== "done") throw new ImgError(404, "沒有這張圖");
      const data = await d.blobs.get(size === "thumb" ? it.thumb : it.blob);
      if (!data) throw new ImgError(404, "圖檔不見了");
      return { data, type: size === "thumb" ? "image/webp" : it.mime, name: it.file.split("/").pop()! };
    },

    /**
     * 選圖。picks：[{ item 或 file（<id>/<id>_r1_2.png）, decision: approve | reject | ""（清掉）, note }]；
     * acceptAi: true＝每一組還沒選用的，直接選用 Claude 的首選（jobs 可以限定哪幾組）。
     */
    async pick(batchId: unknown, b0: { picks?: any[]; acceptAi?: boolean; jobs?: string[] }, by: string) {
      const b = await mustBatch(batchId);
      const items = await s.items(b.id);
      const touched = new Set<string>();
      const done: { file: string; decision: Decision }[] = [];
      for (const p of Array.isArray(b0.picks) ? b0.picks : []) {
        const it = items.find((i) => (p.item != null && i.id === Number(p.item)) || (p.file && i.file === String(p.file)));
        if (!it) throw new ImgError(404, `這一批沒有 ${String(p.file ?? p.item)}`);
        if (it.status !== "done") throw new ImgError(400, `${it.file} 還沒產好`);
        const dec = String(p.decision ?? "approve") as Decision;
        if (!["approve", "reject", ""].includes(dec)) throw new ImgError(400, "decision 只能是 approve、reject 或空字串");
        await s.decide(it.id, dec, String(p.note ?? ""), by, now());
        touched.add(it.jobId);
        done.push({ file: it.file, decision: dec });
      }
      if (b0.acceptAi) {
        const only = Array.isArray(b0.jobs) && b0.jobs.length ? new Set(b0.jobs.map(String)) : null;
        const jobs = new Set(items.map((i) => i.jobId));
        for (const jobId of jobs) {
          if (only && !only.has(jobId)) continue;
          const mine = items.filter((i) => i.jobId === jobId);
          if (mine.some((i) => i.decision === "approve")) continue;
          const best = mine.filter((i) => i.aiBest && i.status === "done").sort((x, y) => y.round - x.round)[0];
          if (!best) continue;
          await s.decide(best.id, "approve", `採用 AI 首選（${best.aiScore} 分）`, by, now());
          touched.add(jobId);
          done.push({ file: best.file, decision: "approve" });
        }
      }
      for (const jobId of touched) await setJobAfterDecision(b, jobId);
      return { picked: done };
    },

    /** 重產一組：prompt 不給就用原本的；n 不給照原本張數。 */
    async retry(batchId: unknown, jobId: unknown, o: { prompt?: unknown; n?: unknown }, by: string) {
      const b = await mustBatch(batchId);
      const j = await mustJob(b, jobId);
      if (j.status === "generating" || j.status === "reviewing") throw new ImgError(409, "這一組還在產圖或審圖，等它結束");
      if (!d.gen) throw new ImgError(503, "平台還沒設定產圖");
      const prompt = o.prompt === undefined || o.prompt === null || o.prompt === "" ? j.prompt : String(o.prompt).trim().slice(0, 8000);
      const n = o.n === undefined ? j.n : Number(o.n);
      if (!Number.isInteger(n) || n < 1 || n > MAX_N) throw new ImgError(400, `張數要是 1～${MAX_N}`);
      const next = j.round + 1;
      if (!(await s.moveJob(b.id, j.jobId, [j.status], "generating", now(), { prompt, round: next, summary: `${by} 要求重產第 ${next} 輪` }))) throw new ImgError(409, "這一組的狀態剛剛變了，重新整理再試");
      await queueRound(b, j.jobId, next, n, prompt);
      return { job: j.jobId, round: next, images: n };
    },

    /** 改一批的設定：autoPick（之後審完的組直接選用 AI 首選）、review（之後產完的組要不要交給 Claude 審）。 */
    async setFlags(batchId: unknown, f: { autoPick?: unknown; review?: unknown }) {
      const b = await mustBatch(batchId);
      await s.setBatchFlags(b.id, { autoPick: typeof f.autoPick === "boolean" ? f.autoPick : undefined, review: typeof f.review === "boolean" ? f.review : undefined });
    },

    /** 照 ai-image-studio 的 decisions.json 格式匯出。 */
    async decisions(batchId: unknown) {
      const b = await mustBatch(batchId);
      const out: Record<string, { id: string; decision: string; note: string; at: string; by: string }> = {};
      for (const i of await s.items(b.id)) if (i.decision) out[i.file] = { id: i.jobId, decision: i.decision, note: i.decisionNote, at: new Date(i.decidedAt!).toISOString(), by: i.decidedBy };
      return { project: b.project, batch: b.name, decisions: out };
    },

    /** 上傳參考圖（repo 裡的相對路徑照寫，例如 art/raw/style_base.png）。data 是 base64。 */
    async putRef(project: unknown, path: unknown, data: unknown) {
      const p = String(project ?? "");
      if (!PROJECT.test(p)) throw new ImgError(400, "專案代號不對");
      let ref: string;
      try {
        ref = cleanRef(path);
      } catch (e) {
        throw new ImgError(400, (e as Error).message);
      }
      if (ref.startsWith("out:")) throw new ImgError(400, "out: 開頭的是產出的圖，不能覆蓋");
      const b64 = String(data ?? "").replace(/^data:image\/[\w+]+;base64,/, "");
      if (!/^[A-Za-z0-9+/]+=*$/.test(b64)) throw new ImgError(400, "data 要是圖的 base64");
      const buf = Buffer.from(b64, "base64");
      if (buf.length > REF_MAX) throw new ImgError(413, "參考圖最大 8 MB");
      const meta = await sharp(buf).metadata().catch(() => null);
      if (!meta || !["png", "jpeg", "webp"].includes(String(meta.format))) throw new ImgError(400, "只收 png、jpg、webp");
      await d.blobs.put(refBlob(p, ref), buf, mimeOf(ref));
      return { project: p, path: ref, bytes: buf.length, width: meta.width, height: meta.height };
    },
    async refs(project: unknown) {
      const p = String(project ?? "");
      if (!PROJECT.test(p)) throw new ImgError(400, "專案代號不對");
      const pre = `projects/${p}/refs/`;
      return (await d.blobs.list(pre)).map((x) => ({ path: x.name.slice(pre.length), bytes: x.size }));
    },

    async styles() {
      return s.styles();
    },
    async saveStyle(b: any) {
      const project = String(b.project ?? "");
      if (!PROJECT.test(project)) throw new ImgError(400, "專案代號不對");
      const df = b.defaults ?? {};
      const defaults: Record<string, unknown> = {};
      if (df.aspect_ratio) {
        if (!(ASPECTS as readonly string[]).includes(df.aspect_ratio)) throw new ImgError(400, "比例不對");
        defaults.aspect_ratio = df.aspect_ratio;
      }
      if (df.image_size) {
        if (!(SIZES as readonly string[]).includes(df.image_size)) throw new ImgError(400, "尺寸不對");
        defaults.image_size = df.image_size;
      }
      if (df.n !== undefined) {
        const n = Number(df.n);
        if (!Number.isInteger(n) || n < 1 || n > MAX_N) throw new ImgError(400, `張數要是 1～${MAX_N}`);
        defaults.n = n;
      }
      if (df.refs !== undefined) {
        try {
          defaults.refs = (Array.isArray(df.refs) ? df.refs : []).map(cleanRef);
        } catch (e) {
          throw new ImgError(400, (e as Error).message);
        }
      }
      await s.saveStyle({ project, guide: String(b.guide ?? "").slice(0, 8000), defaults }, now());
      return s.style(project);
    },

    /** Claude 起草批次檔（不送出，回傳讓人或 AI 看過再送）。 */
    async draft(b: any, by = "") {
      if (!d.claude) throw new ImgError(503, "平台還沒設定 Claude（ANTHROPIC_API_KEY）");
      const project = String(b.project ?? "");
      if (!PROJECT.test(project)) throw new ImgError(400, "專案代號不對");
      const brief = String(b.brief ?? "").trim();
      if (!brief) throw new ImgError(400, "需求是空的");
      if (brief.length > 4000) throw new ImgError(400, "需求最多 4000 字");
      const st = await s.style(project);
      const aspect = (ASPECTS as readonly string[]).includes(b.aspect_ratio) ? b.aspect_ratio : st?.defaults.aspect_ratio ?? "1:1";
      const n = Number.isInteger(Number(b.n)) && Number(b.n) >= 1 && Number(b.n) <= MAX_N ? Number(b.n) : st?.defaults.n ?? 4;
      let r;
      try {
        r = await d.claude.draft({ project, brief, guide: st?.guide ?? "", aspect, n, existing: await s.allJobIds(project) });
      } catch (e) {
        if (e instanceof ClaudeError) throw new ImgError(502, e.message);
        throw e;
      }
      const batch = typeof b.batch === "string" && BATCH.test(b.batch) ? b.batch : "";
      await s.addLedger({ project, batchId: null, batch, kind: "draft", model: r.usage.model, input: r.usage.input, output: r.usage.output, images: 0, usd: r.usage.usd, estimated: false, by, note: brief.slice(0, 120) }, now());
      const spec = { batch, purpose: r.purpose, labels: { project }, defaults: { aspect_ratio: aspect, image_size: st?.defaults.image_size ?? "1K", n, refs: st?.defaults.refs ?? [] }, jobs: r.jobs.map((j) => ({ id: j.id, name: j.name, round: 1, prompt: j.prompt, ...(j.aspect_ratio !== aspect ? { aspect_ratio: j.aspect_ratio } : {}) })) };
      return { spec, usage: r.usage };
    },

    /** 記帳：一個月（台灣時間）的花費，依專案、模型、種類、日期加總，加上明細。 */
    async ledger(o: { month?: string; project?: string }) {
      const month = o.month || taipeiMonth(now());
      const project = String(o.project ?? "");
      if (project && !PROJECT.test(project)) throw new ImgError(400, "專案代號不對");
      const [from, to] = monthRange(month);
      const rows = await s.ledger(from, to, project);
      const sum = (key: (r: LedgerRow) => string) => {
        const m = new Map<string, { usd: number; estimatedUsd: number; images: number; input: number; output: number; entries: number }>();
        for (const r of rows) {
          const k = key(r);
          const x = m.get(k) ?? { usd: 0, estimatedUsd: 0, images: 0, input: 0, output: 0, entries: 0 };
          x.usd += r.usd;
          if (r.estimated) x.estimatedUsd += r.usd;
          x.images += r.kind === "image" ? r.images : 0;
          x.input += r.input;
          x.output += r.output;
          x.entries++;
          m.set(k, x);
        }
        return [...m.entries()].map(([k, x]) => ({ key: k, ...x, usd: r4(x.usd), estimatedUsd: r4(x.estimatedUsd) })).sort((a, b) => b.usd - a.usd);
      };
      const total = sum(() => "total")[0] ?? { key: "total", usd: 0, estimatedUsd: 0, images: 0, input: 0, output: 0, entries: 0 };
      return {
        month,
        project,
        total,
        byProject: sum((r) => r.project),
        byModel: sum((r) => r.model),
        byKind: sum((r) => r.kind),
        byDay: sum((r) => taipeiDay(r.at)).sort((a, b) => a.key.localeCompare(b.key)),
        byBatch: sum((r) => (r.batch ? `${r.project}/${r.batch}` : `${r.project}/（起草）`)),
        entries: rows,
        prices,
        note: "Claude 照 token 與官方價目算；Gemini 是估計值（照圖的尺寸與輸入 token），實際以 GCP 帳單為準。",
      };
    },
    /** 記帳明細的 CSV（Excel 打得開：前面加 BOM）。 */
    async ledgerCsv(o: { month?: string; project?: string }) {
      const r = await this.ledger(o);
      const esc = (v: unknown) => {
        const t = String(v ?? "");
        return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
      };
      const head = ["時間", "專案", "批號", "種類", "模型", "輸入token", "輸出token", "張數", "美元", "估計", "誰", "說明"];
      const lines = r.entries.map((e) => [new Date(e.at + TZ).toISOString().slice(0, 19).replace("T", " "), e.project, e.batch, e.kind, e.model, e.input, e.output, e.images, e.usd, e.estimated ? "是" : "", e.by, e.note].map(esc).join(","));
      return { name: `img-ledger-${r.month}${r.project ? `-${r.project}` : ""}.csv`, csv: "\ufeff" + [head.join(","), ...lines].join("\r\n") + "\r\n" };
    },
  };
}
export type Images = ReturnType<typeof createImages>;
