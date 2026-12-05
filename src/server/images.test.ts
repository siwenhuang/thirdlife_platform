import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { newDb } from "pg-mem";
import sharp from "sharp";
import { createStore } from "./store.ts";
import { createAuth } from "./auth.ts";
import { createHandler } from "./http.ts";
import { createImgStore } from "./images/store.ts";
import { createImages, geminiCost, parseGeminiPrice } from "./images/service.ts";
import { createClaude, type ClaudeClient } from "./images/claude.ts";
import { GenError, geminiGenerator, inlineQueue, memoryBlobs, type GenRequest, type Generator } from "./images/gcp.ts";
import { parseSpec, SpecError } from "./images/spec.ts";

const png = (color: string, w = 64, h = 64) => sharp({ create: { width: w, height: h, channels: 3, background: color } }).png().toBuffer();

/** 假的 Gemini：每次回一張純色圖；fail 可以讓前幾次失敗。 */
function fakeGen(o: { fail?: (r: GenRequest, n: number) => GenError | null } = {}) {
  const calls: GenRequest[] = [];
  const g: Generator = {
    model: "fake-image",
    async generate(r) {
      calls.push(r);
      const e = o.fail?.(r, calls.length);
      if (e) throw e;
      return { data: await png("#36c"), mime: "image/png", text: "" };
    },
  };
  return { g, calls };
}

/** 假的 Claude：review 依 judge 回分數；draft 回固定的 jobs。記下每次送出的參數。 */
function fakeClaude(judge: (files: string[], prompt: string) => { items: { file: string; score: number; pass: boolean; issues: string }[]; best: string; summary: string; revised_prompt: string }) {
  const calls: any[] = [];
  const client: ClaudeClient = {
    beta: {
      messages: {
        async create(p: any) {
          calls.push(p);
          const texts = p.messages[0].content.filter((c: any) => c.type === "text").map((c: any) => c.text as string);
          let out: unknown;
          if (p.system.includes("美術總監")) {
            const files = texts.filter((t: string) => t.startsWith("候選圖：")).map((t: string) => t.slice(4));
            out = judge(files, texts[texts.length - 1]);
          } else out = { purpose: "測試起草", jobs: [{ id: "lin_night", name: "林曉夜市", prompt: "Lin Xiao at a night market. Korean webtoon style.", aspect_ratio: "9:16" }] };
          return { model: p.model, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(out) }], usage: { input_tokens: 1000, output_tokens: 200 } };
        },
      },
    },
  };
  return { claude: createClaude({ client, reviewModel: "claude-sonnet-5-5", draftModel: "claude-opus-5-5" }), calls };
}

const passSecond = (files: string[]) => ({ items: files.map((f, i) => ({ file: f, score: i === 1 ? 9 : 4, pass: i === 1, issues: i === 1 ? "無明顯問題" : "左手六根手指" })), best: files[1] ?? "", summary: "第二張最好", revised_prompt: "" });

const spec = (o: any = {}) => ({ batch: "t001", purpose: "測試", labels: { project: "wulin-guanzhu" }, defaults: { aspect_ratio: "3:4", image_size: "1K", n: 3, refs: [] }, jobs: [{ id: "xiangyu", name: "項羽", round: 1, prompt: "Xiang Yu portrait" }], ...o });

let schemas = 0;
/** 平常用 pg-mem；設 TEST_PG（例如 postgres://postgres@localhost:55432/postgres）就連真的 Postgres，每次開一個新的 schema。 */
async function db(): Promise<any> {
  if (!process.env.TEST_PG) {
    const { Pool } = newDb().adapters.createPg();
    return new Pool();
  }
  const pg = (await import("pg")).default;
  const name = `t${process.pid}_${++schemas}`;
  const admin = new pg.Pool({ connectionString: process.env.TEST_PG, max: 1 });
  await admin.query(`create schema ${name}`);
  await admin.end();
  return new pg.Pool({ connectionString: process.env.TEST_PG, options: `-c search_path=${name}`, max: 4 });
}

