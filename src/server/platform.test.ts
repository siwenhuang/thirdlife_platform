import {generateKeyPairSync, sign} from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { newDb } from "pg-mem";
import { createStore } from "./store.ts";
import { createAuth } from "./auth.ts";
import { createHandler } from "./http.ts";
import { checkNickname, parseChapter, floodCheck, POSTS_PER_DAY } from "./rules.ts";
import { renderMd } from "./md.ts";
import type { Granter, TitleFetcher, World } from "./worlds.ts";

const GUANZHU: World = { id: "guanzhu", name: "我是館主", origin: "https://g.example", key: "k" };

async function boot(now = () => Date.UTC(2026, 11, 5, 4), publicDir = "/nonexistent", grant?: Granter, worlds: World[] = [GUANZHU], titles?: TitleFetcher, playMock = false) {
  const { Pool } = newDb().adapters.createPg();
  const store = createStore(new Pool() as any);
  await store.init();
  const handle = createHandler({
    store,
    auth: playMock ? async h => h === "Bearer dev:a" || h === "Bearer dev:b"
      ? {ok:true,uid:h.slice(-1),name:"Test",email:h.slice(-1)+"@example.com",google:true}
      : {ok:false,status:401,reason:"login"} : createAuth({ projectId: "", devAuth: true }),
    site: { origin: "https://thirdlifegame.app", gaId: "", client: { firebase: null, dev: true } },
    adminEmails: ["boss"],
    novelKey: "k123",
    publicDir,
    homeHtml: "<main>home</main>",
    updates: "# 更新說明\n\n## 2026-12-07\n\n- 第一條 [連結](https://sao.thirdlifegame.app/trial)",
    lore: [{ slug: "world", title: "世界", summary: "s", order: 1, body: "## 規矩\n\n一行。\n第二行。" }],
    corsOrigins: /^https:\/\/([a-z0-9-]+\.)?thirdlifegame\.app$/,
    worlds,
    grant,
    titles,
    now,
  });
  const server: Server = createServer((q, r) => void handle(q, r));
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port;
  const call = async (path: string, opt: { as?: string; body?: unknown; headers?: Record<string, string>; method?: string } = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: opt.method ?? (opt.body === undefined ? "GET" : "POST"),
      headers: { ...(opt.as ? { authorization: `Bearer dev:${opt.as}` } : {}), ...(opt.body !== undefined ? { "content-type": "application/json" } : {}), ...opt.headers },
      body: opt.body === undefined ? undefined : JSON.stringify(opt.body),
    });
    const text = await r.text();
    let data: any = text;
    try {
      data = JSON.parse(text);
    } catch {}
    return { status: r.status, data, headers: r.headers };
  };
  return { call, store, close: () => server.close() };
}

test("暱稱規則", () => {
  assert.equal(checkNickname("林曉").ok, true);
  assert.equal(checkNickname("a").ok, false);
  assert.equal(checkNickname("有 空白").ok, false);
  assert.equal(checkNickname("席溫本人").ok, false);
  assert.equal(checkNickname("席溫", true).ok, true);
  assert.equal(checkNickname("一二三四五六七八九十一二三").ok, false);
});

test("章節原稿解析：從「## 第N章」開始，正文不改", () => {
  const src = "# 卷一　國三暑假到高一\n\n> 題詞\n\n## 第十二章　三條街\n\n七月的萬華。\n\n　\n\n下一場。";
  const p = parseChapter(src);
  assert.equal(p.no, 12);
  assert.equal(p.title, "三條街");
  assert.equal(p.body, "七月的萬華。\n\n　\n\n下一場。");
  const h = renderMd(p.body, { sceneBreaks: true, minHeading: 99 });
  assert.match(h, /<p class="scene">＊<\/p>/);
  assert.match(renderMd("<script>x</script>"), /&lt;script&gt;/);
});

test("防洗版", () => {
  assert.equal(floodCheck(POSTS_PER_DAY, [], "x") !== null, true);
  assert.equal(floodCheck(0, ["你 好"], "你好") !== null, true);
  assert.equal(floodCheck(0, [], "你好"), null);
});

