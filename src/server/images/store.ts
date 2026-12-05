// 產圖的資料表（tl_img_ 開頭，和平台其他表同一個資料庫）。圖本身放 Cloud Storage，這裡只記索引、狀態、AI 評分與選圖。
import type pg from "pg";

type Q = Pick<pg.Pool, "query">;
const ms = (v: unknown) => (v == null ? null : new Date(v as string).getTime());
const n = (v: unknown) => Number(v);
const J = (v: unknown, d: any) => {
  try {
    return v == null || v === "" ? d : JSON.parse(String(v));
  } catch {
    return d;
  }
};

/** generating 產圖中、reviewing AI 審圖中、ready 等人選、picked 已選定、needs_human AI 覺得都不行（重產也用完了）、failed 全部產失敗。 */
export type JobStatus = "generating" | "reviewing" | "ready" | "picked" | "needs_human" | "failed";
export type Decision = "" | "approve" | "reject";

export interface ImgBatch {
  id: number;
  project: string;
  name: string;
  purpose: string;
  spec: unknown;
  review: boolean; // 產完交給 Claude 審
  autoPick: boolean; // Claude 的首選直接選用
  maxRounds: number; // AI 最多自動重產幾輪
  createdBy: string;
  createdAt: number;
  usage: Record<string, { input: number; output: number; usd: number }>;
  images: number; // 產成功的張數
}
export interface ImgJob {
  batchId: number;
  jobId: string;
  name: string;
  prompt: string; // 目前這一輪的 prompt
  aspect: string;
  size: string;
  n: number;
  refs: string[];
  firstRound: number;
  round: number;
  status: JobStatus;
  summary: string; // AI 對這一組的說明，或審圖失敗的原因
  updatedAt: number;
}
export interface ImgItem {
  id: number;
  batchId: number;
  jobId: string;
  round: number;
  k: number;
  file: string; // <id>/<id>_r1_1.png
  prompt: string;
  status: "queued" | "running" | "done" | "failed";
  error: string;
  attempts: number;
  blob: string;
  thumb: string;
  mime: string;
  bytes: number;
  width: number;
  height: number;
  aiScore: number | null;
  aiPass: boolean | null;
  aiNote: string;
  aiBest: boolean;
  decision: Decision;
  decisionNote: string;
  decidedBy: string;
  decidedAt: number | null;
  createdAt: number;
  doneAt: number | null;
}
export interface ImgStyle {
  project: string;
  guide: string;
  defaults: { aspect_ratio?: string; image_size?: string; n?: number; refs?: string[] };
  updatedAt: number;
}

/** 記帳的一筆：image 產一張圖（Gemini，估計值）、review 審一組（Claude）、draft 起草（Claude）。 */
export type LedgerKind = "image" | "review" | "draft";
export interface LedgerRow {
  id: number;
  at: number;
  project: string;
  batchId: number | null;
  batch: string;
  kind: LedgerKind;
  model: string;
  input: number;
  output: number;
  images: number;
  usd: number;
  estimated: boolean; // true＝照價目表估的（Gemini），以 GCP 帳單為準
  by: string;
  note: string;
}
const toLedger = (r: any): LedgerRow => ({ id: n(r.id), at: ms(r.at)!, project: r.project, batchId: r.batch_id == null ? null : n(r.batch_id), batch: r.batch, kind: r.kind, model: r.model, input: n(r.input_tokens), output: n(r.output_tokens), images: n(r.images), usd: Number(r.usd), estimated: r.estimated, by: r.by_who, note: r.note });