async function boot(o: { gen?: Generator | null; claude?: any } = {}) {
  const pool = await db();
  const store = createStore(pool);
  await store.init();
  const imgStore = createImgStore(pool);
  await imgStore.init();
  const blobs = memoryBlobs();
  const queue = inlineQueue();
  const images = createImages({ store: imgStore, blobs, gen: o.gen === undefined ? fakeGen().g : o.gen, claude: o.claude ?? null, queue });
  queue.bind((t, a) => images.runTask(t, a));
  const handle = createHandler({
    store,
    auth: createAuth({ projectId: "", devAuth: true }),
    site: { origin: "https://thirdlifegame.app", gaId: "", client: { firebase: null, dev: true } },
    adminEmails: ["boss"],
    novelKey: "",
    publicDir: "/nonexistent",
    homeHtml: "",
    lore: [],
    corsOrigins: /^$/,
    agentKey: "agentsecret",
    agentAs: "boss",
    images,
    taskAuth: async (h) => h === "Bearer good",
  });
  const server: Server = createServer((q, r) => void handle(q, r));
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port;
  const call = async (path: string, opt: { as?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: opt.body === undefined ? "GET" : "POST",
      headers: { ...(opt.as ? { authorization: `Bearer dev:${opt.as}` } : {}), ...(opt.body !== undefined ? { "content-type": "application/json" } : {}), ...opt.headers },
      body: opt.body === undefined ? undefined : JSON.stringify(opt.body),
    });
    const buf = Buffer.from(await r.arrayBuffer());
    let data: any = buf;
    if ((r.headers.get("content-type") ?? "").includes("json")) data = JSON.parse(buf.toString("utf8"));
    return { status: r.status, data, headers: r.headers };
  };
  const agent = (path: string, body?: unknown) => call(`/api/agent/${path}`, { body, headers: { "x-agent-key": "agentsecret", "x-agent-name": "claude" } });
  return { call, agent, images, imgStore, blobs, store, idle: () => queue.idle(), close: () => server.close() };
}

test("批次檔：沿用 ai-image-studio 的 jobs.json 格式，擋掉不對的", () => {
  const s = parseSpec(spec({ defaults: { aspect_ratio: "3:4", image_size: "1K", n: 4, refs: ["art/raw/style_base.png"] } }));
  assert.equal(s.project, "wulin-guanzhu");
  assert.deepEqual(s.jobs[0], { id: "xiangyu", name: "項羽", round: 1, prompt: "Xiang Yu portrait", n: 4, aspect: "3:4", size: "1K", refs: ["art/raw/style_base.png"] });
  assert.throws(() => parseSpec(spec({ labels: {} })), SpecError);
  assert.throws(() => parseSpec(spec({ jobs: [{ id: "a", prompt: "x" }, { id: "a", prompt: "y" }] })), /重複/);
  assert.throws(() => parseSpec(spec({ defaults: { aspect_ratio: "7:3" } })), /比例/);
  assert.throws(() => parseSpec(spec({ defaults: { refs: ["../secret.png"] } })), /參考圖/);
  assert.throws(() => parseSpec(spec({ jobs: Array.from({ length: 30 }, (_, i) => ({ id: `j${i}`, prompt: "x", n: 8 })) })), /最多 200 張/);
});