test("帳號：Google 登入即註冊、暱稱唯一、帳號層 API", async () => {
  const t = await boot();
  try {
    assert.equal((await t.call("/api/me")).status, 401);
    let r = await t.call("/api/me", { as: "amy" });
    assert.equal(r.data.account, null);
    r = await t.call("/api/me", { as: "amy", body: { nickname: "阿美" } });
    assert.equal(r.data.account.nickname, "阿美");
    r = await t.call("/api/me", { as: "bob", body: { nickname: "阿美" } });
    assert.equal(r.status, 409);
    r = await t.call("/api/v1/account", { as: "amy", headers: { origin: "https://guanzhu.thirdlifegame.app" } });
    assert.equal(r.status, 200);
    assert.equal(r.data.nickname, "阿美");
    assert.equal(r.headers.get("access-control-allow-origin"), "https://guanzhu.thirdlifegame.app");
    r = await t.call("/api/v1/account", { as: "bob", headers: { origin: "https://evil.example" } });
    assert.equal(r.status, 404);
    assert.equal(r.headers.get("access-control-allow-origin"), null);
  } finally {
    t.close();
  }
});

test("討論區：發文、回覆、按讚、禁言、公告板限管理員", async () => {
  const t = await boot();
  try {
    await t.call("/api/me", { as: "amy", body: { nickname: "阿美" } });
    await t.call("/api/me", { as: "bob", body: { nickname: "阿伯" } });
    assert.equal((await t.call("/api/me", { as: "amy2", body: { nickname: "席溫" } })).status, 400);
    assert.equal((await t.call("/api/me", { as: "boss", body: { nickname: "席溫" } })).status, 200);
    const boards = await t.store.boards();
    const general = boards.find((b) => b.name === "綜合討論")!;
    const notice = boards.find((b) => b.name === "公告")!;
    assert.equal((await t.call("/api/forum/thread", { as: "nobody", body: { board: general.id, title: "x", body: "y" } })).status, 403);
    assert.equal((await t.call("/api/forum/thread", { as: "amy", body: { board: notice.id, title: "x", body: "y" } })).status, 403);
    assert.equal((await t.call("/api/forum/thread", { as: "boss", body: { board: notice.id, title: "開站", body: "歡迎" } })).status, 200);
    assert.equal((await t.call("/api/forum/thread", { as: "amy", body: { board: general.id, title: "連結", body: "看 https://x.com" } })).status, 400);
    const th = await t.call("/api/forum/thread", { as: "amy", body: { board: general.id, title: "第一篇", body: "大家好" } });
    assert.equal(th.status, 200);
    const rep = await t.call("/api/forum/reply", { as: "bob", body: { thread: th.data.id, body: "你好" } });
    assert.equal(rep.status, 200);
    assert.equal((await t.call("/api/forum/reply", { as: "bob", body: { thread: th.data.id, body: "你好" } })).status, 429);
    assert.equal((await t.call("/api/forum/like", { as: "bob", body: { post: rep.data.id } })).status, 400);
    const like = await t.call("/api/forum/like", { as: "amy", body: { post: rep.data.id } });
    assert.deepEqual(like.data, { likes: 1, liked: true });
    const page = await t.call(`/forum/t/${th.data.id}`);
    assert.match(page.data, /第一篇/);
    assert.match(page.data, /阿伯/);
    // 禁言
    assert.equal((await t.call("/api/admin/mute", { as: "amy", body: { uid: "dev:bob", days: 1 } })).status, 403);
    assert.equal((await t.call("/api/admin/mute", { as: "boss", body: { uid: "dev:bob", days: 1, reason: "洗版" } })).status, 200);
    const muted = await t.call("/api/forum/reply", { as: "bob", body: { thread: th.data.id, body: "再一次" } });
    assert.equal(muted.status, 403);
    assert.match(muted.data.error, /洗版/);
  } finally {
    t.close();
  }
});

