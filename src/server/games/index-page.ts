// 小遊戲首頁：列出平台上所有小遊戲（清單在 ./list.ts）。
import { esc } from "../md.ts";
import { page } from "../pages.ts";
import { MINI_GAMES } from "./list.ts";

export function gamesIndex(): string {
  const cards = MINI_GAMES.map(
    (g) => {
      const extra = g.preview
        ? `<a class="btn" href="${esc(g.preview.href)}">${esc(g.preview.label)}</a>`
        : g.href.en ? `<a class="btn" href="${esc(g.href.en)}">English</a>` : "";
      return `<div class="tcard"><h2>${esc(g.name.zh)}<small>${esc(g.name.en)}</small></h2><p>${esc(g.desc.zh)}</p><div class="ttags">${g.tags.map((t) => `<span>${esc(t.zh)}</span>`).join("")}</div><div class="tbtns"><a class="btn primary" href="${esc(g.href.zh)}">${esc(g.action ?? "看規則與角色")}</a>${extra}</div></div>`;
    },
  ).join("");
  return page(
    "",
    `<h1>小遊戲</h1><p style="color:var(--dim)">放在平台上讓人消遣的小遊戲。不用登入，不屬於任何一個世界，也不影響你的角色。</p><div class="tgrid">${cards}</div><p class="note">想玩完整的世界？到<a href="/#worlds">世界列表</a>看看。</p>`,
  );
}
