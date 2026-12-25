// 建置：伺服器打成 dist/server.js；瀏覽器腳本打成 dist/public/js/*.js；設定集文字一起打進伺服器。
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist/public", { recursive: true });
cpSync("site", "dist/public", { recursive: true });

await build({
  entryPoints: ["src/server/main.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  outfile: "dist/server.js",
  packages: "external",
  loader: { ".md": "text" },
  logLevel: "warning",
});

await build({
  entryPoints: ["src/survivor/view.js", "src/client/account.ts", "src/client/forum.ts", "src/client/admin.ts"],
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "es2020",
  outdir: "dist/public/js",
  entryNames: "[name]",
  splitting: true,
  chunkNames: "chunk-[hash]",
  minify: true,
  logLevel: "warning",
});
await build({
  entryPoints: ["src/server/games/ball-skills.ts"],
  bundle:true, platform:"browser", target:"es2020", format:"iife",
  globalName:"BallSkills", outfile:"dist/public/js/ball-skills.js"
});
await build({
  entryPoints:["src/client/ball-account.ts"], bundle:true, platform:"browser",
  target:"es2020", format:"iife", globalName:"BallAccount", outfile:"dist/public/js/ball-account.js"
});
await build({
  entryPoints:["src/client/court-account.ts"], bundle:true, platform:"browser",
  target:"es2020", format:"iife", globalName:"CourtCloud", outfile:"dist/public/js/court-account.js"
});
await build({
  entryPoints:["src/server/games/in-play.ts"], bundle:true, platform:"browser",
  target:"es2020", format:"iife", globalName:"BallField", outfile:"dist/public/js/ball-field.js"
});
console.log("build ok");