test("原著小說：送稿金鑰、草稿不公開、公開後可讀", async () => {
  const t = await boot();
  try {
    const key = { "x-novel-key": "k123" };
    assert.equal((await t.call("/api/novel/work", { body: { slug: "sword", title: "劍是拿來擋的" } })).status, 401);
    assert.equal((await t.call("/api/novel/work", { headers: key, body: { slug: "sword", title: "劍是拿來擋的", published: true } })).status, 200);
    const src = "# 卷一\n\n## 第一章　三條街\n\n七月的萬華，柏油路軟得會黏鞋底。";
    const r = await t.call("/api/novel/chapter", { headers: key, body: { work: "sword", src } });
    assert.equal(r.status, 200);
    assert.equal(r.data.chapter.published, false);
    assert.equal((await t.call("/novel/sword/1")).status, 404);
    await t.call("/api/novel/publish", { headers: key, body: { work: "sword", nos: [1], published: true } });
    const page = await t.call("/novel/sword/1");
    assert.equal(page.status, 200);
    assert.match(page.data, /柏油路軟得會黏鞋底/);
    assert.match((await t.call("/novel/sword")).data, /三條街/);
  } finally {
    t.close();
  }
});

test("頁面：首頁、設定集、404", async () => {
  const t = await boot();
  try {
    assert.match((await t.call("/")).data, /home/);
    const lore = await t.call("/lore/world");
    assert.match(lore.data, /規矩/);
    assert.match(lore.data, /一行。 第二行。|一行。<br>第二行。/);
    assert.equal((await t.call("/nope")).status, 404);
    assert.equal((await t.call("/healthz")).data, "ok");
  } finally {
    t.close();
  }
});

test("匯入館主玩家：搬有暱稱的、跳過已經有的和撞名的，可以重複跑", async () => {
  const { Pool } = newDb().adapters.createPg();
  const pool = new Pool() as any;
  const store = createStore(pool);
  await store.init();
  assert.equal((await store.importGuanzhu(1)).found, false);
  await pool.query(`create table mkt_accounts (id bigserial primary key, uid text not null unique, nickname text unique, email text not null default '', created_at timestamptz not null default now())`);
  await store.createAccount("u-plat", "p@x.tw", "阿明", 1);
  await pool.query(`insert into mkt_accounts (uid, nickname, email) values ('u1', '小館', 'a@x.tw'), ('u2', null, ''), ('u-plat', '別名', ''), ('u3', '阿明', '')`);
  const r = await store.importGuanzhu(Date.UTC(2026, 11, 5));
  assert.deepEqual([r.found, r.added, r.skipped.map((x) => x.nickname)], [true, 1, ["阿明"]]);
  assert.equal((await store.account("u1"))?.nickname, "小館");
  assert.equal((await store.account("u-plat"))?.nickname, "阿明");
  assert.equal((await store.importGuanzhu(2)).added, 0);
});