const toBatch = (r: any): ImgBatch => ({ id: n(r.id), project: r.project, name: r.name, purpose: r.purpose, spec: J(r.spec, null), review: r.review, autoPick: r.auto_pick, maxRounds: n(r.max_rounds), createdBy: r.created_by, createdAt: ms(r.created_at)!, usage: J(r.usage, {}), images: n(r.images) });
const toJob = (r: any): ImgJob => ({ batchId: n(r.batch_id), jobId: r.job_id, name: r.name, prompt: r.prompt, aspect: r.aspect, size: r.size, n: n(r.n), refs: J(r.refs, []), firstRound: n(r.first_round), round: n(r.round), status: r.status, summary: r.summary, updatedAt: ms(r.updated_at)! });
const toItem = (r: any): ImgItem => ({
  id: n(r.id),
  batchId: n(r.batch_id),
  jobId: r.job_id,
  round: n(r.round),
  k: n(r.k),
  file: r.file,
  prompt: r.prompt,
  status: r.status,
  error: r.error,
  attempts: n(r.attempts),
  blob: r.blob,
  thumb: r.thumb,
  mime: r.mime,
  bytes: n(r.bytes),
  width: n(r.width),
  height: n(r.height),
  aiScore: r.ai_score == null ? null : n(r.ai_score),
  aiPass: r.ai_pass,
  aiNote: r.ai_note,
  aiBest: r.ai_best,
  decision: r.decision,
  decisionNote: r.decision_note,
  decidedBy: r.decided_by,
  decidedAt: ms(r.decided_at),
  createdAt: ms(r.created_at)!,
  doneAt: ms(r.done_at),
});

