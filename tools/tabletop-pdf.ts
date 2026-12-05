// 一頁江湖：產生 PDF（角色卡與規則、單場劇本，中英文各一份），輸出到 site/assets/tabletop/（網址 /assets/tabletop/<檔名>）。
// 用法：npm run tabletop-pdf （要有 playwright 與 Chromium；規則、角色、劇本改了就重跑，PDF 要一起提交）
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as TT from "../src/server/games/tabletop.ts";
import { tabletopParts } from "../src/server/games/tabletop-pages.ts";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "site", "assets", "tabletop");
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)("playwright");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const sg = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const boxes = (n: number) => `<span class="bx">${"<i></i>".repeat(n)}</span>`;
const dots = (n: number, max: number) => "●".repeat(n) + "○".repeat(max - n);

const CSS = `
@page{size:A4;margin:12mm}
*{box-sizing:border-box}
body{font-family:"Noto Sans TC","WenQuanYi Zen Hei","Noto Sans","DejaVu Sans",sans-serif;color:#111;font-size:10pt;line-height:1.45;margin:0}
h1{font-size:19pt;margin:0 0 4px}h2{font-size:14pt;margin:8px 0 4px;border-bottom:2px solid #1d4d3c;color:#1d4d3c}h3{font-size:11pt;margin:7px 0 2px}
h3 small{font-weight:400;color:#555;font-size:9pt;margin-left:6px}
p,li{margin:2px 0}ul,ol{margin:2px 0;padding-left:18px}.empty{color:#444}
table{border-collapse:collapse;margin:3px 0}td,th{border:1px solid #999;padding:1px 8px;font-size:9.5pt;text-align:left}
blockquote{margin:5px 0;padding:5px 10px;border-left:3px solid #b8903a;background:#f5efe0}
.steps{list-style:none;padding:0}.steps li{padding:2px 0}
.pg{break-after:page}.pg:last-child{break-after:auto}
.rules{font-size:10pt;line-height:1.4}.rules h2{margin:0 0 3px;font-size:13pt}.rules h3{margin:7px 0 2px;font-size:11pt}.rules p,.rules li{margin:1px 0}.rules .steps li{padding:0}
.card{border:1.5px solid #1d4d3c;border-radius:6px;padding:7px 11px;margin:0 0 7px;break-inside:avoid;height:80mm;overflow:hidden}
.card h3{font-size:14pt;margin:0}.card .line{color:#444;margin:0 0 3px;font-size:9pt}
.st{display:flex;gap:10px;margin:3px 0;font-size:10pt}.st span{border:1px solid #999;border-radius:4px;padding:0 7px}
.trk{display:flex;gap:16px;align-items:center;margin:3px 0;font-size:9.5pt}.bx{display:inline-flex;gap:2px;vertical-align:middle;flex-wrap:wrap}.bx i{display:inline-block;width:9px;height:9px;border:1px solid #333}
.card ul{padding-left:15px}.card li{font-size:9pt;margin:1px 0}.card .hook{color:#444;font-size:8.8pt;margin-top:3px}
.ck{display:inline-block;width:9px;height:9px;border:1px solid #333;margin-right:3px}
.ttscn{font-size:9.6pt}.ttscn h2{margin-top:0}.ttbeat{margin:5px 0;break-inside:avoid}
`;