test("小遊戲：清單、一頁江湖中英文頁、PDF 下載", async () => {
  const { fileURLToPath } = await import("node:url");
  const site = fileURLToPath(new URL("../../site", import.meta.url));
  const { call, close } = await boot(undefined, site);
  try {
    const idx = await call("/games");
    assert.equal(idx.status, 200);
    assert.ok(idx.data.includes("一頁江湖") && idx.data.includes('href="/games/tabletop"') && idx.data.includes('href="/games/tabletop/en"'), "小遊戲清單");
    assert.ok(idx.data.includes('href="/games"'), "導覽列有小遊戲");
    assert.ok(idx.data.includes("三人上場") && idx.data.includes('href="/games/baseball"') && idx.data.includes('href="/games/baseball/preview"'));
    for (const [url, marker] of [["/games/baseball", "同機對戰"], ["/games/baseball/preview", "3 對 3 觸身球大亂鬥"]]) {
      const game = await call(url);
      assert.equal(game.status, 200);
      assert.match(game.headers.get("content-type") ?? "", /^text\/html/);
      assert.ok(game.data.includes(marker) && game.data.includes("/assets/baseball/park.webp"));
    }
    assert.equal((await call("/assets/baseball/park.webp")).headers.get("content-type"), "image/webp");
    assert.equal((await call("/games/baseball", { method: "POST" })).status, 405);
    const zh = await call("/games/tabletop");
    assert.ok(zh.data.includes("雷鐵山") && zh.data.includes("客棧夜雨") && zh.data.includes("鬼手") && zh.data.includes("/assets/tabletop/tabletop-cards-zh.pdf") && zh.data.includes("window.print"), "中文頁");
    assert.ok(zh.data.includes("zh-Hant-TW"));
    const en = await call("/games/tabletop/en");
    assert.ok(en.data.includes("One-Page Jianghu") && en.data.includes("Lei Tieshan") && en.data.includes("Rain at the Inn") && en.data.includes("/assets/tabletop/tabletop-scenario-en.pdf") && en.data.includes('lang="en"') && en.data.includes('href="/games/tabletop"'), "英文頁，且能切回中文");
    for (const f of ["cards-zh", "cards-en", "scenario-zh", "scenario-en"]) {
      const r = await call(`/assets/tabletop/tabletop-${f}.pdf`);
      assert.equal(r.status, 200, f);
      assert.equal(r.headers.get("content-type"), "application/pdf", f);
    }
    assert.equal((await call("/assets/tabletop/none.pdf")).status, 404, "沒有的檔案");
  } finally {
    close();
  }
});

test("註冊時申請遊戲權限，後台一次放行（呼叫遊戲 API，失敗可重試）", async () => {
  const calls: string[] = [];
  let fail = true;
  const t = await boot(undefined, undefined, async (w, who) => {
    calls.push(`${w.id}:${who.uid}:${who.nickname}`);
    return fail ? { ok: false, reason: "遊戲沒回應" } : { ok: true };
  });
  try {
    let r = await t.call("/api/me", { as: "amy", body: { nickname: "阿美", games: ["guanzhu", "nope"] } });
    assert.equal(r.status, 200);
    const amy = r.data.account.uid;
    r = await t.call("/api/me/games", { as: "amy" });
    assert.deepEqual(r.data.requests.map((x: any) => [x.game, x.status]), [["guanzhu", "pending"]]);
    await t.call("/api/me", { as: "bob", body: { nickname: "阿伯" } }); // 沒勾
    assert.equal((await t.call("/api/me/games", { as: "bob", body: { games: [] } })).status, 400);
    assert.equal((await t.call("/api/admin/grant", { as: "amy", body: { uid: amy } })).status, 403);
    r = await t.call("/api/admin/grant", { as: "boss", body: { uid: amy } });
    assert.deepEqual(r.data.results, [{ game: "guanzhu", ok: false, reason: "遊戲沒回應" }]);
    assert.equal((await t.call("/api/admin/overview", { as: "boss" })).data.gameRequests[0].status, "failed");
    fail = false;
    r = await t.call("/api/admin/grant", { as: "boss", body: { uid: amy } });
    assert.equal(r.data.results[0].ok, true);
    r = await t.call("/api/admin/grant", { as: "boss", body: { uid: amy } }); // 已開通不重複呼叫
    assert.deepEqual(r.data.results, []);
    assert.deepEqual(calls, [`guanzhu:${amy}:阿美`, `guanzhu:${amy}:阿美`]);
    await t.call("/api/me/games", { as: "bob", body: { games: ["guanzhu"] } }); // 之後補申請
    assert.equal((await t.store.gameRequests()).filter((x) => x.status === "pending").length, 1);
  } finally {
    t.close();
  }
});

