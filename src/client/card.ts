// IG 文字卡：1080×1350（4:5 直式），從館主後台（wulin_guanzhu web/src/admin/card.ts）搬來：米色紙、雙框、紅色印章、明體標題。
// 在後台的瀏覽器裡畫成 JPEG（IG 發文 API 只收 JPEG），上傳到平台後給 IG 抓；也可以下載。
export interface Card {
  kicker: string;
  title: string;
  lead: string;
  points: string[];
}
export const CARD_W = 1080;
export const CARD_H = 1350;
const C = { paper: "#f1e8d6", paper2: "#e6d9bf", ink: "#1d1a17", soft: "#4a4238", red: "#a8281e", seal: "#f7efe2" };
const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';
const SANS = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700;900&family=Noto+Sans+TC:wght@400;700&display=swap";
const NO_START = "，。、；：？！）」』〉》…％,.;:?!)";

let fontsReady: Promise<unknown> | null = null;
/** 第一次畫的時候才載入字型（後台平常用不到）。 */
export function loadFonts(): Promise<unknown> {
  if (!fontsReady) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = FONT_CSS;
    document.head.appendChild(link);
    fontsReady = new Promise((r) => link.addEventListener("load", r, { once: true }))
      .then(() => Promise.all([`900 84px ${SERIF}`, `700 40px ${SERIF}`, `400 34px ${SANS}`, `700 30px ${SANS}`].map((f) => document.fonts.load(f, "館主武俠"))))
      .catch(() => null);
  }
  return fontsReady;
}

/** 中文逐字換行；標點不放行首；文字裡的換行照換。超過 max 行時最後一行補「…」。 */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let cur = "";
    for (const ch of [...para.replace(/\s+/g, " ").trim()]) {
      if (ctx.measureText(cur + ch).width <= width || !cur || NO_START.includes(ch)) cur += ch;
      else {
        lines.push(cur);
        cur = ch;
      }
    }
    if (cur) lines.push(cur);
  }
  if (lines.length > max) {
    const keep = lines.slice(0, max);
    let last = keep[max - 1];
    while (last && ctx.measureText(last + "…").width > width) last = [...last].slice(0, -1).join("");
    keep[max - 1] = last + "…";
    return keep;
  }
  return lines;
}

/** 回傳畫到的高度（小說圖卡接著往下畫）。brand 是左上的系列名與右下的落款。 */
export function drawCard(canvas: HTMLCanvasElement, card: Card, site = "thirdlifegame.app", brand = { series: "第三人生", foot: "第三人生" }): number {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d")!;
  const X = 88;
  const W = CARD_W - X * 2;
  // 紙
  const bg = ctx.createLinearGradient(0, 0, CARD_W * 0.2, CARD_H);
  bg.addColorStop(0, C.paper);
  bg.addColorStop(1, C.paper2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const glow = ctx.createRadialGradient(CARD_W * 0.2, CARD_H * 0.1, 0, CARD_W * 0.2, CARD_H * 0.1, CARD_W * 0.8);
  glow.addColorStop(0, "rgba(255,255,255,.45)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  // 雙框
  ctx.strokeStyle = "rgba(29,26,23,.55)";
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, CARD_W - 72, CARD_H - 72);
  ctx.strokeStyle = "rgba(29,26,23,.25)";
  ctx.lineWidth = 1;
  ctx.strokeRect(46, 46, CARD_W - 92, CARD_H - 92);
  ctx.textBaseline = "alphabetic";
  // 印章（類別）
  const sealText = [...card.kicker];
  const sealLines = sealText.length > 2 ? [sealText.slice(0, Math.ceil(sealText.length / 2)).join(""), sealText.slice(Math.ceil(sealText.length / 2)).join("")] : [card.kicker];
  ctx.save();
  ctx.translate(CARD_W - 110 - 75, 110 + 75);
  ctx.rotate((-4 * Math.PI) / 180);
  ctx.fillStyle = C.red;
  ctx.fillRect(-75, -75, 150, 150);
  ctx.strokeStyle = "rgba(247,239,226,.85)";
  ctx.lineWidth = 3;
  ctx.strokeRect(-67, -67, 134, 134);
  ctx.fillStyle = C.seal;
  ctx.textAlign = "center";
  ctx.font = `900 ${sealLines.length > 1 ? 46 : 52}px ${SERIF}`;
  sealLines.forEach((l, i) => ctx.fillText(l, 0, (sealLines.length > 1 ? (i === 0 ? -8 : 46) : 18)));
  ctx.restore();
  ctx.textAlign = "left";
  // 系列名
  ctx.fillStyle = C.red;
  ctx.font = `700 30px ${SANS}`;
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "8px";
  ctx.fillText(brand.series, X, 160, W - 190);
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "0px";
  // 標題：三行內放不下就縮字
  let y = 300;
  let size = 84;
  ctx.font = `900 ${size}px ${SERIF}`;
  let titleLines = wrap(ctx, card.title, W - 20, 99);
  while (titleLines.length > 3 && size > 60) {
    size -= 6;
    ctx.font = `900 ${size}px ${SERIF}`;
    titleLines = wrap(ctx, card.title, W - 20, 99);
  }
  titleLines = wrap(ctx, card.title, W - 20, 3);
  ctx.fillStyle = C.ink;
  for (const l of titleLines) {
    y += size * 1.22;
    ctx.fillText(l, X, y);
  }
  // 第一句
  if (card.lead.trim()) {
    ctx.font = `400 34px ${SANS}`;
    ctx.fillStyle = C.soft;
    y += 30;
    for (const l of wrap(ctx, card.lead, W, 3)) {
      y += 58;
      ctx.fillText(l, X, y);
    }
  }
  // 重點：上面一條粗線，每點之間細線；放不下的點不畫
  const bottom = CARD_H - 84 - 70;
  const points = card.points.map((p) => p.trim()).filter(Boolean).slice(0, 5);
  if (points.length) {
    y += 44;
    ctx.fillStyle = C.ink;
    ctx.fillRect(X, y, W, 3);
    y += 3;
    ctx.font = `700 36px ${SERIF}`;
    for (const p of points) {
      const lines = wrap(ctx, p, W - 64, 2);
      const h = 34 + lines.length * 52;
      if (y + h > bottom) break;
      ctx.fillStyle = C.red;
      ctx.fillText("◆", X + 6, y + 30 + 40);
      ctx.fillStyle = C.ink;
      lines.forEach((l, i) => ctx.fillText(l, X + 64, y + 30 + 40 + i * 52));
      y += h;
      ctx.fillStyle = "rgba(29,26,23,.35)";
      ctx.fillRect(X, y, W, 1);
    }
  }
  // 頁尾
  ctx.fillStyle = C.soft;
  ctx.font = `400 26px ${SANS}`;
  ctx.fillText(site, X, CARD_H - 84);
  ctx.textAlign = "right";
  ctx.font = `700 26px ${SERIF}`;
  ctx.fillText(brand.foot, CARD_W - X, CARD_H - 84);
  ctx.textAlign = "left";
  return y;
}

