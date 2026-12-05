// 產圖前後用 Claude（使用者的 Anthropic Console 額度，ANTHROPIC_API_KEY 放 Secret Manager）：
// 審圖：看每一張候選圖，照 prompt 和參考圖打分、挑首選，全部不合格時改寫 prompt；
// 起草：館主打一句需求，Claude 照專案的風格說明寫出批次檔的 jobs。Claude 不會畫圖，畫圖的是 Gemini。
import Anthropic from "@anthropic-ai/sdk";
import { ASPECTS } from "./spec.ts";

/** 每百萬 token 的美元價（輸入、輸出），用來估每一批花了多少。 */
const PRICE: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};
export interface Usage {
  model: string;
  input: number;
  output: number;
  usd: number;
}
function usageOf(model: string, u: any): Usage {
  const input = Number(u?.input_tokens ?? 0) + Number(u?.cache_read_input_tokens ?? 0) + Number(u?.cache_creation_input_tokens ?? 0);
  const output = Number(u?.output_tokens ?? 0);
  const [pi, po] = PRICE[model] ?? [0, 0];
  return { model, input, output, usd: (input * pi + output * po) / 1e6 };
}

export class ClaudeError extends Error {
  constructor(message: string, public transient: boolean) {
    super(message);
  }
}

/** 測試可以換掉的最小介面（就是 SDK 的 client.beta.messages.create）。 */
export interface ClaudeClient {
  beta: { messages: { create(params: any): Promise<any> } };
}

export interface ReviewInput {
  name: string;
  prompt: string;
  refs: { label: string; jpeg: Buffer }[];
  candidates: { file: string; jpeg: Buffer }[];
  /** 這是第幾輪、還能不能再重產（不能的話不用寫新 prompt）。 */
  canRetry: boolean;
}
export interface ReviewItem {
  file: string;
  score: number; // 0～10
  pass: boolean;
  issues: string;
}
export interface ReviewResult {
  items: ReviewItem[];
  best: string | null;
  summary: string;
  revisedPrompt: string;
  usage: Usage;
}
export interface DraftInput {
  project: string;
  brief: string;
  guide: string; // 專案的風格說明（館主在後台寫的）
  aspect: string;
  n: number;
  existing: string[]; // 這個專案已經用過的 job id（避免撞名）
}
export interface DraftResult {
  purpose: string;
  jobs: { id: string; name: string; prompt: string; aspect_ratio: string }[];
  usage: Usage;
}

const REVIEW_SYSTEM = `你是遊戲美術總監，替一個台灣的獨立遊戲與小說團隊初篩 AI 產生的候選圖（圖是 Gemini 畫的）。
每一張都照下面檢查，寫成繁體中文：
1. 有沒有照 prompt：人物、服裝、髮型、道具、構圖、裁切、背景、比例。
2. 常見 AI 瑕疵：手指數量與手的結構、四肢、臉部崩壞、多餘或融在一起的肢體、武器或道具斷裂穿模。
3. 禁止事項：prompt 寫了不要的東西（文字、字母、浮水印、邊框、宗教符號、像真實國徽或商標……）出現就不合格。
4. 有參考圖時：畫風（線條、上色、光線）要一致；參考圖是人物時，臉與造型要認得出是同一人。
5. 2x2 四格之類的分格圖：格子要整齊、能切開。
評分 0～10：8 以上可以直接用，6～7 小修或勉強可用，5 以下不合格。pass 只有在沒有明顯瑕疵、可以直接用的時候才是 true。
issues 寫具體的問題（例如「左手六根手指」「背景出現看板文字」），沒問題就寫「無明顯問題」。
best 是最好且 pass 的那一張的檔名；沒有任何一張 pass 時填空字串。
summary 用一兩句話說這一組的整體狀況。
revised_prompt：沒有任何一張 pass、而且允許重產時，改寫 prompt（英文，保留原 prompt 的所有規定與風格段落，只針對這次出錯的地方加強或改寫）；其他情況填空字串。`;

const DRAFT_SYSTEM = `你替一個台灣的獨立遊戲與小說團隊寫產圖用的 prompt，產圖模型是 Google Gemini 圖片模型。
- prompt 一律用英文，具體描述主體、服裝、動作、構圖、裁切、背景、光線與畫風；一段完整的句子，不用條列。
- 專案的風格說明要完整照做：裡面要求固定加在 prompt 裡的段落（畫風、禁止事項）要逐字放進每一個 prompt。
- 預設一律寫進：沒有文字、字母、數字、浮水印、簽名、邊框；原創設計，不模仿特定作品或畫家。
- 一個 job 是一張圖的需求（Gemini 會照同一個 prompt 產好幾張讓人挑）。需求提到幾個不同的畫面，就拆成幾個 job。
- id 用小寫英文、數字和底線，簡短有意義，不能和已用過的 id 重複；name 用繁體中文寫給人看的名稱。
- purpose 用繁體中文一句話說這批是做什麼的。`;

function client(apiKey: string): ClaudeClient {
  return new Anthropic({ apiKey }) as unknown as ClaudeClient;
}