test("多個遊戲：註冊勾兩個、一次放行逐一呼叫，一個失敗不影響另一個，可以只重試失敗的", async () => {
  const calls: string[] = [];
  let saoDown = true;
  const worlds: World[] = [GUANZHU, { id: "sao", name: "刀劍神遊", origin: "https://s.example", key: "s" }];
  const t = await boot(undefined, undefined, async (w, who) => {
    calls.push(`${w.id}:${who.nickname}`);
    return w.id === "sao" && saoDown ? { ok: false, reason: "連不上遊戲" } : { ok: true };
  }, worlds);
  try {
    let r = await t.call("/api/me/games", { as: "amy" });
    assert.deepEqual(r.data.worlds, [{ id: "guanzhu", name: "我是館主" }, { id: "sao", name: "刀劍神遊" }]);
    r = await t.call("/api/me", { as: "amy", body: { nickname: "阿美", games: ["sao", "guanzhu", "sao"] } });
    const amy = r.data.account.uid;
    r = await t.call("/api/me/games", { as: "amy" });
    assert.deepEqual(r.data.requests.map((x: any) => x.game).sort(), ["guanzhu", "sao"]);
    const ov = (await t.call("/api/admin/overview", { as: "boss" })).data;
    assert.deepEqual(ov.worlds.map((w: any) => w.id), ["guanzhu", "sao"]);
    r = await t.call("/api/admin/grant", { as: "boss", body: { uid: amy } });
    const byGame = Object.fromEntries(r.data.results.map((x: any) => [x.game, x]));
    assert.equal(byGame.guanzhu.ok, true);
    assert.deepEqual(byGame.sao, { game: "sao", ok: false, reason: "連不上遊戲" });
    saoDown = false;
    r = await t.call("/api/admin/grant", { as: "boss", body: { uid: amy } }); // 只重試失敗的那個
    assert.deepEqual(r.data.results, [{ game: "sao", ok: true }]);
    assert.deepEqual(calls.sort(), ["guanzhu:阿美", "sao:阿美", "sao:阿美"]);
    assert.deepEqual((await t.store.gameRequests(amy)).map((x) => x.status), ["granted", "granted"]);
    // 已註冊的人之後只補申請刀劍神遊，放行時也可以指定只放行某個遊戲
    await t.call("/api/me", { as: "bob", body: { nickname: "阿伯" } });
    await t.call("/api/me/games", { as: "bob", body: { games: ["guanzhu", "sao"] } });
    const bob = (await t.call("/api/me", { as: "bob" })).data.account.uid;
    r = await t.call("/api/admin/grant", { as: "boss", body: { uid: bob, games: ["sao"] } });
    assert.deepEqual(r.data.results, [{ game: "sao", ok: true }]);
    assert.deepEqual((await t.store.gameRequests(bob)).map((x) => [x.game, x.status]).sort(), [["guanzhu", "pending"], ["sao", "granted"]]);
  } finally {
    t.close();
  }
});

test("匯入稱號：問各遊戲要名單、只加不減、可重複；平台沒帳號的跳過；一個遊戲失敗不影響另一個", async () => {
  const worlds: World[] = [GUANZHU, { id: "sao", name: "刀劍神遊", origin: "https://s.example", key: "s" }];
  let amy = "";
  const t = await boot(undefined, undefined, undefined, worlds, async (w) => {
    if (w.id === "guanzhu") throw new Error("遊戲回應 500");
    return [{ uid: amy, title: "封測先行者" }, { uid: "ghost", title: "封測先行者" }];
  });
  try {
    amy = (await t.call("/api/me", { as: "amy", body: { nickname: "阿美" } })).data.account.uid;
    assert.equal((await t.call("/api/admin/import-titles", { as: "amy", body: {} })).status, 403);
    let r = await t.call("/api/admin/import-titles", { as: "boss", body: {} });
    assert.deepEqual(r.data.results, [
      { game: "guanzhu", added: 0, had: 0, missing: 0, error: "遊戲回應 500" },
      { game: "sao", added: 1, had: 0, missing: 1 },
    ]);
    r = await t.call("/api/admin/import-titles", { as: "boss", body: {} });
    assert.equal(r.data.results[1].had, 1);
    assert.deepEqual((await t.call("/api/me", { as: "amy" })).data.account.titles, ["封測先行者"]);
  } finally {
    t.close();
  }
});

test("更新說明頁：讀 content/updates.md、頁尾有連結", async () => {
  const t = await boot();
  try {
    const r = await t.call("/updates");
    assert.equal(r.status, 200);
    assert.match(r.data, /<h1>更新說明<\/h1>/);
    assert.match(r.data, /2026-12-07/);
    assert.match(r.data, /href="https:\/\/sao\.thirdlifegame\.app\/trial"/);
    assert.match(r.data, /href="\/updates"/);
  } finally {
    t.close();
  }
});

