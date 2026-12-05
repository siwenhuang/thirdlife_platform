// 討論區文章轉成社群平台的文字（照館主後台的做法，wulin_guanzhu web/src/server/social.ts）。純函式，不碰網路。
// 流程：先發在平台討論區（針對某遊戲要標標籤），再從後台「社群」把這一篇發到 FB、Threads、IG。
// 貼文一律附討論區那一篇的連結，主題標籤照標籤：#第三人生 加上遊戲的標籤；Threads 一則只認一個，用遊戲的、沒標用 #第三人生。
import { SERIES_TAG, tagOf } from "./tags.ts";

export const THREADS_MAX = 500;
export const IG_MAX = 2200;
export const FB_MAX = 25000;
const THREADS_INTENT = "https://www.threads.com/intent/post";

/** 要轉的文章：討論區一個主題的標題、第一則內文、看板名、標籤。 */
export interface Source {
  id: number;
  title: string;
  body: string;
  board: string;
  tag: string;
}

/** 字數照「看得到的字」算（表情符號、罕用字算一個）。 */
export const len = (s: string) => [...s].length;

export const threadLink = (src: Source, origin: string) => `${origin}/forum/t/${src.id}`;
export const hashtags = (src: Source) => [SERIES_TAG, tagOf(src.tag)?.hashtag].filter(Boolean).join(" ");
export const threadsTag = (src: Source) => tagOf(src.tag)?.hashtag ?? SERIES_TAG;
const head = (src: Source) => `【${tagOf(src.tag)?.name ?? src.board}】${src.title}`;

/** 討論區內文是純文字：空行分段，「- 」「・」開頭當條列。 */
export function plainBlocks(body: string): string[] {
  return body
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((b) =>
      b
        .split("\n")
        .map((l) => l.trimEnd())
        .filter((l) => l.trim())
        .map((l) => (/^[-・]\s+/.test(l) ? `・${l.replace(/^[-・]\s+/, "")}` : l))
        .join("\n"),
    )
    .filter(Boolean);
}

/** 一段太長時，照句子切；一句還是太長就硬切。 */
function cut(text: string, max: number): string[] {
  if (len(text) <= max) return [text];
  const out: string[] = [];
  let cur = "";
  for (const piece of text.split(/(?<=[。！？\n])/)) {
    if (len(cur + piece) <= max) cur += piece;
    else {
      if (cur) out.push(cur.trim());
      let rest = piece;
      while (len(rest) > max) {
        out.push([...rest].slice(0, max).join(""));
        rest = [...rest].slice(max).join("");
      }
      cur = rest;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** FB：標題、全文、討論區連結（FB 會顯示預覽）、主題標籤。 */
export function fbText(src: Source, origin: string): { message: string; link: string } {
  const link = threadLink(src, origin);
  const message = [head(src), ...plainBlocks(src.body), `討論區：${link}`, hashtags(src)].join("\n\n");
  return { message: [...message].slice(0, FB_MAX).join(""), link };
}

/** Threads：拆成主文加回覆，每則不超過 500 字；主文結尾放主題標籤，拆成好幾則時每則最後標「（1/3）」。連結當附加連結。 */
export function threadsParts(src: Source, origin: string): { parts: string[]; link: string } {
  const SEP = "\n\n";
  const tag = threadsTag(src);
  const reserve = len(SEP) + len("（99/99）");
  const tagLen = len(SEP + tag);
  const chunks: string[] = [];
  let cur = head(src);
  const room = () => THREADS_MAX - reserve - (chunks.length === 0 ? tagLen : 0);
  for (const block of plainBlocks(src.body)) {
    for (const piece of cut(block, THREADS_MAX - reserve - tagLen)) {
      if (cur && len(cur + SEP + piece) <= room()) cur = cur + SEP + piece;
      else {
        if (cur) chunks.push(cur);
        cur = piece;
      }
    }
  }
  if (cur) chunks.push(cur);
  chunks[0] += SEP + tag;
  const parts = chunks.length > 1 ? chunks.map((c, i) => `${c}${SEP}（${i + 1}/${chunks.length}）`) : chunks;
  return { parts, link: threadLink(src, origin) };
}

/** 打開 Threads 發文畫面的網址（複製模式用）。 */
export function threadsIntent(text: string, link: string | null): string {
  return `${THREADS_INTENT}?text=${encodeURIComponent(text)}${link ? `&url=${encodeURIComponent(link)}` : ""}`;
}

/** IG 說明文字：2,200 字內，太長就截斷、請讀者到討論區看全文。IG 說明裡的連結點不開，寫成網址文字。 */
export function igCaption(src: Source, origin: string): string {
  const tail = [`全文與討論：${threadLink(src, origin)}`, hashtags(src)].join("\n\n");
  const blocks = plainBlocks(src.body);
  const build = (n: number, more: boolean) => [head(src), ...blocks.slice(0, n), ...(more ? ["……（後面還有，請到討論區看）"] : []), tail].join("\n\n");
  for (let n = blocks.length; n >= 0; n--) {
    const s = build(n, n < blocks.length);
    if (len(s) <= IG_MAX) return s;
  }
  return [...build(0, true)].slice(0, IG_MAX).join("");
}

/** IG 文字卡的內容（後台畫成 1080×1350 的圖，可以先改）。 */
export interface Card {
  kicker: string;
  title: string;
  lead: string;
  points: string[];
  series: string;
  site: string;
  foot: string;
}
export function cardContent(src: Source): Card {
  const t = tagOf(src.tag);
  const lines = src.body.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim());
  const short = (s: string, n: number) => (len(s) > n ? [...s].slice(0, n - 1).join("") + "…" : s);
  const points = lines.filter((l) => /^[-・]\s+/.test(l)).slice(0, 5).map((l) => short(l.replace(/^[-・]\s+/, ""), 40));
  const para = lines.find((l) => l && !/^[-・]\s+/.test(l)) ?? "";
  return { kicker: src.board.slice(0, 4), title: src.title, lead: short(para, 60), points, series: t?.series ?? "第三人生", site: t?.site ?? "thirdlifegame.app", foot: t?.name ?? "第三人生" };
}

/** 某一篇轉成的全部文字（後台預覽、AI 用）。 */
export function socialTexts(src: Source, origin: string) {
  return { link: threadLink(src, origin), fb: fbText(src, origin).message, threads: threadsParts(src, origin).parts, ig: { caption: igCaption(src, origin), card: cardContent(src) } };
}