export function createImgStore(db: Q) {
  return {
    async init() {
      const sql = [
        `create table if not exists tl_img_batches (id bigserial primary key, project text not null, name text not null, purpose text not null default '', spec text not null default '', review boolean not null default true, auto_pick boolean not null default false, max_rounds integer not null default 2, created_by text not null default '', created_at timestamptz not null, usage text not null default '{}', images integer not null default 0)`,
        `create unique index if not exists tl_img_batches_name on tl_img_batches (project, name)`,
        `create table if not exists tl_img_jobs (batch_id bigint not null, job_id text not null, name text not null default '', prompt text not null, aspect text not null, size text not null, n integer not null, refs text not null default '[]', first_round integer not null default 1, round integer not null default 1, status text not null, summary text not null default '', updated_at timestamptz not null, primary key (batch_id, job_id))`,
        `create table if not exists tl_img_items (id bigserial primary key, batch_id bigint not null, job_id text not null, round integer not null, k integer not null, file text not null, prompt text not null, status text not null default 'queued', error text not null default '', attempts integer not null default 0, blob text not null default '', thumb text not null default '', mime text not null default '', bytes integer not null default 0, width integer not null default 0, height integer not null default 0, ai_score integer, ai_pass boolean, ai_note text not null default '', ai_best boolean not null default false, decision text not null default '', decision_note text not null default '', decided_by text not null default '', decided_at timestamptz, created_at timestamptz not null, done_at timestamptz)`,
        `create index if not exists tl_img_items_job on tl_img_items (batch_id, job_id, round)`,
        `create table if not exists tl_img_ledger (id bigserial primary key, at timestamptz not null, project text not null, batch_id bigint, batch text not null default '', kind text not null, model text not null, input_tokens integer not null default 0, output_tokens integer not null default 0, images integer not null default 0, usd double precision not null default 0, estimated boolean not null default false, by_who text not null default '', note text not null default '')`,
        `create index if not exists tl_img_ledger_at on tl_img_ledger (at)`,
        `create table if not exists tl_img_styles (project text primary key, guide text not null default '', defaults text not null default '{}', updated_at timestamptz not null)`,
      ];
      for (const s of sql) await db.query(s);
    },

    async batchByName(project: string, name: string): Promise<ImgBatch | null> {
      const { rows } = await db.query(`select * from tl_img_batches where project = $1 and name = $2`, [project, name]);
      return rows[0] ? toBatch(rows[0]) : null;
    },
    async batch(id: number): Promise<ImgBatch | null> {
      const { rows } = await db.query(`select * from tl_img_batches where id = $1`, [id]);
      return rows[0] ? toBatch(rows[0]) : null;
    },
    async batches(project = "", limit = 50): Promise<ImgBatch[]> {
      const { rows } = project ? await db.query(`select * from tl_img_batches where project = $1 order by id desc limit $2`, [project, limit]) : await db.query(`select * from tl_img_batches order by id desc limit $1`, [limit]);
      return rows.map(toBatch);
    },
    async createBatch(b: { project: string; name: string; purpose: string; spec: unknown; review: boolean; autoPick: boolean; maxRounds: number; createdBy: string }, now: number): Promise<number> {
      const { rows } = await db.query(`insert into tl_img_batches (project, name, purpose, spec, review, auto_pick, max_rounds, created_by, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`, [b.project, b.name, b.purpose, JSON.stringify(b.spec), b.review, b.autoPick, b.maxRounds, b.createdBy, new Date(now)]);
      return n(rows[0].id);
    },
    async setBatchFlags(id: number, f: { autoPick?: boolean; review?: boolean }): Promise<void> {
      if (f.autoPick !== undefined) await db.query(`update tl_img_batches set auto_pick = $2 where id = $1`, [id, f.autoPick]);
      if (f.review !== undefined) await db.query(`update tl_img_batches set review = $2 where id = $1`, [id, f.review]);
    },
    async addUsage(id: number, u: { model: string; input: number; output: number; usd: number }): Promise<void> {
      const b = await this.batch(id);
      if (!b) return;
      const cur = b.usage[u.model] ?? { input: 0, output: 0, usd: 0 };
      b.usage[u.model] = { input: cur.input + u.input, output: cur.output + u.output, usd: Math.round((cur.usd + u.usd) * 1e6) / 1e6 };
      await db.query(`update tl_img_batches set usage = $2 where id = $1`, [id, JSON.stringify(b.usage)]);
    },

    async addJob(j: Omit<ImgJob, "updatedAt" | "summary">, now: number): Promise<void> {
      await db.query(`insert into tl_img_jobs (batch_id, job_id, name, prompt, aspect, size, n, refs, first_round, round, status, updated_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`, [j.batchId, j.jobId, j.name, j.prompt, j.aspect, j.size, j.n, JSON.stringify(j.refs), j.firstRound, j.round, j.status, new Date(now)]);
    },
    async job(batchId: number, jobId: string): Promise<ImgJob | null> {
      const { rows } = await db.query(`select * from tl_img_jobs where batch_id = $1 and job_id = $2`, [batchId, jobId]);
      return rows[0] ? toJob(rows[0]) : null;
    },
    async jobs(batchId: number): Promise<ImgJob[]> {
      const { rows } = await db.query(`select * from tl_img_jobs where batch_id = $1 order by job_id`, [batchId]);
      return rows.map(toJob);
    },
    async allJobIds(project: string): Promise<string[]> {
      const { rows } = await db.query(`select distinct j.job_id from tl_img_jobs j join tl_img_batches b on b.id = j.batch_id where b.project = $1`, [project]);
      return rows.map((r: any) => r.job_id);
    },
    async jobCounts(batchIds: number[]): Promise<{ batchId: number; status: JobStatus; c: number }[]> {
      if (!batchIds.length) return [];
      const ph = batchIds.map((_, i) => `$${i + 1}`).join(", ");
      const { rows } = await db.query(`select batch_id, status, count(*)::int as c from tl_img_jobs where batch_id in (${ph}) group by batch_id, status`, batchIds);
      return rows.map((r: any) => ({ batchId: n(r.batch_id), status: r.status, c: n(r.c) }));
    },
    /** 只有目前是 from 的時候才改（兩張圖同時產完時，只有一個能接手審圖）。 */
    async moveJob(batchId: number, jobId: string, from: JobStatus[], to: JobStatus, now: number, patch: { summary?: string; prompt?: string; round?: number } = {}): Promise<boolean> {
      const { rows } = await db.query(
        `update tl_img_jobs set status = $4, updated_at = $5, summary = coalesce($6, summary), prompt = coalesce($7, prompt), round = coalesce($8, round) where batch_id = $1 and job_id = $2 and status = any($3) returning job_id`,
        [batchId, jobId, from, to, new Date(now), patch.summary ?? null, patch.prompt ?? null, patch.round ?? null],
      );
      return rows.length > 0;
    },

    async addItem(i: { batchId: number; jobId: string; round: number; k: number; file: string; prompt: string }, now: number): Promise<number> {
      const { rows } = await db.query(`insert into tl_img_items (batch_id, job_id, round, k, file, prompt, created_at) values ($1, $2, $3, $4, $5, $6, $7) returning id`, [i.batchId, i.jobId, i.round, i.k, i.file, i.prompt, new Date(now)]);
      return n(rows[0].id);
    },
    async item(id: number): Promise<ImgItem | null> {
      const { rows } = await db.query(`select * from tl_img_items where id = $1`, [id]);
      return rows[0] ? toItem(rows[0]) : null;
    },
    async items(batchId: number, jobId?: string): Promise<ImgItem[]> {
      const { rows } = jobId ? await db.query(`select * from tl_img_items where batch_id = $1 and job_id = $2 order by round, k`, [batchId, jobId]) : await db.query(`select * from tl_img_items where batch_id = $1 order by job_id, round, k`, [batchId]);
      return rows.map(toItem);
    },
    async startItem(id: number): Promise<void> {
      await db.query(`update tl_img_items set status = 'running', attempts = attempts + 1 where id = $1`, [id]);
    },
    async finishItem(id: number, x: { file: string; blob: string; thumb: string; mime: string; bytes: number; width: number; height: number }, now: number): Promise<void> {
      await db.query(`update tl_img_items set status = 'done', error = '', file = $2, blob = $3, thumb = $4, mime = $5, bytes = $6, width = $7, height = $8, done_at = $9 where id = $1`, [id, x.file, x.blob, x.thumb, x.mime, x.bytes, x.width, x.height, new Date(now)]);
      await db.query(`update tl_img_batches set images = images + 1 where id = (select batch_id from tl_img_items where id = $1)`, [id]);
    },
    async failItem(id: number, error: string, final: boolean, now: number): Promise<void> {
      await db.query(`update tl_img_items set status = $2, error = $3, done_at = $4 where id = $1`, [id, final ? "failed" : "queued", error.slice(0, 500), final ? new Date(now) : null]);
    },
    async scoreItem(id: number, s: { score: number; pass: boolean; note: string; best: boolean }): Promise<void> {
      await db.query(`update tl_img_items set ai_score = $2, ai_pass = $3, ai_note = $4, ai_best = $5 where id = $1`, [id, s.score, s.pass, s.note, s.best]);
    },
    async decide(id: number, decision: Decision, note: string, by: string, now: number): Promise<void> {
      await db.query(`update tl_img_items set decision = $2, decision_note = $3, decided_by = $4, decided_at = $5 where id = $1`, [id, decision, note.slice(0, 300), decision ? by : "", decision ? new Date(now) : null]);
    },

    async addLedger(r: Omit<LedgerRow, "id" | "at">, now: number): Promise<void> {
      await db.query(`insert into tl_img_ledger (at, project, batch_id, batch, kind, model, input_tokens, output_tokens, images, usd, estimated, by_who, note) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`, [new Date(now), r.project, r.batchId, r.batch, r.kind, r.model, Math.round(r.input), Math.round(r.output), r.images, Math.round(r.usd * 1e6) / 1e6, r.estimated, r.by, r.note.slice(0, 300)]);
    },
    /** [from, to) 之間的帳，舊的在前。 */
    async ledger(from: number, to: number, project = ""): Promise<LedgerRow[]> {
      const { rows } = project
        ? await db.query(`select * from tl_img_ledger where at >= $1 and at < $2 and project = $3 order by at, id`, [new Date(from), new Date(to), project])
        : await db.query(`select * from tl_img_ledger where at >= $1 and at < $2 order by at, id`, [new Date(from), new Date(to)]);
      return rows.map(toLedger);
    },

    async style(project: string): Promise<ImgStyle | null> {
      const { rows } = await db.query(`select * from tl_img_styles where project = $1`, [project]);
      return rows[0] ? { project: rows[0].project, guide: rows[0].guide, defaults: J(rows[0].defaults, {}), updatedAt: ms(rows[0].updated_at)! } : null;
    },
    async styles(): Promise<ImgStyle[]> {
      const { rows } = await db.query(`select * from tl_img_styles order by project`);
      return rows.map((r: any) => ({ project: r.project, guide: r.guide, defaults: J(r.defaults, {}), updatedAt: ms(r.updated_at)! }));
    },
    async saveStyle(s: { project: string; guide: string; defaults: ImgStyle["defaults"] }, now: number): Promise<void> {
      await db.query(`delete from tl_img_styles where project = $1`, [s.project]);
      await db.query(`insert into tl_img_styles (project, guide, defaults, updated_at) values ($1, $2, $3, $4)`, [s.project, s.guide, JSON.stringify(s.defaults), new Date(now)]);
    },
  };
}
export type ImgStore = ReturnType<typeof createImgStore>;