test("北原倖存者只接受會員的完整操作，伺服器自行計算擊殺", async () => {
  const t = await boot();
  try {
    const path = "/api/survivor";
    assert.equal((await t.call(path)).status, 401);
    const as = "amy";
    assert.equal((await t.call(path, { as })).status, 403);
    await t.call("/api/me", { as, body: { nickname: "阿美" } });
    const { day } = (await t.call(path, { as })).data;
    const submit = (moves: number[]) => t.call(path, { as, body: { day, weapon: "spear", moves, kills: 9999 } });
    assert.equal((await submit([20200])).status, 400);
    assert.equal((await submit([-1])).status, 400);
    const moves = Array(1015).fill(20200);
    for (const [at, option] of [[903, 0], [607, 3], [372, 2], [168, 0]]) moves.splice(at, 0, option);
    assert.deepEqual((await submit(moves)).data, { phase: "dead", t: 1015, kills: 45 });
    assert.equal((await submit([...moves, 20200])).status, 400);
  } finally { t.close(); }
});

test("平台直接提供大俠 Web 遊戲、壓縮資產與快取驗證", async () => {
  const { call, close } = await boot(undefined, "site");
  try {
    const page = await call("/rpg/");
    assert.equal(page.status, 200);
    assert.match(page.data, /index\.js/);
    for (const name of ["index.wasm", "index.pck"]) {
      const asset = await call("/rpg/" + name, { method: "HEAD", headers: { "accept-encoding": "gzip" } });
      assert.equal(asset.status, 200);
      assert.equal(asset.headers.get("content-encoding"), "gzip");
      assert.equal(asset.headers.get("content-type"), name.endsWith("wasm") ? "application/wasm" : "application/octet-stream");
      assert.equal((await call("/rpg/" + name, { headers: { "if-none-match": asset.headers.get("etag")! } })).status, 304);
    }
    assert.equal((await call("/rpg/unknown.js")).status, 404);
  } finally { close(); }
});

test("Play 買斷驗證、一次綁定、重播、撤銷與期限", async t => {
  const old = process.env.RPG_PLAY_PUBLIC_KEY;
  delete process.env.RPG_PLAY_PUBLIC_KEY;
  let time = Date.now();
  const {call,close} = await boot(()=>time,undefined,undefined,undefined,undefined,true);
  t.after(()=>{
    close();
    if (old===undefined) delete process.env.RPG_PLAY_PUBLIC_KEY;
    else process.env.RPG_PLAY_PUBLIC_KEY=old;
  });
  const url="/api/rpg/play/";
  const challenge = () => call(url+"challenge",{body:{}});
  assert.equal((await challenge()).status,503);
  const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
  process.env.RPG_PLAY_PUBLIC_KEY=publicKey.export({format:"der",type:"spki"}).toString("base64");
  const status = (as?:string)=>call(url+"status",{as});
  const bind = (claim:string,as?:string)=>call(url+"bind",{body:{claim,email:as+"@example.com"},as});
  const proof = async (code=0,pkg="com.siwen.wulinrpg",offset=0)=>{
    const {data:{id,nonce}}=await challenge();
    const data=[code,nonce,pkg,144,"test-user",++time+offset].join("|")+":VT=123";
    return {id,data,signature:sign("RSA-SHA1",Buffer.from(data),privateKey).toString("base64"),link:true};
  };
  const verify = (body:unknown)=>call(url+"verify",{body});
  assert.equal((await status()).status,401);
  assert.equal((await status("a")).data.owned,false);
  assert.equal((await verify(await proof(0,"other.app"))).status,403);
  assert.equal((await verify(await proof(0,undefined,-400000))).status,403);
  const input=await proof();
  assert.equal((await verify({...input,data:input.data+"!"})).status,403);
  assert.equal((await verify({...input,id:(await proof()).id})).status,403);
  const first=await verify(input);
  assert.equal(first.data.owned,true);
  assert.equal((await verify(input)).status,403);
  assert.equal((await bind(first.data.claim)).status,401);
  assert.equal((await call(url+"bind",{body:{claim:first.data.claim,email:"b@example.com"},as:"a"})).status,409);
  assert.equal((await bind(first.data.claim,"a")).data.owned,true);
  assert.equal((await bind(first.data.claim,"a")).status,409);
  const again=await verify(await proof());
  assert.equal((await bind(again.data.claim,"b")).status,409);
  assert.equal((await status("a")).data.owned,true);
  assert.equal((await status("b")).data.owned,false);
  assert.equal((await verify(await proof(1))).data.owned,false);
  assert.equal((await status("a")).data.owned,false);
  const renewed=await verify(await proof());
  assert.equal((await status("a")).data.owned,true);
  time+=610000;
  assert.equal((await bind(renewed.data.claim,"a")).status,409);
  time+=31*86400000;
  assert.equal((await status("a")).data.owned,false);
});