test("產圖 → Claude 審圖 → 等人選；AI 代理一次採用首選，匯出 decisions.json", async () => {
  const { claude, calls } = fakeClaude(passSecond);
  const gen = fakeGen();
  const { agent, call, idle, close } = await boot({ gen: gen.g, claude });
  const r = await agent("img-batch", { spec: spec() });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.images, 3);
  await idle();
  assert.equal(gen.calls.length, 3);
  assert.equal(gen.calls[0].aspect, "3:4");
  const d = await agent(`img-batch?id=${r.data.batch.id}`);
  const job = d.data.jobs[0];
  assert.equal(job.status, "ready");
  assert.equal(job.summary, "第二張最好");
  assert.deepEqual(job.items.map((i: any) => i.file), ["xiangyu/xiangyu_r1_1.png", "xiangyu/xiangyu_r1_2.png", "xiangyu/xiangyu_r1_3.png"]);
  assert.equal(job.items[1].ai.best, true);
  assert.equal(job.items[0].ai.note, "左手六根手指");
  assert.equal(job.items[1].url.full, `/api/agent/img-file?id=${job.items[1].id}`);
  assert.ok(d.data.batch.claudeUsd > 0);
  // Claude 收到的：三張候選圖（JPEG）、伺服器端備援、結構化輸出
  const rv = calls[0];
  assert.equal(rv.model, "claude-sonnet-5-5");
  assert.equal(rv.fallbacks, "default");
  assert.deepEqual(rv.betas, ["server-side-fallback-2026-07-01"]);
  assert.equal(rv.output_config.format.type, "json_schema");
  assert.equal(rv.messages[0].content.filter((c: any) => c.type === "image" && c.source.media_type === "image/jpeg").length, 3);
  // 圖檔：原圖 PNG、縮圖 webp
  const full = await agent(`img-file?id=${job.items[1].id}`);
  assert.equal(full.headers.get("content-type"), "image/png");
  assert.equal((await sharp(full.data).metadata()).format, "png");
  const th = await agent(`img-file?id=${job.items[1].id}&size=thumb`);
  assert.equal(th.headers.get("content-type"), "image/webp");
  // AI 直接選：採用首選
  const p = await agent("img-pick", { batch: r.data.batch.id, acceptAi: true });
  assert.deepEqual(p.data.picked, [{ file: "xiangyu/xiangyu_r1_2.png", decision: "approve" }]);
  const dec = await agent(`img-decisions?id=${r.data.batch.id}`);
  assert.equal(dec.data.decisions["xiangyu/xiangyu_r1_2.png"].decision, "approve");
  assert.equal(dec.data.decisions["xiangyu/xiangyu_r1_2.png"].by, "agent:claude");
  assert.equal((await agent(`img-batch?id=${r.data.batch.id}`)).data.jobs[0].status, "picked");
  // 後台也看得到，圖檔網址走後台
  const adm = await call(`/api/admin/img-batch?id=${r.data.batch.id}`, { as: "boss" });
  assert.match(adm.data.jobs[0].items[0].url.thumb, /^\/api\/admin\/img-file\?id=\d+&size=thumb$/);
  assert.equal((await call(`/api/admin/img-batch?id=${r.data.batch.id}`, { as: "someone" })).status, 403);
  // 批號不能重複
  assert.equal((await agent("img-batch", { spec: spec() })).status, 409);
  const list = (await agent("img-batches")).data.batches;
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].jobs, { picked: 1 });
  assert.equal((await agent("img-batches?project=other")).data.batches.length, 0);
  close();
});

test("autoPick：審完直接選用 AI 首選；AI 也可以自己看圖指定選哪張", async () => {
  const { claude } = fakeClaude(passSecond);
  const { agent, idle, close } = await boot({ claude });
  const r = await agent("img-batch", { spec: spec({ jobs: [{ id: "a", prompt: "A" }, { id: "b", prompt: "B" }] }), autoPick: true });
  await idle();
  const d = (await agent(`img-batch?id=${r.data.batch.id}`)).data;
  for (const j of d.jobs) {
    assert.equal(j.status, "picked");
    const ok = j.items.filter((i: any) => i.decision === "approve");
    assert.equal(ok.length, 1);
    assert.equal(ok[0].k, 2);
    assert.equal(ok[0].by, "ai:claude-sonnet-5-5");
  }
  // 自己指定：改選第三張、退掉第二張
  const p = await agent("img-pick", { batch: r.data.batch.id, picks: [{ file: "a/a_r1_3.png", decision: "approve", note: "表情比較好" }, { file: "a/a_r1_2.png", decision: "reject" }] });
  assert.equal(p.status, 200);
  const dec = (await agent(`img-decisions?id=${r.data.batch.id}`)).data.decisions;
  assert.equal(dec["a/a_r1_3.png"].note, "表情比較好");
  assert.equal(dec["a/a_r1_2.png"].decision, "reject");
  assert.equal((await agent("img-pick", { batch: r.data.batch.id, picks: [{ file: "a/nope.png" }] })).status, 404);
  close();
});