function cardHtml(c: TT.TTChar, lang: TT.Lang): string {
  const t = (zh: string, en: string) => (lang === "en" ? en : zh);
  const x = (v: TT.Tx) => esc(TT.tx(v, lang));
  const stats = TT.STAT_KEYS.map((k) => `<span>${x(TT.STAT_LABEL[k])} <b>${sg(c.stats[k])}</b></span>`).join("");
  const skills = c.skills.map((k) => `<li><b>${x(k.name)}</b> ${t("火候", "Mastery")} ${dots(k.fire, TT.FIRE_MAX)}・${t("內力", "Qi")} ${k.cost}：${x(k.text)}</li>`).join("");
  const fac = TT.FACTION_LABEL[c.faction];
  const title = lang === "en" ? `${x(c.name)} <small>${esc(c.name.zh)}・${x(fac)} · ${x(TT.KIND_LABEL[c.kind])}</small>` : `${x(c.name)}<small>${x(fac)}・${x(TT.KIND_LABEL[c.kind])}</small>`;
  return `<div class="card"><h3>${title}</h3><p class="line">${x(c.line)}</p>
<div class="st">${stats}<span>${t("防", "Defense")} <b>${TT.defOf(c)}</b></span></div>
<div class="trk"><span>${t("氣血", "Health")} ${TT.hpOf(c)} ${boxes(TT.hpOf(c))}</span><span>${t("內力", "Qi")} ${TT.qiOf(c)} ${boxes(TT.qiOf(c))}</span></div>
<p style="font-size:9.5pt"><b>${x(c.weapon.name)}</b>：${x(TT.STAT_LABEL[c.weapon.stat])} ${sg(TT.atkOf(c))} ${t("命中", "to hit")}，${t("傷害", "damage")} ${TT.WEAPON_DMG[c.weapon.dmg]}，${x(c.weapon.reach)}</p>
<ul>${skills}<li><span class="ck"></span><b>${t("絕技・", "Signature: ")}${x(c.ult.name)}</b>（${t("每場一次", "once per scene")}）${x(c.ult.text)}</li><li><b>${t(`${fac.zh}特色`, `${fac.en} trait`)}</b>：${x(TT.FACTION_TRAIT[c.faction])}</li></ul>
<p class="hook">${t("牽掛：", "Bond: ")}${x(c.hook)}</p></div>`;
}

const doc = (lang: TT.Lang, body: string) => `<!doctype html><html lang="${lang === "en" ? "en" : "zh-Hant"}"><head><meta charset="utf-8"><style>${CSS}</style></head><body>${body}</body></html>`;

function cardsDoc(lang: TT.Lang): string {
  const t = (zh: string, en: string) => (lang === "en" ? en : zh);
  const P = tabletopParts(lang);
  const cards = TT.CHARS.map((c) => cardHtml(c, lang));
  const pages: string[] = [];
  for (let i = 0; i < cards.length; i += 3) pages.push(`<div class="pg">${i === 0 ? `<h2>${t("五個預製角色", "Five ready-made characters")}</h2>` : ""}${cards.slice(i, i + 3).join("")}</div>`);
  return doc(lang, `<div class="pg rules"><h1>${t("一頁江湖：武俠桌遊", "One-Page Jianghu: a wuxia tabletop game")}</h1><p class="empty">${t("一顆 d20、紙筆、2～5 人、一場 20～30 分鐘。輪流當「掌櫃」說故事，其他人各扮一名江湖人。", "One d20, pencil and paper, 2 to 5 players, 20 to 30 minutes. Take turns as the Innkeeper (storyteller); everyone else plays a wanderer of the jianghu.")}</p>${P.rules}</div>${pages.join("")}`);
}

const scenarioDoc = (lang: TT.Lang): string => {
  const t = (zh: string, en: string) => (lang === "en" ? en : zh);
  return doc(lang, `<h1>${t("一頁江湖：單場劇本", "One-Page Jianghu: one-shot scenario")}</h1><p class="empty">${t("2～5 人，約 25 分鐘。規則與角色卡看另一份 PDF。", "2 to 5 players, about 25 minutes. Rules and character cards are in the other PDF.")}</p>${tabletopParts(lang).scenario}`);
};

const files: [string, string][] = [];
for (const lang of ["zh", "en"] as const) {
  files.push([`tabletop-cards-${lang}.pdf`, cardsDoc(lang)], [`tabletop-scenario-${lang}.pdf`, scenarioDoc(lang)]);
}
const browser = await chromium.launch();
const page = await browser.newPage();
const info: string[] = [];
for (const [name, html] of files) {
  await page.setContent(html, { waitUntil: "load" });
  const buf: Buffer = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
  writeFileSync(join(out, name), buf);
  // 頁數：數 /Type /Page 的物件（不含 /Pages）
  const pages = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  info.push(`${name}：${pages} 頁，${(buf.length / 1024).toFixed(0)} KB`);
}
await browser.close();
console.log(info.join("\n"));