test("棒球大廳允許免登入，但憑證不能省略或取得別人的席位",async t=>{
  const {call,close}=await boot();t.after(close);
  const path="/api/baseball/room";
  const body={op:"create",card:{name:"球員甲",number:7,level:1,skills:[1,1,1]}};
  const headers={"x-ball-player":"1".repeat(48)};
  assert.equal((await call(path,{body})).status,401);
  const {status,data}=await call(path,{headers,body});
  assert.equal(status,200);
  assert.match(data.code,/^[A-Z2-9]{6}$/);
  const poll={op:"poll",code:data.code};
  assert.equal((await call(path,{headers:{"x-ball-player":"2".repeat(48)},body:poll})).status,403);
  assert.equal((await call(path,{headers,body:poll})).data.players[0].me,true);
  assert.equal((await call(path,{headers,body:{...poll,op:"leave"}})).data.left,true);
  assert.equal((await call(path,{headers,body:poll})).status,404);
});

test("棒球存檔沿用會員身分，拒絕冒用、過期版本、無效裝備與自行上傳積分",async()=>{
  const t=await boot(),url="/api/baseball/profile";
  try{
    assert.equal((await t.call(url)).status,401);
    assert.equal((await t.call(url,{as:"test"})).status,403);
    for(const as of ["amy","bob"])await t.call("/api/me",{as,body:{nickname:as}});
    const a=(await t.call(url,{as:"amy"})).data;
    assert.equal(a.record.rating,1000);assert.equal(a.rev,0);
    const profile={name:"小海",number:7,xp:100,games:1,hits:1,hr:0,awards:[],skills:[2,1,1],
      gear:{focus:6,signature:6,title:"追月",bat:0,px:Array(9).fill(0),bx:[0,0,0],kit:[2,1,1]},rating:9999};
    const body={owner:a.uid,rev:0,profile};
    assert.equal((await t.call(url,{as:"bob",body})).status,403);
    assert.equal((await t.call(url,{as:"amy",body})).data.rev,1);
    assert.equal((await t.call(url,{as:"amy",body})).status,409);
    const loaded=(await t.call(url,{as:"amy"})).data;
    assert.deepEqual(loaded.profile.gear.kit,[2,1,1]);
    assert.equal(loaded.profile.rating,undefined);assert.equal(loaded.record.rating,1000);
    assert.equal((await t.call(url,{as:"bob"})).data.profile,null);
    assert.equal((await t.call(url,{as:"amy",body:{...body,rev:1,profile:{...profile,gear:{...profile.gear,kit:[9,1,1]}}}})).status,400);
    const writes=await Promise.all([1,2].map(i=>t.call(url,{as:"amy",body:{...body,rev:1,profile:{...profile,number:i}}})));
    assert.deepEqual(writes.map(x=>x.status).sort(),[200,409]);
    assert.deepEqual((await t.call("/api/baseball/board")).data.players,[]);
    const headers={"x-ball-player":"a".repeat(48)};
    const request={op:"create",ranked:true,uid:"dev:amy",card:{...profile,level:2}};
    assert.equal((await t.call("/api/baseball/room",{body:request,headers})).status,401);
    assert.equal((await t.call("/api/baseball/room",{as:"amy",body:request,headers})).data.ranked,true);
    await t.store.setBan(a.uid,true,"test");
    assert.equal((await t.call(url,{as:"amy"})).status,403);
  }finally{t.close()}
});