test("全部不合格：AI 改寫 prompt 重產，用完輪數交給人", async () => {
  let rounds = 0;
  const { claude } = fakeClaude((files, prompt) => {
    rounds++;
    const good = prompt.includes("FIXED");
    return { items: files.map((f) => ({ file: f, score: good ? 8 : 3, pass: good, issues: good ? "無明顯問題" : "背景有文字" })), best: good ? files[0] : "", summary: good ? "可以用" : "都有文字", revised_prompt: good ? "" : "Xiang Yu portrait, FIXED: absolutely no text" };
  });
  const gen = fakeGen();
  const { agent, idle, close } = await boot({ gen: gen.g, claude });
  const r = await agent("img-batch", { spec: spec(), autoPick: true });
  await idle();
  const j = (await agent(`img-batch?id=${r.data.batch.id}`)).data.jobs[0];
  assert.equal(rounds, 2);
  assert.equal(j.round, 2);
  assert.equal(j.status, "picked");
  assert.match(j.prompt, /FIXED/);
  assert.equal(j.items.length, 6);
  assert.equal(j.items.find((i: any) => i.decision === "approve").file, "xiangyu/xiangyu_r2_1.png");
  assert.match(gen.calls[3].prompt, /FIXED/);

  // maxRounds 0：不重產，直接交給人
  const { claude: never } = fakeClaude((files) => ({ items: files.map((f) => ({ file: f, score: 2, pass: false, issues: "崩壞" })), best: "", summary: "都不行", revised_prompt: "whatever" }));
  const b2 = await boot({ claude: never });
  const r2 = await b2.agent("img-batch", { spec: spec(), maxRounds: 0 });
  await b2.idle();
  const j2 = (await b2.agent(`img-batch?id=${r2.data.batch.id}`)).data.jobs[0];
  assert.equal(j2.status, "needs_human");
  assert.equal(j2.round, 1);
  // 人手動重產，換 prompt
  const rt = await b2.agent("img-retry", { batch: r2.data.batch.id, job: "xiangyu", prompt: "new prompt", n: 2 });
  assert.deepEqual(rt.data, { job: "xiangyu", round: 2, images: 2 });
  await b2.idle();
  const j3 = (await b2.agent(`img-batch?id=${r2.data.batch.id}`)).data.jobs[0];
  assert.equal(j3.items.filter((i: any) => i.round === 2).length, 2);
  close();
  b2.close();
});

test("參考圖：先上傳才能用，產圖時一起送給 Gemini；out: 可以指產過的圖", async () => {
  const gen = fakeGen();
  const { agent, idle, close } = await boot({ gen: gen.g });
  const withRef = spec({ defaults: { aspect_ratio: "3:4", image_size: "1K", n: 1, refs: ["art/raw/style_base.png"] } });
  const miss = await agent("img-batch", { spec: withRef });
  assert.equal(miss.status, 400);
  assert.match(miss.data.error, /art\/raw\/style_base\.png/);
  const data = (await png("#c33", 32, 32)).toString("base64");
  assert.equal((await agent("img-ref", { project: "wulin-guanzhu", path: "art/raw/style_base.png", data })).status, 200);
  assert.equal((await agent("img-ref", { project: "wulin-guanzhu", path: "../x.png", data })).status, 400);
  assert.equal((await agent("img-ref", { project: "wulin-guanzhu", path: "a.png", data: Buffer.from("not an image").toString("base64") })).status, 400);
  assert.deepEqual((await agent("img-refs?project=wulin-guanzhu")).data.refs.map((x: any) => x.path), ["art/raw/style_base.png"]);
  const ok = await agent("img-batch", { spec: withRef });
  assert.equal(ok.status, 200);
  await idle();
  assert.equal(gen.calls[0].refs.length, 1);
  assert.equal(gen.calls[0].refs[0].mime, "image/png");
  // 沒有 Claude：產完就等人選
  assert.equal((await agent(`img-batch?id=${ok.data.batch.id}`)).data.jobs[0].status, "ready");
  const again = await agent("img-batch", { spec: spec({ batch: "t002", defaults: { n: 1, refs: ["out:t001/xiangyu/xiangyu_r1_1.png"] } }) });
  assert.equal(again.status, 200, JSON.stringify(again.data));
  close();
});

