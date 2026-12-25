#!/usr/bin/env bash
set -euo pipefail
mkdir -p build/bundle/{web,game} build/tools
base=https://github.com/godotengine/godot/releases/download/4.7-stable
cd build/tools
curl -fsSL --retry 3 "$base/SHA512-SUMS.txt" -o sums
for name in Godot_v4.7-stable_linux.x86_64.zip Godot_v4.7-stable_export_templates.tpz; do
  curl -fsSL --retry 3 "$base/$name" -o "$name"
  grep "  $name$" sums | sha512sum -c -
done
unzip -qo *linux.x86_64.zip
mv Godot_v4.7-stable_linux.x86_64 godot
chmod +x godot
templates="$HOME/.local/share/godot/export_templates/4.7.stable"
mkdir -p "$templates"
unzip -joq *.tpz templates/web_nothreads_release.zip -d "$templates"
cd ../..
G="$PWD/build/tools/godot"
B="$PWD/build/bundle"
touch build/.gdignore deploy/.gdignore
bash deploy/guard/bake.sh
font=https://raw.githubusercontent.com/google/fonts/main/ofl/notosanstc
curl -fsSL --retry 3 "$font/NotoSansTC%5Bwght%5D.ttf" -o assets/court.ttf
curl -fsSL --retry 3 "$font/OFL.txt" -o assets/OFL.txt
"$G" --headless --path . --import
for suite in network net_flow public growth cloud equipment feel duel handles balance finish tactics motion timing flow drills juice guard free talents sim; do
  timeout 150 "$G" --headless --path . --script "tests/$suite.gd" >"build/$suite.log" 2>&1 || { tail -50 "build/$suite.log"; exit 1; }
  tail -8 "build/$suite.log"
  if grep -q 'SCRIPT ERROR' "build/$suite.log"; then exit 1; fi
done
"$G" --headless --path . --export-release Web "$B/web/index.html" > build/export.log 2>&1 || { tail -40 build/export.log; exit 1; }
test -s "$B/web/index.pck"
test -s "$B/web/index.wasm"
cp assets/OFL.txt "$B/web/"
cp assets/taipei.jpg "$B/web/dusk.jpg"
cp deploy/loading.css "$B/web/"
sed -i -e 's/<html lang="en">/<html lang="zh-Hant">/' \
       -e 's|<head>|<head><base href="/games/basketball/">|' \
       -e 's|</head>|<link rel="stylesheet" href="loading.css"><script src="/js/court-account.js?v=8"></script></head>|' \
       -e 's|<progress id="status-progress"|<span class="status-label">正在載入球場，首次開啟請稍候…</span><progress id="status-progress"|' "$B/web/index.html"
cp -r src server project.godot "$B/game/"
cp "$G" "$B/godot"
grep -q '<base href="/games/basketball/">' "$B/web/index.html"
gzip -nf -6 "$B/web/index.wasm" "$B/web/index.pck"
"$G" --headless --path "$B/game" --script res://server/run.gd >build/server.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; tail -30 build/server.log' EXIT
sleep 2
node -e "process.exit(typeof WebSocket==='function'?0:1)" && node deploy/smoke.mjs http://127.0.0.1:9024 || npx --yes --package=node@22 node deploy/smoke.mjs http://127.0.0.1:9024
if grep -q 'SCRIPT ERROR' build/server.log; then exit 1; fi
tar cf build/bundle.tar -C build bundle