export function createClaude(o: { apiKey?: string; client?: ClaudeClient; reviewModel: string; draftModel: string }) {
  const c = o.client ?? client(o.apiKey ?? "");

  async function call(model: string, effort: "low" | "medium" | "high", system: string, content: any[], schema: Record<string, unknown>): Promise<{ data: any; usage: Usage }> {
    let r: any;
    try {
      r = await c.beta.messages.create({
        model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system,
        output_config: { effort, format: { type: "json_schema", schema } },
        messages: [{ role: "user", content }],
      });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new ClaudeError("Claude API 金鑰不對或沒有權限（ANTHROPIC_API_KEY）", false);
      if (e instanceof Anthropic.BadRequestError) throw new ClaudeError(`Claude 不收這個請求：${e.message.slice(0, 200)}`, false);
      if (e instanceof Anthropic.RateLimitError) throw new ClaudeError("Claude API 額度或速率到上限，稍後再試", true);
      if (e instanceof Anthropic.APIConnectionError) throw new ClaudeError("連不到 Claude API", true);
      if (e instanceof Anthropic.APIError) throw new ClaudeError(`Claude API 錯誤（${e.status}）`, (e.status ?? 500) >= 500);
      throw e;
    }
    const usage = usageOf(String(r.model ?? model), r.usage);
    if (r.stop_reason === "refusal") throw new ClaudeError(`Claude 拒絕處理（${r.stop_details?.category ?? "未說明"}）`, false);
    if (r.stop_reason === "max_tokens") throw new ClaudeError("Claude 的回答太長被截斷", false);
    const text = (r.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    try {
      return { data: JSON.parse(text), usage };
    } catch {
      throw new ClaudeError("Claude 回的格式不對", true);
    }
  }

  const jpeg = (b: Buffer) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b.toString("base64") } });

  return {
    reviewModel: o.reviewModel,
    draftModel: o.draftModel,

    async review(x: ReviewInput): Promise<ReviewResult> {
      const content: any[] = [];
      for (const r of x.refs) content.push({ type: "text", text: `參考圖：${r.label}` }, jpeg(r.jpeg));
      for (const cnd of x.candidates) content.push({ type: "text", text: `候選圖：${cnd.file}` }, jpeg(cnd.jpeg));
      content.push({ type: "text", text: `這一組是「${x.name}」。產圖用的 prompt：\n\n${x.prompt}\n\n${x.canRetry ? "如果沒有任何一張 pass，可以重產：請寫 revised_prompt。" : "這是最後一輪，不能再重產：revised_prompt 填空字串。"}` });
      const files = x.candidates.map((cnd) => cnd.file);
      const schema = {
        type: "object",
        additionalProperties: false,
        required: ["items", "best", "summary", "revised_prompt"],
        properties: {
          items: { type: "array", items: { type: "object", additionalProperties: false, required: ["file", "score", "pass", "issues"], properties: { file: { type: "string", enum: files }, score: { type: "integer" }, pass: { type: "boolean" }, issues: { type: "string" } } } },
          best: { type: "string", enum: [...files, ""] },
          summary: { type: "string" },
          revised_prompt: { type: "string" },
        },
      };
      const { data, usage } = await call(o.reviewModel, "medium", REVIEW_SYSTEM, content, schema);
      const items: ReviewItem[] = (Array.isArray(data.items) ? data.items : [])
        .filter((i: any) => files.includes(i.file))
        .map((i: any) => ({ file: i.file, score: Math.max(0, Math.min(10, Math.round(Number(i.score) || 0))), pass: !!i.pass, issues: String(i.issues ?? "").slice(0, 500) }));
      const best = files.includes(data.best) && items.find((i) => i.file === data.best)?.pass ? data.best : null;
      return { items, best, summary: String(data.summary ?? "").slice(0, 500), revisedPrompt: x.canRetry && !best ? String(data.revised_prompt ?? "").trim().slice(0, 8000) : "", usage };
    },

    async draft(x: DraftInput): Promise<DraftResult> {
      const schema = {
        type: "object",
        additionalProperties: false,
        required: ["purpose", "jobs"],
        properties: {
          purpose: { type: "string" },
          jobs: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "name", "prompt", "aspect_ratio"], properties: { id: { type: "string" }, name: { type: "string" }, prompt: { type: "string" }, aspect_ratio: { type: "string", enum: [...ASPECTS] } } } },
        },
      };
      const text = `專案：${x.project}\n預設比例：${x.aspect}（需求沒特別說就用這個）\n每個 job 產 ${x.n} 張讓人挑。\n已用過的 id：${x.existing.slice(-200).join(", ") || "（沒有）"}\n\n專案的風格說明：\n${x.guide || "（沒有寫，照需求自己判斷畫風）"}\n\n需求：\n${x.brief}`;
      const { data, usage } = await call(o.draftModel, "high", DRAFT_SYSTEM, [{ type: "text", text }], schema);
      const jobs = (Array.isArray(data.jobs) ? data.jobs : []).map((j: any) => ({ id: String(j.id ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 60), name: String(j.name ?? "").slice(0, 80), prompt: String(j.prompt ?? "").slice(0, 8000), aspect_ratio: (ASPECTS as readonly string[]).includes(j.aspect_ratio) ? j.aspect_ratio : x.aspect }));
      return { purpose: String(data.purpose ?? "").slice(0, 500), jobs, usage };
    },
  };
}
export type Claude = ReturnType<typeof createClaude>;
