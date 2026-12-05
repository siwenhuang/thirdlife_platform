// 第三人生平台的伺服器入口。
// 環境變數：DATABASE_URL（和館主同一個資料庫，放 Secret Manager）、FIREBASE_PROJECT_ID、FIREBASE_API_KEY、
// ADMIN_EMAILS（後台帳號，逗號分隔）、NOVEL_API_KEY（小說送稿金鑰）、GA_ID、SITE_ORIGIN、DEV_AUTH（只限本機）、
// GUANZHU_ORIGIN、GUANZHU_GRANT_KEY（和館主共用的開通金鑰）、
// AGENT_API_KEY（AI 代理金鑰）、AGENT_AS（AI 代理發文用的平台帳號 Email）、
// 社群直接發文：FB_PAGE_ID、FB_PAGE_TOKEN、IG_USER_ID（IG_TOKEN，沒設用 FB_PAGE_TOKEN）、THREADS_USER_ID、THREADS_TOKEN（核心 platform/SOCIAL.md）。
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { createAuth } from "./auth.ts";
import { createStore } from "./store.ts";
import { createHandler } from "./http.ts";
import { loadLore } from "./lore.ts";
import { loadWorlds } from "./worlds.ts";
import { publishersFromEnv } from "./meta.ts";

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

const store = createStore(await pool());
await store.init();

const handle = createHandler({
  store,
  auth: createAuth({ projectId, devAuth }),
  site: {
    origin: env.SITE_ORIGIN ?? "https://thirdlifegame.app",
    gaId: env.GA_ID ?? "",
    client: { firebase: projectId ? { apiKey: env.FIREBASE_API_KEY ?? "", authDomain: env.FIREBASE_AUTH_DOMAIN ?? `${projectId}.firebaseapp.com`, projectId } : null, dev: devAuth },
  },
  adminEmails: (env.ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
  novelKey: env.NOVEL_API_KEY ?? "",
  publicDir: join(ROOT, "dist", "public"),
  homeHtml: readFileSync(join(ROOT, "content", "home.html"), "utf8"),
  lore: loadLore(join(ROOT, "content", "lore")),
  worlds: loadWorlds(env),
  publishers: publishersFromEnv(env),
  agentKey: env.AGENT_API_KEY ?? "",
  agentAs: env.AGENT_AS ?? "",
  corsOrigins: /^https:\/\/([a-z0-9-]+\.)?thirdlifegame\.app$|^https:\/\/[a-z0-9-]+\.web\.app$|^http:\/\/localhost(:\d+)?$/,
});

const port = Number(env.PORT) || 8080;
createServer((req, res) => void handle(req, res)).listen(port, () => console.log(`thirdlife platform on :${port}`));