test("Gemini 暫時的錯誤會重試，永久的錯誤記下原因；沒設產圖就不收批次", async () => {
  const gen = fakeGen({ fail: (_r, n) => (n === 1 ? new GenError("Vertex AI 回應錯誤（429）", true) : n === 3 ? new GenError("Gemini 沒有產出圖片（IMAGE_SAFETY）", false) : null) });
  const { agent, idle, close } = await boot({ gen: gen.g });
  const r = await agent("img-batch", { spec: spec({ defaults: { n: 2 } }) });
  await idle();
  const j = (await agent(`img-batch?id=${r.data.batch.id}`)).data.jobs[0];
  const st = j.items.map((i: any) => i.status).sort();
  assert.deepEqual(st, ["done", "failed"]);
  assert.match(j.items.find((i: any) => i.status === "failed").error, /IMAGE_SAFETY/);
  assert.equal(j.status, "ready");
  close();
  const off = await boot({ gen: null });
  const no = await off.agent("img-batch", { spec: spec() });
  assert.equal(no.status, 503);
  assert.equal((await off.agent("img-status")).data.generate, false);
  off.close();
});

test("佇列回呼一定要帶權杖，也不寫進系統紀錄", async () => {
  const { call, store, close } = await boot();
  assert.equal((await call("/api/tasks/img", { body: { kind: "gen", item: 1 } })).status, 401);
  assert.equal((await call("/api/tasks/img", { body: { kind: "gen", item: 999 }, headers: { authorization: "Bearer good" } })).status, 200);
  assert.ok(!(await store.logs()).some((l) => l.action.includes("/api/tasks/")));
  close();
});

test("Claude 起草：照專案風格說明，回可以直接送出的批次檔", async () => {
  const { claude, calls } = fakeClaude(passSecond);
  const { agent, idle, close } = await boot({ claude });
  await agent("img-style", { project: "wulin-rpg", guide: "Korean webtoon style, always append: no text.", defaults: { aspect_ratio: "3:4", n: 2 } });
  const dr = await agent("img-draft", { project: "wulin-rpg", brief: "林曉在萬華夜市吃宵夜", batch: "n002" });
  assert.equal(dr.status, 200, JSON.stringify(dr.data));
  assert.equal(calls[0].model, "claude-opus-5-5");
  assert.match(calls[0].messages[0].content[0].text, /Korean webtoon style/);
  const sp = dr.data.spec;
  assert.equal(sp.batch, "n002");
  assert.equal(sp.defaults.n, 2);
  assert.equal(sp.jobs[0].aspect_ratio, "9:16");
  const sent = await agent("img-batch", { spec: sp });
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  await idle();
  close();
});

test("Gemini 的 REST 請求：參考圖在前、比例與尺寸、權杖放標頭；被擋的時候說原因", async () => {
  const seen: any[] = [];
  const f = (async (url: string, init: any) => {
    seen.push({ url, init, body: JSON.parse(init.body) });
    if (seen.length === 2) return new Response(JSON.stringify({ candidates: [{ finishReason: "IMAGE_SAFETY", content: { parts: [{ text: "blocked" }] } }] }));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }, { inlineData: { mimeType: "image/png", data: Buffer.from("PNGDATA").toString("base64") } }] } }] }));
  }) as typeof fetch;
  const g = geminiGenerator({ project: "vietgo-184001", location: "global", model: "gemini-3.1-flash-image", token: async () => "TOK", fetch: f });
  const out = await g.generate({ prompt: "hello", refs: [{ mime: "image/png", data: Buffer.from("REF") }], aspect: "3:4", size: "2K" });
  assert.equal(out.data.toString(), "PNGDATA");
  assert.equal(seen[0].url, "https://aiplatform.googleapis.com/v1/projects/vietgo-184001/locations/global/publishers/google/models/gemini-3.1-flash-image:generateContent");
  assert.equal(seen[0].init.headers.authorization, "Bearer TOK");
  assert.deepEqual(seen[0].body.generationConfig, { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "3:4", imageSize: "2K" } });
  assert.equal(seen[0].body.contents[0].parts[0].inlineData.data, Buffer.from("REF").toString("base64"));
  assert.equal(seen[0].body.contents[0].parts[1].text, "hello");
  await assert.rejects(g.generate({ prompt: "x", refs: [], aspect: "1:1", size: "1K" }), (e: any) => e instanceof GenError && !e.transient && /IMAGE_SAFETY/.test(e.message));
});

