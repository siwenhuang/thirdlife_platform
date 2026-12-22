export const gamePage = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>北原倖存者</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#081821;color:#edf8f3;font:16px system-ui;user-select:none}
canvas{touch-action:none}canvas,main{position:fixed;inset:0}main{display:grid;place-items:safe center;background:#04121d66;overflow:auto}
section{width:min(92vw,580px);padding:clamp(18px,4vw,38px);background:#0b202af5;border:1px solid #527071;border-radius:18px;text-align:center}
h1{font: bold clamp(30px,6vw,52px) serif;letter-spacing:.09em;margin:14px 0;color:#ffe0a1}
small{color:#73e0c7;letter-spacing:.24em}p{color:#bbd2d5;line-height:1.7;font-size:14px}
button{background:#16343e;border:1px solid #38616b;border-radius:10px;color:inherit;font:inherit;cursor:pointer;padding:14px}
section button{width:100%;display:flex;align-items:center;justify-content:space-between;margin-top:10px}
button:hover,button:focus-visible{border-color:#ffda91;background:#22444c}span{font-size:13px;color:#b9d5d6}
header{position:fixed;top:14px;left:4%;right:4%;display:flex;justify-content:space-between;align-items:center;font-size:14px}
[hidden]{display:none}meter{width:100%;display:block;height:13px}
</style>
<canvas></canvas><header hidden><div></div><button>暫停</button></header><main></main>
<script>window.TL=__CONFIG__</script><script type="module" src="/js/view.js"></script></html>`;