test("棒球聯盟訪客可預覽，會員領取獎章、升階和公會資料依登入者分開",async()=>{
  const t=await boot(),path="/api/baseball/league",as="amy";
  try{
    const daily=(await t.call(path)).data.missions[0],body={op:"claim",id:daily.id};
    assert.equal((await t.call(path,{body})).status,401);
    await t.call("/api/me",{as,body:{nickname:"小雨"}});
    assert.equal((await t.call(path,{as,body})).data.medals,10);
    assert.equal((await t.call(path,{as,body})).status,409);
    await t.call(path,{as,body:{op:"upgrade",item:3,from:0}});
    assert.equal((await t.call("/api/baseball/profile",{as})).data.quality[3],1);
    assert.equal((await t.call(path,{as,body:{op:"found",name:"冬羽隊"}})).data.guild.title,"冬羽隊");
    const guest=(await t.call(path)).data;
    assert.equal(guest.guild,null);assert.equal(guest.quality[3],0);
    assert.equal((await t.call(path,{as,body:{op:"queue"}})).status,401);
  }finally{t.close()}
});

test("籃球雲端球員限會員本人使用，驗證養成上限和存檔版本",async()=>{
  const t=await boot(), url="/api/basketball/profile";
  try{
    assert.equal((await t.call("/api/basketball/config")).data.dev,true);
    assert.equal((await t.call(url)).status,401);
    assert.equal((await t.call(url,{as:"guest"})).status,403);
    for(const as of ["amy","bob"])await t.call("/api/me",{as,body:{nickname:as}});
    const as="amy";
    const a=(await t.call(url,{as})).data;
    assert.equal(a.rev,0);
    const profile={version:1,nick:"小許",number:7,role:0,hair:0,skill:1,games:4,wins:2,learned:[0,1],mastery:[0,3,0],
      builds:[[2,2,1,1,0,0],...Array(4).fill([0,0,0,0,0,0])],paths:[[0,0],[1,2],[0,0]],token:"not-saved"};
    const body={owner:a.uid,rev:0,profile};
    assert.equal((await t.call(url,{as:"bob",body})).status,403);
    assert.equal((await t.call(url,{as,body})).data.rev,1);
    assert.equal((await t.call(url,{as,body})).status,409);
    const r=await t.call(url,{as});
    assert.equal(r.headers.get("cache-control"),"no-store");
    assert.equal(r.data.profile.token,undefined);
    assert.deepEqual(r.data.profile.paths,profile.paths);
    assert.equal((await t.call(url,{as:"bob"})).data.profile,null);
    assert.equal((await t.call("/api/basketball/rank")).status,401);
    assert.equal((await t.call("/api/basketball/rank",{as})).data.points,1000);
    assert.equal((await t.call("/api/basketball/rank",{as,body:{owner:a.uid,action:"win"}})).status,400);
    for(const changes of [{kit:[0,0,8,0,0,0]},{kit:[1,1,1,2,2,0]},{kit:[0,0,0,1,2,3]},{wins:5},{number:11},{games:0},{learned:[1,1]},{mastery:[0,1,0]},
      {builds:Array(5).fill([5,5,5,5,5,5])},{paths:[[1,1],[1,1],[1,1]]},{nick:"a\nb"}]){
      assert.equal((await t.call(url,{as,body:{...body,rev:1,profile:{...profile,...changes}}})).status,400);
    }
    const writes=await Promise.all([8,9].map(number=>t.call(url,{as,body:{...body,rev:1,profile:{...profile,number}}})));
    assert.deepEqual(writes.map(x=>x.status).sort(),[200,409]);
    assert.equal((await t.call(url,{as})).data.rev,2);
  }finally{t.close()}
});
