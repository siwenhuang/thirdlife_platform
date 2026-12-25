import { attachCourt } from "./games/court.mjs";
// 第三人生平台的伺服器入口。
// 環境變數：DATABASE_URL（和館主同一個資料庫，放 Secret Manager）、FIREBASE_PROJECT_ID、FIREBASE_API_KEY、
// ADMIN_EMAILS（後台帳號，逗號分隔）、NOVEL_API_KEY（小說送稿金鑰）、GA_ID、SITE_ORIGIN、DEV_AUTH（只限本機）、
// GUANZHU_ORIGIN、GUANZHU_GRANT_KEY（和館主共用的開通金鑰）、
// SAO_ORIGIN、SAO_GRANT_KEY（和刀劍神遊共用的開通金鑰，Secret Manager 的 sao-grant-key）、
// AGENT_API_KEY（AI 代理金鑰）、AGENT_AS（AI 代理發文用的平台帳號 Email）、
// 社群直接發文：FB_PAGE_ID、FB_PAGE_TOKEN、IG_USER_ID（IG_TOKEN，沒設用 FB_PAGE_TOKEN）、THREADS_USER_ID、THREADS_TOKEN（核心 platform/SOCIAL.md）。
// 產圖（核心 platform/IMAGE_GEN.md）：IMG_BUCKET（放圖的 bucket，沒設就不能產圖）、GCP_PROJECT、IMG_MODEL、IMG_LOCATION、
// IMG_QUEUE、IMG_QUEUE_LOCATION、IMG_TASK_SA（Cloud Tasks；沒設 IMG_QUEUE 就在同一個程序裡跑，只限本機）、
// ANTHROPIC_API_KEY（Claude 審圖與起草）、IMG_REVIEW_MODEL、IMG_DRAFT_MODEL、GCP_ACCESS_TOKEN（只限本機）、IMG_FAKE=1（只限 DEV_AUTH：假的產圖，試後台畫面）、
// IMG_GEMINI_PRICE（記帳用的 Gemini 估價，JSON：{"input":每百萬輸入 token 美元,"image":{"1K":每張美元,…}}）。
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { createAuth } from "./auth.ts";
import { createStore } from "./store.ts";
import { createHandler } from "./http.ts";
import { loadLore } from "./lore.ts";
import { loadWorlds } from "./worlds.ts";
import { publishersFromEnv } from "./meta.ts";
import { createImgStore } from "./images/store.ts";
import { createImages, parseGeminiPrice } from "./images/service.ts";
import { createClaude } from "./images/claude.ts";
import { cloudTasksQueue, fakeGenerator, gcsBlobs, geminiGenerator, inlineQueue, memoryBlobs, oidcVerifier, tokenSource, type Queue } from "./images/gcp.ts";

const env = process.env;
const ROOT = process.cwd();
const devAuth = env.DEV_AUTH === "1";
const projectId = env.FIREBASE_PROJECT_ID ?? "";

async function pool(): Promise<pg.Pool> {
  if (env.DATABASE_URL) return new pg.Pool({ connectionString: env.DATABASE_URL, max: 5 });
  if (!devAuth) throw new Error("沒有設定 DATABASE_URL");
  console.warn("沒有設定 DATABASE_URL：資料只存在記憶體裡（開發模式），重開就沒了。");
  const { newDb } = await import("pg-mem");
  const { Pool } = newDb().adapters.createPg();
  return new Pool() as unknown as pg.Pool;
}

const db = await pool();
const store = createStore(db);
await store.init();

// ── 產圖 ──
const origin = env.SITE_ORIGIN ?? "https://thirdlifegame.app";
const gcpProject = env.GCP_PROJECT ?? "vietgo-184001";
const token = tokenSource({ envToken: env.GCP_ACCESS_TOKEN });
const imgStore = createImgStore(db);
await imgStore.init();
const taskUrl = `${origin}/api/tasks/img`;
const inline = env.IMG_QUEUE ? null : inlineQueue();
const queue: Queue = env.IMG_QUEUE
  ? cloudTasksQueue({ project: gcpProject, location: env.IMG_QUEUE_LOCATION ?? "asia-east1", queue: env.IMG_QUEUE, url: taskUrl, serviceAccount: env.IMG_TASK_SA ?? "", token })
  : inline!;
if (!env.IMG_QUEUE && env.IMG_BUCKET && !devAuth) console.warn("沒有設定 IMG_QUEUE：產圖在同一個程序裡跑，Cloud Run 上可能做到一半被凍結。");
const images = createImages({
  store: imgStore,
  blobs: env.IMG_BUCKET ? gcsBlobs({ bucket: env.IMG_BUCKET, token }) : memoryBlobs(),
  gen: devAuth && env.IMG_FAKE === "1" ? fakeGenerator() : env.IMG_BUCKET ? geminiGenerator({ project: gcpProject, location: env.IMG_LOCATION ?? "global", model: env.IMG_MODEL ?? "gemini-3.1-flash-image", token }) : null,
  prices: parseGeminiPrice(env.IMG_GEMINI_PRICE),
  claude: env.ANTHROPIC_API_KEY ? createClaude({ apiKey: env.ANTHROPIC_API_KEY, reviewModel: env.IMG_REVIEW_MODEL ?? "claude-sonnet-5-5", draftModel: env.IMG_DRAFT_MODEL ?? "claude-opus-5-5" }) : null,
  queue,
});
inline?.bind((t, a) => images.runTask(t, a));

const handle = createHandler({
  store,
  auth: createAuth({ projectId, devAuth }),
  site: {
    origin,
    gaId: env.GA_ID ?? "",
    client: { firebase: projectId ? { apiKey: env.FIREBASE_API_KEY ?? "", authDomain: env.FIREBASE_AUTH_DOMAIN ?? `${projectId}.firebaseapp.com`, projectId } : null, dev: devAuth },
  },
  adminEmails: (env.ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
  novelKey: env.NOVEL_API_KEY ?? "",
  publicDir: join(ROOT, "dist", "public"),
  homeHtml: readFileSync(join(ROOT, "content", "home.html"), "utf8"),
  updates: existsSync(join(ROOT, "content", "updates.md")) ? readFileSync(join(ROOT, "content", "updates.md"), "utf8") : "",
  lore: loadLore(join(ROOT, "content", "lore")),
  worlds: loadWorlds(env),
  publishers: publishersFromEnv(env),
  agentKey: env.AGENT_API_KEY ?? "",
  agentAs: env.AGENT_AS ?? "",
  images,
  taskAuth: env.IMG_QUEUE && env.IMG_TASK_SA ? oidcVerifier({ audience: taskUrl, serviceAccount: env.IMG_TASK_SA }) : undefined,
  corsOrigins: /^https:\/\/([a-z0-9-]+\.)?thirdlifegame\.app$|^https:\/\/[a-z0-9-]+\.web\.app$|^http:\/\/localhost(:\d+)?$/,
});

const port = Number(env.PORT) || 8080;
const server = createServer((req, res) => void handle(req, res));
attachCourt(server,{rank:store.courtRank});
server.listen(port, () => console.log(`thirdlife platform on :${port}`));
