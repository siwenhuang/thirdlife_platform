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

/**
 * 要開放申請的遊戲。館主、刀劍神遊都已做好開通 API（金鑰各自放 Secret Manager，由 deploy/deploy.sh 掛成環境變數）。
 * 大俠還沒有開通 API，不列在這裡，等它做好再加一筆。金鑰沒設的遊戲仍會列出，但放行時會回「還沒設定開通金鑰」。
 */
export function loadWorlds(env: Record<string, string | undefined>): World[] {
  return [
    { id: "guanzhu", name: "我是館主", origin: env.GUANZHU_ORIGIN ?? "https://guanzhu.thirdlifegame.app", key: env.GUANZHU_GRANT_KEY ?? "" },
    { id: "sao", name: "刀劍神遊", origin: env.SAO_ORIGIN ?? "https://sao-server-4cv5p4d54q-de.a.run.app", key: env.SAO_GRANT_KEY ?? "" },
  ];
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

/**
 * 稱號（使用者 2026-12-06：稱號、成就放平台帳號層，純外觀、不加能力）。後台「匯入稱號」時平台用同一把金鑰問各遊戲：
 * GET {origin}/api/platform/titles → { ok: true, titles: [{ uid, title }] }。平台只加不減，可以重複匯入。
 */
export type TitleFetcher = (w: World) => Promise<{ uid: string; title: string }[]>;
export const httpTitles: TitleFetcher = async (w) => {
  if (!w.key) throw new Error("平台還沒設定這個遊戲的開通金鑰");
  const r = await fetch(`${w.origin}/api/platform/titles`, { headers: { "x-platform-key": w.key }, signal: AbortSignal.timeout(10_000) });
  if (r.status === 404) return []; // 這個遊戲還沒有稱號
  const b: any = await r.json().catch(() => ({}));
  if (!r.ok || !b.ok) throw new Error(String(b.reason ?? `遊戲回應 ${r.status}`).slice(0, 200));
  return (Array.isArray(b.titles) ? b.titles : [])
    .filter((x: any) => typeof x?.uid === "string" && typeof x?.title === "string" && x.title.trim() && [...x.title].length <= 20)
    .map((x: any) => ({ uid: x.uid, title: x.title.trim() }));
};
