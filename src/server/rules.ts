// 帳號、討論區、小說的規則（純函式，好測）。

export const NICK_MIN = 2;
export const NICK_MAX = 12;
export const TITLE_MAX = 40;
export const BODY_MAX = 2000;
export const POSTS_PER_DAY = 30; // 一天最多發幾篇（主題＋回覆）
export const DUP_WINDOW_MS = 10 * 60 * 1000; // 十分鐘內不能發一模一樣的內容
export const RESERVED = ["席溫", "管理員", "系統", "官方", "admin", "gm", "第三人生"];

/** 暱稱就是角色在各世界的名字：中文、英數字、底線，2～12 個字，全系列唯一。 */
/** allowReserved：管理員（席溫本人）可以用保留字，例如「席溫」。 */
export function checkNickname(raw: unknown, allowReserved = false): { ok: true; value: string } | { ok: false; reason: string } {
  const v = typeof raw === "string" ? raw.trim().normalize("NFC") : "";
  const len = [...v].length;
  if (len < NICK_MIN || len > NICK_MAX) return { ok: false, reason: `暱稱要 ${NICK_MIN}～${NICK_MAX} 個字` };
  if (!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9_]+$/u.test(v)) return { ok: false, reason: "暱稱只能用中文、英數字和底線" };
  if (!allowReserved && RESERVED.some((r) => v.toLowerCase().includes(r.toLowerCase()))) return { ok: false, reason: "這個暱稱不能用" };
  return { ok: true, value: v };
}

export function checkText(raw: unknown, max: number, what: string): { ok: true; value: string } | { ok: false; reason: string } {
  const v = typeof raw === "string" ? raw.replace(/\r\n/g, "\n").trim() : "";
  if (!v) return { ok: false, reason: `${what}不能是空的` };
  if ([...v].length > max) return { ok: false, reason: `${what}最多 ${max} 字` };
  // 暫不開放連結與圖片（照館主討論區的做法）
  if (/https?:\/\/|www\./i.test(v)) return { ok: false, reason: "暫不開放貼連結" };
  return { ok: true, value: v };
}

/** 防洗版：一天上限、十分鐘內重複內容。 */
export function floodCheck(todayCount: number, recentBodies: string[], body: string): string | null {
  if (todayCount >= POSTS_PER_DAY) return `一天最多發 ${POSTS_PER_DAY} 篇，明天再來`;
  const norm = (s: string) => s.replace(/\s+/g, "");
  if (recentBodies.some((b) => norm(b) === norm(body))) return "剛剛發過一樣的內容了";
  return null;
}

export function muted(m: { until: number | null } | null, now: number): boolean {
  return !!m && (m.until == null || m.until > now);
}

const CN = "零一二三四五六七八九";
/** 「第十二章」的十二 → 12；也收阿拉伯數字。 */
export function cnNumber(s: string): number | null {
  const t = s.trim().replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xff10));
  if (/^\d+$/.test(t)) return Number(t);
  if (!/^[零一二三四五六七八九十百兩]+$/.test(t)) return null;
  let total = 0;
  let cur = 0;
  for (const c of t.replace(/兩/g, "二")) {
    if (c === "百") {
      total += (cur || 1) * 100;
      cur = 0;
    } else if (c === "十") {
      total += (cur || 1) * 10;
      cur = 0;
    } else cur = CN.indexOf(c);
  }
  return total + cur;
}

/**
 * 核心 novel/ 的章節檔：可能先有「# 卷名」和卷首題詞，接著「## 第一章　三條街」，然後正文。
 * 取出章號、章名與正文（只要「##」那一行之後）。正文一個字都不改。
 */
export function parseChapter(src: string): { no: number | null; title: string; body: string } {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const i = lines.findIndex((l) => /^##\s+/.test(l));
  if (i < 0) return { no: null, title: "", body: src.trim() };
  const head = lines[i].replace(/^##\s+/, "").trim();
  const m = /^第([零一二三四五六七八九十百兩０-９\d]+)章[\s　]*(.*)$/.exec(head);
  return { no: m ? cnNumber(m[1]) : null, title: m ? m[2].trim() || head : head, body: lines.slice(i + 1).join("\n").trim() };
}

export function chapterLabel(no: number): string {
  return `第 ${no} 章`;
}
