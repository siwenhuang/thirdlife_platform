// 只認我們自己用到的那幾種 markdown：標題、段落、引言、清單、粗體、換場、連結（只給設定集，小說與討論區不開連結）。
// 所有文字都先跳脫，不放原始 HTML。

export const esc = (t: string) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function inline(t: string, links: boolean): string {
  let s = esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  if (links) s = s.replace(/\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)/g, (_m, a, h) => `<a href="${h}">${a}</a>`);
  return s;
}

export interface MdOptions {
  links?: boolean;
  /** 小說用：只有一個全形空白或「＊」的那一行是換場。 */
  sceneBreaks?: boolean;
  /** 從第幾級開始算標題（小說正文裡不該出現標題，就給 99 把它們當段落）。 */
  minHeading?: number;
}

export function renderMd(src: string, opt: MdOptions = {}): string {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let para: string[] = [];
  let list: string[] = [];
  let quote: string[] = [];
  let table: string[][] = [];
  const cells = (l: string) => l.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  const flush = () => {
    if (table.length) {
      const [head, ...rows] = table;
      out.push(`<table class="tbl"><tr>${head.map((c) => `<th>${inline(c, !!opt.links)}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c, !!opt.links)}</td>`).join("")}</tr>`).join("")}</table>`);
      table = [];
    }
    if (para.length) out.push(`<p>${para.map((l) => inline(l, !!opt.links)).join("<br>")}</p>`);
    if (list.length) out.push(`<ul>${list.map((l) => `<li>${inline(l, !!opt.links)}</li>`).join("")}</ul>`);
    if (quote.length) out.push(`<blockquote>${quote.map((l) => inline(l, !!opt.links)).join("<br>")}</blockquote>`);
    para = [];
    list = [];
    quote = [];
  };
  for (const raw of lines) {
    if (opt.sceneBreaks && /^[ \t]*(　|＊|\*\*\*)[ \t]*$/.test(raw)) {
      flush();
      out.push(`<p class="scene">＊</p>`);
      continue;
    }
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) {
      flush();
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h && h[1].length >= (opt.minHeading ?? 1)) {
      flush();
      const lv = Math.min(h[1].length + 1, 4);
      out.push(`<h${lv}>${inline(h[2], !!opt.links)}</h${lv}>`);
      continue;
    }
    if (!opt.sceneBreaks && /^\|.*\|$/.test(line.trim())) {
      if (para.length || list.length || quote.length) flush();
      if (!/^\|[\s:|-]+\|$/.test(line.trim())) table.push(cells(line.trim()));
      continue;
    }
    if (table.length) flush();
    if (line.startsWith(">")) {
      if (para.length || list.length) flush();
      quote.push(line.replace(/^>\s?/, ""));
      continue;
    }
    const li = /^[-*]\s+(.*)$/.exec(line);
    if (li) {
      if (para.length || quote.length) flush();
      list.push(li[1]);
      continue;
    }
    if (list.length || quote.length) flush();
    // 小說一行一段；設定集同一段的連續行合併
    if (opt.sceneBreaks) {
      para.push(line.trim());
      flush();
    } else para.push(line.trim());
  }
  flush();
  return out.join("\n");
}

/** 把「---」包起來的開頭設定讀出來（設定集用）。 */
export function frontMatter(src: string): { meta: Record<string, string>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(src.replace(/\r\n/g, "\n"));
  if (!m) return { meta: {}, body: src };
  const meta: Record<string, string> = {};
  for (const l of m[1].split("\n")) {
    const i = l.indexOf(":");
    if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim();
  }
  return { meta, body: src.slice(m[0].length) };
}
