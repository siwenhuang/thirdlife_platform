// 產圖批次檔：沿用 ai-image-studio 的 jobs.json 格式（batch、purpose、labels.project、defaults、jobs），
// 讓 repo 裡的舊批次檔可以原封不動丟上來。檔名照舊：<id>/<id>_r<輪>_<第幾張>.png。核心 platform/IMAGE_GEN.md。

export const ASPECTS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"] as const;
export const SIZES = ["1K", "2K", "4K"] as const;
export const MAX_N = 8;
export const MAX_REFS = 6;
export const MAX_IMAGES = 200; // 一批最多幾張（含之後重產的不算）
export const PROMPT_MAX = 8000;

export interface JobSpec {
  id: string;
  name: string;
  round: number;
  prompt: string;
  n: number;
  aspect: string;
  size: string;
  refs: string[];
}
export interface BatchSpec {
  batch: string;
  purpose: string;
  project: string;
  jobs: JobSpec[];
  /** 原始的批次檔（存起來，之後匯出用）。 */
  raw: unknown;
}

export class SpecError extends Error {}

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$/;
export const PROJECT = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const BATCH = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;

/** 參考圖路徑：repo 裡的相對路徑（art/raw/style_base.png），或 out:<批號>/<檔名> 指之前產過的圖。 */
export function cleanRef(v: unknown): string {
  const s = String(v ?? "").trim().replace(/\\/g, "/").replace(/^\.\/+/, "");
  if (!s || s.length > 200 || s.startsWith("/") || s.split("/").some((p) => p === ".." || p === "") || !/^[\w./:-]+$/.test(s)) throw new SpecError(`參考圖路徑不對：${String(v).slice(0, 80)}`);
  if (!/\.(png|jpe?g|webp)$/i.test(s)) throw new SpecError(`參考圖只收 png、jpg、webp：${s}`);
  return s;
}

/** 參考圖在 bucket 裡的位置。 */
export function refBlob(project: string, ref: string): string {
  return ref.startsWith("out:") ? `projects/${project}/out/${ref.slice(4)}` : `projects/${project}/refs/${ref}`;
}
export const outBlob = (project: string, batch: string, file: string) => `projects/${project}/out/${batch}/${file}`;
export const thumbBlob = (project: string, batch: string, file: string) => `projects/${project}/thumb/${batch}/${file.replace(/\.\w+$/, ".webp")}`;
export const itemFile = (id: string, round: number, k: number) => `${id}/${id}_r${round}_${k}.png`;

export function mimeOf(path: string): string {
  const e = path.toLowerCase().split(".").pop();
  return e === "png" ? "image/png" : e === "webp" ? "image/webp" : "image/jpeg";
}

const pick = <T extends string>(v: unknown, list: readonly T[], what: string, fallback: T): T => {
  if (v === undefined || v === null || v === "") return fallback;
  if (!list.includes(String(v) as T)) throw new SpecError(`${what}只能是 ${list.join("、")}（收到 ${String(v)}）`);
  return String(v) as T;
};
const count = (v: unknown, fallback: number): number => {
  if (v === undefined || v === null) return fallback;
  const x = Number(v);
  if (!Number.isInteger(x) || x < 1 || x > MAX_N) throw new SpecError(`張數要是 1～${MAX_N}`);
  return x;
};
const refList = (v: unknown, fallback: string[]): string[] => {
  if (v === undefined || v === null) return fallback;
  if (!Array.isArray(v)) throw new SpecError("refs 要是陣列");
  if (v.length > MAX_REFS) throw new SpecError(`參考圖最多 ${MAX_REFS} 張`);
  return v.map(cleanRef);
};

/** 檢查並整理批次檔。project 沒寫在 labels.project 時用參數給的。 */
export function parseSpec(raw: any, o: { project?: string; batch?: string } = {}): BatchSpec {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new SpecError("批次檔要是一個 JSON 物件");
  const project = String(o.project || raw.labels?.project || raw.project || "").trim();
  if (!PROJECT.test(project)) throw new SpecError("要有專案代號（labels.project，小寫英數字和 -，例如 wulin-guanzhu）");
  const batch = String(o.batch || raw.batch || "").trim();
  if (!BATCH.test(batch)) throw new SpecError("要有批號（batch，英數字、_、-，例如 h009）");
  const d = raw.defaults ?? {};
  const aspect = pick(d.aspect_ratio, ASPECTS, "比例", "1:1");
  const size = pick(d.image_size, SIZES, "尺寸", "1K");
  const n = count(d.n, 4);
  const refs = refList(d.refs, []);
  if (!Array.isArray(raw.jobs) || !raw.jobs.length) throw new SpecError("jobs 是空的");
  const seen = new Set<string>();
  const jobs: JobSpec[] = raw.jobs.map((j: any, i: number) => {
    const id = String(j?.id ?? "");
    if (!ID.test(id)) throw new SpecError(`第 ${i + 1} 個 job 的 id 不對（英數字、_、-）`);
    if (seen.has(id)) throw new SpecError(`job id 重複：${id}`);
    seen.add(id);
    const prompt = String(j.prompt ?? "").trim();
    if (!prompt) throw new SpecError(`${id} 沒有 prompt`);
    if (prompt.length > PROMPT_MAX) throw new SpecError(`${id} 的 prompt 太長（最多 ${PROMPT_MAX} 字）`);
    const round = j.round === undefined ? 1 : Number(j.round);
    if (!Number.isInteger(round) || round < 1 || round > 99) throw new SpecError(`${id} 的 round 不對`);
    return { id, name: String(j.name ?? id).slice(0, 80), round, prompt, n: count(j.n, n), aspect: pick(j.aspect_ratio, ASPECTS, `${id} 的比例`, aspect), size: pick(j.image_size, SIZES, `${id} 的尺寸`, size), refs: refList(j.refs, refs) };
  });
  const total = jobs.reduce((a, j) => a + j.n, 0);
  if (total > MAX_IMAGES) throw new SpecError(`一批最多 ${MAX_IMAGES} 張（這批 ${total} 張），請拆成幾批`);
  return { batch, purpose: String(raw.purpose ?? "").slice(0, 500), project, jobs, raw };
}
