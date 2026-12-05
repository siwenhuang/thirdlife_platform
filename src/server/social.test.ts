import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { newDb } from "pg-mem";
import { createStore } from "./store.ts";
import { createAuth } from "./auth.ts";
import { createHandler, summarize } from "./http.ts";
import { fbText, igCaption, threadsParts, cardContent, len, type Source } from "./social.ts";
import { createFbPage, createIg, createThreads, type Publishers } from "./meta.ts";

const ORIGIN = "https://thirdlifegame.app";
const src = (o: Partial<Source> = {}): Source => ({ id: 7, title: "先鋒二服開服", body: "第一段。\n\n- 重點一\n- 重點二", board: "公告", tag: "guanzhu", ...o });

test("社群文字：標籤決定主題標籤與標頭，附討論區連結", () => {
  const fb = fbText(src(), ORIGIN);
  assert.match(fb.message, /^【我是館主】先鋒二服開服/);
  assert.match(fb.message, /#第三人生 #我是館主$/);
  assert.equal(fb.link, `${ORIGIN}/forum/t/7`);
  assert.match(fbText(src({ tag: "" }), ORIGIN).message, /^【公告】[\s\S]*#第三人生$/);
  const th = threadsParts(src(), ORIGIN);
  assert.equal(th.parts.length, 1);
  assert.match(th.parts[0], /#我是館主$/);
  assert.doesNotMatch(th.parts[0], /#第三人生/); // Threads 一則一個主題標籤
  assert.match(threadsParts(src({ tag: "" }), ORIGIN).parts[0], /#第三人生$/);
  const c = cardContent(src());
  assert.deepEqual(c.points, ["重點一", "重點二"]);
  assert.equal(c.series, "第三人生之我是館主");
});

test("Threads 長文拆成每則 500 字內，IG 說明 2200 字內", () => {
  const long = Array.from({ length: 30 }, (_, i) => `第${i}段。` + "字".repeat(120)).join("\n\n");
  const th = threadsParts(src({ body: long }), ORIGIN);
  assert.ok(th.parts.length > 1);
  for (const p of th.parts) assert.ok(len(p) <= 500, String(len(p)));
  assert.match(th.parts[0], /（1\/\d+）$/);
  const ig = igCaption(src({ body: long }), ORIGIN);
  assert.ok(len(ig) <= 2200);
  assert.match(ig, /請到討論區看/);
});

function fakeFetch(handler: (url: string, body: URLSearchParams | null) => any) {
  const calls: { url: string; body: URLSearchParams | null; auth: string | null }[] = [];
  const f = (async (url: string, init: any) => {
    const body = init.body ? new URLSearchParams(String(init.body)) : null;
    calls.push({ url, body, auth: init.headers?.authorization ?? null });
    const data = handler(url, body);
    return new Response(JSON.stringify(data), { status: data?.error ? 400 : 200 });
  }) as typeof fetch;
  return { f, calls };
}

test("FB：直接發布帶 published=true，權杖不進網址", async () => {
  const { f, calls } = fakeFetch((url) => (url.endsWith("/feed") ? { id: "P_1" } : url.includes("permalink_url") ? { permalink_url: "https://fb.com/p1" } : {}));
  const fb = createFbPage({ pageId: "123", token: "SECRET", fetch: f });
  assert.deepEqual(await fb.publish("hi", "https://x", false), { id: "P_1", url: "https://fb.com/p1" });
  const feed = calls.find((c) => c.url.endsWith("/feed"))!;
  assert.equal(feed.body!.get("published"), "true");
  assert.equal(feed.body!.get("access_token"), "SECRET");
  assert.ok(calls.every((c) => !c.url.includes("SECRET")));
  const d = await fb.publish("hi", null, true);
  assert.equal(d.url, null);
  assert.equal(calls.filter((c) => c.url.endsWith("/feed"))[1].body!.get("unpublished_content_type"), "DRAFT");
});

test("Threads：第二則回覆上一則，中途失敗回傳已發的", async () => {
  let n = 0;
  const { f, calls } = fakeFetch((url, body) => {
    if (url.endsWith("/threads")) return body?.get("text") === "c" ? { error: { code: 1, message: "壞了" } } : { id: `box${++n}` };
    if (url.endsWith("/threads_publish")) return { id: `m_${body!.get("creation_id")}` };
    if (url.includes("permalink")) return { permalink: "https://threads.com/x" };
    return {};
  });
  const th = createThreads({ userId: "u1", token: "T", fetch: f });
  const r = await th.publish(["a", "b", "c"], "https://link");
  assert.deepEqual(r.ids, ["m_box1", "m_box2"]);
  assert.match(r.error!, /壞了/);
  const boxes = calls.filter((c) => c.url.endsWith("/threads"));
  assert.equal(boxes[0].body!.get("link_attachment"), "https://link");
  assert.equal(boxes[1].body!.get("reply_to_id"), "m_box1");
  assert.equal(boxes[1].body!.get("link_attachment"), null);
});

test("FB：帶圖發成相片貼文，連結補在文字最後", async () => {
  const { f, calls } = fakeFetch((url) => (url.endsWith("/photos") ? { id: "ph1", post_id: "123_9" } : url.endsWith("/feed") ? { id: "D_1" } : url.includes("permalink_url") ? { permalink_url: "https://fb.com/p9" } : {}));
  const fb = createFbPage({ pageId: "123", token: "SECRET", fetch: f });
  assert.deepEqual(await fb.publish("hi", "https://x", false, "https://img/a.jpg"), { id: "123_9", url: "https://fb.com/p9" });
  const ph = calls.find((c) => c.url.endsWith("/photos"))!;
  assert.equal(ph.body!.get("url"), "https://img/a.jpg");
  assert.equal(ph.body!.get("message"), "hi\n\nhttps://x");
  assert.ok(!calls.some((c) => c.url.endsWith("/feed")));
  // 文字裡已經有連結就不重複
  await fb.publish("看 https://x", "https://x", false, "https://img/a.jpg");
  assert.equal(calls.filter((c) => c.url.endsWith("/photos"))[1].body!.get("message"), "看 https://x");
  // 草稿不帶圖
  await fb.publish("hi", null, true, "https://img/a.jpg");
  assert.equal(calls.filter((c) => c.url.endsWith("/photos")).length, 2);
});

test("Threads：帶圖時第一則是圖片貼文，等好才發布，第二則照舊回覆", async () => {
  let n = 0;
  let polls = 0;
  const { f, calls } = fakeFetch((url, body) => {
    if (url.endsWith("/threads")) return { id: `box${++n}` };
    if (url.includes("fields=status")) return { status: ++polls < 2 ? "IN_PROGRESS" : "FINISHED" };
    if (url.endsWith("/threads_publish")) return { id: `m_${body!.get("creation_id")}` };
    if (url.includes("permalink")) return { permalink: "https://threads.com/x" };
    return {};
  });
  const th = createThreads({ userId: "u1", token: "T", fetch: f, wait: async () => {} });
  const r = await th.publish(["a", "b"], "https://link", "https://img/a.jpg");
  assert.deepEqual(r.ids, ["m_box1", "m_box2"]);
  assert.equal(r.error, null);
  assert.equal(polls, 2);
  const boxes = calls.filter((c) => c.url.endsWith("/threads"));
  assert.equal(boxes[0].body!.get("media_type"), "IMAGE");
  assert.equal(boxes[0].body!.get("image_url"), "https://img/a.jpg");
  assert.equal(boxes[0].body!.get("link_attachment"), null);
  assert.equal(boxes[1].body!.get("media_type"), "TEXT");
  assert.equal(boxes[1].body!.get("reply_to_id"), "m_box1");
});

test("Threads：回覆太快回 24 會重試；replyTo 讓第一則接在舊串文下面", async () => {
  let n = 0;
  let early = 2;
  const { f, calls } = fakeFetch((url, body) => {
    if (url.endsWith("/threads")) return body?.get("reply_to_id") && early-- > 0 ? { error: { code: 24, message: "The requested resource does not exist" } } : { id: `box${++n}` };
    if (url.endsWith("/threads_publish")) return { id: `m_${body!.get("creation_id")}` };
    return {};
  });
  const th = createThreads({ userId: "u1", token: "T", fetch: f, wait: async () => {} });
  const r = await th.publish(["b", "c"], "https://link", null, "old1");
  assert.deepEqual(r.ids, ["m_box1", "m_box2"]);
  assert.equal(r.error, null);
  const ok = calls.filter((c) => c.url.endsWith("/threads") && c.body!.get("text") === "b");
  assert.equal(ok.at(-1)!.body!.get("reply_to_id"), "old1");
  assert.equal(ok.at(-1)!.body!.get("link_attachment"), null);
});

test("Threads：圖抓不到就報錯", async () => {
  const { f } = fakeFetch((url) => (url.endsWith("/threads") ? { id: "b" } : url.includes("fields=status") ? { status: "ERROR", error_message: "bad" } : {}));
  const th = createThreads({ userId: "u1", token: "T", fetch: f, wait: async () => {} });
  await assert.rejects(th.publish(["a"], null, "https://img/a.jpg"), /抓不到圖.*bad/);
});

test("IG：建容器、等好、發布", async () => {
  let polls = 0;
  const { f } = fakeFetch((url) => {
    if (url.endsWith("/media")) return { id: "c1" };
    if (url.includes("status_code")) return { status_code: ++polls < 2 ? "IN_PROGRESS" : "FINISHED" };
    if (url.endsWith("/media_publish")) return { id: "ig1" };
    if (url.includes("permalink")) return { permalink: "https://ig/p" };
    return {};
  });
  const ig = createIg({ userId: "9", token: "T", fetch: f, wait: async () => {} });
  assert.deepEqual(await ig.publish("https://x/a.jpg", "cap"), { id: "ig1", url: "https://ig/p" });
});

test("系統紀錄的內容：長字串截短、圖只記大小", () => {
  const s = summarize({ body: "字".repeat(500), data: "A".repeat(4000) });
  assert.match(s, /共 500 字/);
  assert.match(s, /\[圖 3 KB\]/);
});

async function boot(publishers?: Publishers) {
  const { Pool } = newDb().adapters.createPg();
  const store = createStore(new Pool() as any);
  await store.init();
  const handle = createHandler({
    store,
    auth: createAuth({ projectId: "", devAuth: true }),
    site: { origin: ORIGIN, gaId: "", client: { firebase: null, dev: true } },
    adminEmails: ["boss"],
    novelKey: "",
    publicDir: "/nonexistent",
    homeHtml: "<main>home</main>",
    lore: [],
    corsOrigins: /^$/,
    publishers,
    agentKey: "agentsecret",
    agentAs: "boss",
    now: () => Date.UTC(2026, 11, 5, 4),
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
    const ct = r.headers.get("content-type") ?? "";
    return { status: r.status, data: ct.includes("json") ? await r.json() : await r.text(), type: ct };
  };
  const agent = (path: string, body?: unknown) => call(`/api/agent/${path}`, { body, headers: { "x-agent-key": "agentsecret", "x-agent-name": "claude" } });
  const settle = () => new Promise((r) => setTimeout(r, 30));
  return { call, agent, store, settle, close: () => server.close() };
}

test("討論區標籤：發文帶標籤、看板可篩、不認得的標籤擋下", async () => {
  const { call, store, close } = await boot();
  await call("/api/me", { as: "amy", body: { nickname: "阿美" } });
  const board = (await store.boards()).find((b) => b.name === "綜合討論")!;
  assert.equal((await call("/api/forum/thread", { as: "amy", body: { board: board.id, title: "館主好玩", body: "內容", tag: "guanzhu" } })).status, 200);
  await call("/api/forum/thread", { as: "amy", body: { board: board.id, title: "閒聊", body: "內容二" } });
  assert.equal((await call("/api/forum/thread", { as: "amy", body: { board: board.id, title: "x", body: "y", tag: "nope" } })).status, 400);
  const all = (await call(`/forum/b/${board.id}`)).data as string;
  assert.match(all, /館主好玩/);
  assert.match(all, /閒聊/);
  const only = (await call(`/forum/b/${board.id}?tag=guanzhu`)).data as string;
  assert.match(only, /館主好玩/);
  assert.doesNotMatch(only, /閒聊/);
  close();
});

test("AI 代理：金鑰、發文、社群（複製與直接發）、系統紀錄", async () => {
  const sent: string[] = [];
  const pubs: Publishers = {
    fb: { publish: async (m: string) => (sent.push(`fb:${m.slice(0, 10)}`), { id: "f1", url: "https://fb/f1" }) } as any,
    threads: null,
    ig: { publish: async (img: string) => (sent.push(`ig:${img}`), { id: "i1", url: "https://ig/i1" }) } as any,
  };
  const { call, agent, store, settle, close } = await boot(pubs);
  assert.equal((await call("/api/agent/help", { headers: { "x-agent-key": "wrong" } })).status, 401);
  // AGENT_AS 的帳號還沒註冊時不能發文
  const board = (await store.boards()).find((b) => b.name === "公告")!;
  assert.equal((await agent("forum-thread", { board: board.id, title: "t", body: "b" })).status, 400);
  await call("/api/me", { as: "boss", body: { nickname: "席溫" } });
  const help = await agent("help");
  assert.equal(help.status, 200);
  assert.ok(help.data.ops.some((o: any) => o.op === "social-send"));
  assert.deepEqual(help.data.social, { fb: "api", threads: "copy", ig: "api" });
  const t = await agent("forum-thread", { board: board.id, title: "先鋒二服開服", body: "第一段。\n\n- 重點", tag: "guanzhu" });
  assert.equal(t.status, 200);
  assert.equal(t.data.as, "席溫");
  const one = await agent(`social?thread=${t.data.id}`);
  assert.match(one.data.fb, /#我是館主/);
  // FB 直接發
  const fb = await agent("social-send", { thread: t.data.id, channel: "fb" });
  assert.equal(fb.data.item.status, "published");
  assert.equal(fb.data.item.url, "https://fb/f1");
  // Threads 沒設權杖：複製模式，回發文畫面網址
  const th = await agent("social-send", { thread: t.data.id, channel: "threads" });
  assert.equal(th.data.mode, "copy");
  assert.match(th.data.intent, /^https:\/\/www\.threads\.com\/intent\/post\?text=/);
  // IG 沒圖擋下；上傳圖後發
  assert.equal((await agent("social-send", { thread: t.data.id, channel: "ig" })).status, 400);
  assert.equal((await agent("social-image", { data: Buffer.from("notjpeg".repeat(30)).toString("base64") })).status, 400);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200, 1)]).toString("base64");
  const img = await agent("social-image", { data: jpg });
  assert.equal(img.status, 200);
  const served = await call(`/social/img/${img.data.id}.jpg`);
  assert.equal(served.type, "image/jpeg");
  const ig = await agent("social-send", { thread: t.data.id, channel: "ig", image: img.data.id });
  assert.equal(ig.data.item.status, "published");
  assert.deepEqual(sent, [`fb:【我是館主】先鋒二服`, `ig:${ORIGIN}/social/img/${img.data.id}.jpg`]);
  // 後台以外的人不能看紀錄
  assert.equal((await call("/api/admin/logs", { as: "amy" })).status, 403);
  await settle();
  const logs = (await call("/api/admin/logs?limit=100", { as: "boss" })).data.logs as any[];
  assert.ok(logs.some((l) => l.via === "agent" && l.actor === "agent:claude" && l.action === "GET /api/agent/help" && l.status === 200));
  assert.ok(logs.some((l) => l.via === "agent" && l.action === "POST /api/agent/forum-thread" && /先鋒二服開服/.test(l.detail)));
  assert.ok(logs.some((l) => l.via === "agent" && l.status === 401));
  assert.ok(logs.some((l) => l.via === "web" && l.actor === "boss" && l.action === "POST /api/me"));
  assert.ok(logs.some((l) => /圖 0 KB|圖 \d+ KB/.test(l.detail)));
  // 紀錄可以篩
  const onlyAgent = (await agent("logs?via=agent")).data.logs as any[];
  assert.ok(onlyAgent.length > 0 && onlyAgent.every((l) => l.via === "agent"));
  // 一般 GET 不記
  assert.ok(!logs.some((l) => l.action === "GET /api/me"));
  close();
});

test("AI 代理沒設金鑰時整個關掉", async () => {
  const { Pool } = newDb().adapters.createPg();
  const store = createStore(new Pool() as any);
  await store.init();
  const handle = createHandler({ store, auth: createAuth({ projectId: "", devAuth: true }), site: { origin: ORIGIN, gaId: "", client: { firebase: null, dev: true } }, adminEmails: [], novelKey: "", publicDir: "/x", homeHtml: "", lore: [], corsOrigins: /^$/ });
  const server = createServer((q, r) => void handle(q, r));
  await new Promise<void>((r) => server.listen(0, r));
  const r = await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/agent/help`, { headers: { "x-agent-key": "" } });
  assert.equal(r.status, 404);
  server.close();
});
