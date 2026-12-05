// 各世界（遊戲）的開通介面。平台只記「這個人想進哪個遊戲」，後台一次放行時由平台呼叫遊戲的 API 開通。
// 約定（核心 platform/GAMES_ACCESS.md）：POST {origin}/api/platform/grant，標頭 x-platform-key＝雙方共用的金鑰，
// 內容 { uid, email, nickname }，回 { ok: true } 或 { ok: false, reason }。遊戲端要能重複呼叫（已開通就回 ok）。
export interface World {
  id: string;
  name: string;
  origin: string;
  key: string;
}
export interface GrantTarget {
  uid: string;
  email: string;
  nickname: string;
}
export type GrantResult = { ok: true } | { ok: false; reason: string };
export type Granter = (w: World, who: GrantTarget) => Promise<GrantResult>;

/** 要開放申請的遊戲。沒有開通 API 的世界（大俠、刀劍神遊）還不列在這裡，等它們做好 API 再加一筆。 */
export function loadWorlds(env: Record<string, string | undefined>): World[] {
  return [{ id: "guanzhu", name: "我是館主", origin: env.GUANZHU_ORIGIN ?? "https://guanzhu.thirdlifegame.app", key: env.GUANZHU_GRANT_KEY ?? "" }];
}

export const httpGranter: Granter = async (w, who) => {
  if (!w.key) return { ok: false, reason: "平台還沒設定這個遊戲的開通金鑰" };
  try {
    const r = await fetch(`${w.origin}/api/platform/grant`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-platform-key": w.key },
      body: JSON.stringify(who),
      signal: AbortSignal.timeout(10_000),
    });
    const b: any = await r.json().catch(() => ({}));
    if (r.ok && b.ok) return { ok: true };
    return { ok: false, reason: String(b.reason ?? `遊戲回應 ${r.status}`).slice(0, 200) };
  } catch (e: any) {
    return { ok: false, reason: `連不上遊戲：${e?.message ?? e}`.slice(0, 200) };
  }
};