test("記帳：每張圖（Gemini 估計）、每次審圖與起草（Claude）都記一筆；依月份、專案加總，可以下載 CSV", async () => {
  const { claude } = fakeClaude(passSecond);
  let n = 0;
  const gen: Generator = {
    model: "gemini-test",
    async generate() {
      n++;
      if (n === 3) throw new GenError("Gemini 沒有產出圖片（IMAGE_SAFETY）", false, { input: 2000, output: 0 });
      return { data: await png("#c63"), mime: "image/png", text: "", usage: { input: 2000, output: 1290 } };
    },
  };
  const { agent, call, idle, close } = await boot({ gen, claude });
  const r = await agent("img-batch", { spec: spec() });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await idle();
  await agent("img-draft", { project: "wulin-rpg", brief: "林曉在夜市" });
  const L = (await agent("img-ledger")).data;
  // 兩張成功：每張 1K 0.067 加輸入 2000 token × 0.5/百萬；一張被擋：只有輸入
  const img = L.byKind.find((x: any) => x.key === "image");
  assert.equal(img.images, 2);
  assert.equal(img.entries, 3);
  assert.equal(img.usd, Math.round((2 * 0.067 + (3 * 2000 * 0.5) / 1e6) * 10000) / 10000);
  assert.equal(img.estimatedUsd, img.usd);
  const rv = L.byKind.find((x: any) => x.key === "review");
  const dr = L.byKind.find((x: any) => x.key === "draft");
  assert.ok(rv.usd > 0 && dr.usd > 0);
  assert.equal(rv.estimatedUsd, 0);
  assert.equal(L.total.entries, 5);
  assert.equal(L.total.usd, Math.round((img.usd + rv.usd + dr.usd) * 10000) / 10000);
  assert.deepEqual(L.byProject.map((x: any) => x.key).sort(), ["wulin-guanzhu", "wulin-rpg"]);
  assert.deepEqual(L.byModel.map((x: any) => x.key).sort(), ["claude-opus-5-5", "claude-sonnet-5-5", "gemini-test"]);
  assert.ok(L.entries.find((e: any) => e.kind === "draft").by === "agent:claude");
  assert.match(L.entries.find((e: any) => e.kind === "image" && e.images === 0).note, /沒有產出/);
  // 批次頁的 Claude 花費和記帳一致
  assert.equal((await agent(`img-batch?id=${r.data.batch.id}`)).data.batch.claudeUsd, rv.usd);
  // 只看一個專案、別的月份
  assert.equal((await agent("img-ledger?project=wulin-rpg")).data.total.entries, 1);
  assert.equal((await agent("img-ledger?month=2001-01")).data.total.entries, 0);
  assert.equal((await agent("img-ledger?month=2001-13")).status, 400);
  // 後台下載 CSV（Excel 用的 BOM）
  const csv = await call("/api/admin/img-ledger?format=csv", { as: "boss" });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type") ?? "", /text\/csv/);
  const text = csv.data.toString("utf8");
  assert.ok(text.startsWith("﻿時間,專案,批號,種類"));
  assert.equal(text.trim().split("\r\n").length, 6);
  assert.equal((await call("/api/admin/img-ledger", { as: "someone" })).status, 403);
  close();
});

test("Gemini 的 token 數照 usageMetadata 回報；估價可以用環境變數改", async () => {
  const f = (async () => new Response(JSON.stringify({ usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 1130 }, candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "QQ==" } }] } }] }))) as unknown as typeof fetch;
  const g = geminiGenerator({ project: "p", location: "global", model: "m", token: async () => "T", fetch: f });
  assert.deepEqual((await g.generate({ prompt: "x", refs: [], aspect: "1:1", size: "1K" })).usage, { input: 1500, output: 1130 });
  const p = parseGeminiPrice('{"input":1,"image":{"2K":0.2}}');
  assert.equal(p.input, 1);
  assert.equal(p.image["2K"], 0.2);
  assert.equal(p.image["1K"], 0.067);
  assert.equal(geminiCost(p, "2K", 1, { input: 1e6, output: 0 }), 1.2);
  assert.equal(parseGeminiPrice("壞掉"), parseGeminiPrice(undefined));
});
