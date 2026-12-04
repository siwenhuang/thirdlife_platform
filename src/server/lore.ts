// 設定集：content/lore/*.md，開頭用 --- 寫 title、order、summary。啟動時讀一次。
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { frontMatter } from "./md.ts";

export interface LoreEntry {
  slug: string;
  title: string;
  summary: string;
  order: number;
  body: string;
}

export function loadLore(dir: string): LoreEntry[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && !f.startsWith("_"))
    .map((f) => {
      const { meta, body } = frontMatter(readFileSync(join(dir, f), "utf8"));
      return { slug: f.replace(/\.md$/, ""), title: meta.title || f, summary: meta.summary || "", order: Number(meta.order ?? 99), body };
    })
    .sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
}
