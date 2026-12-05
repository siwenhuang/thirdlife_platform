// 討論區文章的世界標籤：針對某個遊戲（世界）的文章要標上它，社群貼文的主題標籤、IG 文字卡的系列名跟著換。
// 沒標＝全系列（只放 #第三人生）。之後開新世界在這裡多一筆。
export interface WorldTag {
  key: string; // 存進資料庫的代號
  name: string; // 討論區顯示的名字
  hashtag: string; // 社群貼文用的主題標籤
  series: string; // IG 文字卡左上的系列名
  site: string; // IG 文字卡左下的網址
}

export const SERIES_TAG = "#第三人生";
export const WORLD_TAGS: WorldTag[] = [
  { key: "guanzhu", name: "我是館主", hashtag: "#我是館主", series: "第三人生之我是館主", site: "guanzhu.thirdlifegame.app" },
  { key: "rpg", name: "我是大俠", hashtag: "#我是大俠", series: "第三人生之我是大俠", site: "thirdlifegame.app" },
  { key: "sao", name: "刀劍神遊", hashtag: "#刀劍神遊", series: "第三人生之刀劍神遊", site: "thirdlifegame.app" },
];

export const tagOf = (key: string | null | undefined): WorldTag | null => WORLD_TAGS.find((t) => t.key === key) ?? null;

/** 前端送來的標籤：空字串＝不標；不認得的代號丟錯。 */
export function checkTag(raw: unknown): { ok: true; value: string } | { ok: false; reason: string } {
  const v = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw);
  if (!v) return { ok: true, value: "" };
  return tagOf(v) ? { ok: true, value: v } : { ok: false, reason: "沒有這個遊戲標籤" };
}
