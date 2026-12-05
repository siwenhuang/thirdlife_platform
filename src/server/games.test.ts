import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "./games/tabletop.ts";

test("一頁江湖：每名角色四項屬性剛好是 +3、+2、+1、+0", () => {
  for (const c of T.CHARS) {
    const v = T.STAT_KEYS.map((k) => c.stats[k]).sort((a, b) => b - a);
    assert.deepEqual(v, [...T.STAT_SET], `${c.name.zh} 的屬性`);
  }
});

test("一頁江湖：五名角色各一個兵種、三個陣營都有、代號不重複", () => {
  assert.equal(T.CHARS.length, 5);
  assert.equal(new Set(T.CHARS.map((c) => c.kind)).size, 5);
  assert.equal(new Set(T.CHARS.map((c) => c.key)).size, 5);
  assert.deepEqual(new Set(T.CHARS.map((c) => c.faction)), new Set(["門派", "幫派", "公家"]));
});

test("一頁江湖：武學火候在範圍內，本命火候 2、其餘 1（火候只加數值）", () => {
  for (const c of T.CHARS) {
    assert.equal(c.skills.length, 2);
    assert.deepEqual(c.skills.map((s) => s.fire), [2, 1], c.name.zh);
    for (const s of c.skills) assert.ok(s.fire >= 1 && s.fire <= T.FIRE_MAX && s.cost >= 1 && s.cost <= T.qiOf(c), `${c.name.zh} ${s.name.zh}`);
  }
});

test("一頁江湖：衍生數值", () => {
  const lei = T.CHARS.find((c) => c.key === "lei")!;
  assert.equal(T.hpOf(lei), 16);
  assert.equal(T.qiOf(lei), 5);
  assert.equal(T.defOf(lei), 10);
  assert.equal(T.bossHp(4), 64);
  assert.equal(T.bossAttacks(2), 1);
  assert.equal(T.bossAttacks(5), 2);
});

test("一頁江湖：所有給人看的字中文與英文都有", () => {
  const all: T.Tx[] = [...T.OPENINGS.flatMap((o) => [o.name, o.text]), ...T.DC.map((d) => d.name), ...Object.values(T.FACTION_TRAIT), ...Object.values(T.STAT_LABEL), ...Object.values(T.FACTION_LABEL), ...Object.values(T.KIND_LABEL), ...Object.values(T.WEAPON_LABEL)];
  for (const c of T.CHARS) all.push(c.name, c.line, c.hook, c.weapon.name, c.weapon.reach, c.ult.name, c.ult.text, ...c.skills.flatMap((k) => [k.name, k.text]));
  for (const x of all) {
    assert.ok(x.zh.length > 0 && x.en.length > 0, JSON.stringify(x));
    assert.ok(/[\u4e00-\u9fff]/.test(x.zh), `中文欄要有中文：${x.zh}`);
    assert.ok(!/[\u4e00-\u9fff]/.test(x.en), `英文欄不能夾中文：${x.en}`);
  }
});

test("一頁江湖：單場劇本中英文都有，數字合理", () => {
  const S = T.SCENARIO;
  const all: T.Tx[] = [S.title, S.pitch, S.read, S.boss.name, S.boss.line, ...S.boss.moves, ...S.tips];
  for (const b of S.beats) all.push(b.name, ...b.lines);
  for (const n of S.npcs) all.push(n.name, n.text);
  for (const e of S.endings) all.push(e.name, e.text);
  for (const x of all) {
    assert.ok(x.zh.length > 0 && x.en.length > 0, JSON.stringify(x));
    assert.ok(/[\u4e00-\u9fff]/.test(x.zh) && !/[\u4e00-\u9fff]/.test(x.en), `語言欄位放錯：${x.zh} / ${x.en}`);
  }
  assert.equal(S.beats.length, 4);
  assert.equal(S.mookCount(2), 3);
  assert.equal(S.mookCount(5), 6);
});
