import { api, init, esc } from "../client/session.ts";
import { skills, createWorld, apply, tick } from "./sim.js";
let moves = [],
  day;
function input(n) {
  moves.push(n);
  apply(s, n);
}
async function finish() {
  const title = { won: "北原守住了", dead: "戰死北原", timeout: "守城逾時" }[
    s.phase
  ];
  const stats =
    s.w.label + "　／　" + Math.floor(s.t / 30) + " 秒　／　擊殺 " + s.kills;
  menu(title, stats + "<br>伺服器核對中…", []);
  const rows = [
    ["再戰", "重選武器", start],
    ["離開", "第三人生", () => location.assign("/")],
  ];
  try {
    const r = await api("/api/survivor", { day, weapon: s.w.type, moves });
    if (r.phase !== s.phase || r.t !== s.t || r.kills !== s.kills)
      throw Error("重播結果不一致");
    menu(title, stats + "<br>伺服器已核對戰績", rows);
  } catch (e) {
    menu(title, stats + "<br>" + esc(e.message), [
      ["重新核對", "保留本局操作", finish],
      ...rows,
    ]);
  }
}
const canvas = document.querySelector("canvas"),
  c = canvas.getContext("2d"),
  panel = document.querySelector("main"),
  hud = document.querySelector("header");
let s,
  keys = {},
  drag,
  lag = 0,
  last = 0;
function menu(title, body, rows) {
  keys = {};
  drag = null;
  panel.hidden = false;
  panel.innerHTML =
    "<section><small>第三人生　／　北原戰線</small><h1>" +
    title +
    "</h1><p>" +
    body +
    "</p></section>";
  for (const [name, desc, action] of rows) {
    const b = document.createElement("button");
    b.innerHTML = "<b>" + name + "</b><span>" + desc + "　›</span>";
    b.onclick = action;
    panel.firstChild.append(b);
  }
}
function run() {
  panel.hidden = true;
  hud.hidden = false;
  lag = 0;
}
async function start() {
  hud.hidden = true;
  s = createWorld("sword", 1);
  for (let i = 0; i < 24; i++) tick(s, 0, 0);
  s.phase = "title";
  menu("北原倖存者", "正在連線…", []);
  let account;
  try {
    if (!(await init())) throw Error("請先登入第三人生並設定暱稱");
    account = await api("/api/survivor");
    day = account.day;
  } catch (e) {
    menu("北原倖存者", esc(e.message), [
      [
        "登入平台",
        "完成後回到此頁",
        () =>
          location.assign(
            "/account?back=" +
              encodeURIComponent(location.origin + "/survivor"),
          ),
      ],
      ["重新連線", "每日挑戰", start],
    ]);
    return;
  }
  menu(
    "北原倖存者",
    esc(account.nickname) +
      " ・ 每日挑戰<br>獸王在第 60 秒出現，請在 120 秒內擊敗牠。<br>方向鍵、WASD 或拖曳移動，靠近敵人自動三連擊。",
    [
      ["劍・橫斬", "前方掃擊，容易上手"],
      ["斧・重劈", "大範圍，出手慢"],
      ["槍・貫刺", "拉開距離，直線穿透"],
    ].map(([n, d], i) => [
      n,
      d,
      () => {
        s = createWorld(["sword", "axe", "spear"][i], day);
        moves = [];
        run();
      },
    ]),
  );
}
function pause() {
  if (s.phase !== "run") return;
  s.phase = "pause";
  menu("暫停", "戰場時間已停止", [
    [
      "繼續",
      "Esc",
      () => {
        s.phase = "run";
        run();
      },
    ],
    ["放棄本局", "重選武器", start],
  ]);
}
hud.querySelector("button").onclick = pause;
onblur = pause;
onkeydown = (e) => {
  if (e.code === "Escape" && !e.repeat) {
    if (s.phase === "pause") panel.querySelector("button").click();
    else pause();
  }
  keys[e.code] = 1;
};
onkeyup = (e) => (keys[e.code] = 0);
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, a: 0, b: 0 };
};
canvas.onpointermove = (e) => {
  if (drag) {
    drag.a = (e.clientX - drag.x) / 32;
    drag.b = (e.clientY - drag.y) / 32;
  }
};
canvas.onlostpointercapture = () => (drag = null);
function advance() {
  const k = (a, b) => keys[a] || keys[b] || 0;
  const pack = (v) => 100 + Math.round(Math.max(-1, Math.min(1, v)) * 100);
  input(
    pack(drag ? drag.a : k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft")) *
      201 +
      pack(drag ? drag.b : k("KeyS", "ArrowDown") - k("KeyW", "ArrowUp")),
  );
  if (s.phase === "level")
    menu(
      "突破 ・ " + s.level,
      "選一項強化，本局持續生效",
      s.options.map((i) => [
        ...skills[i],
        () => {
          input(i);
          run();
        },
      ]),
    );
  if (["won", "dead", "timeout"].includes(s.phase)) finish();
}
function circle(x, y, r, color) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}
function draw() {
  const W = innerWidth,
    H = innerHeight,
    u = Math.min(W / 15, H / 17, 54),
    { p } = s;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  c.setTransform(u, 0, 0, u, W / 2 - p.x * u, H / 2 - p.z * u);
  c.fillStyle = "#102c36";
  c.fillRect(p.x - W / u, p.z - H / u, (2 * W) / u, (2 * H) / u);
  for (let i = Math.floor(p.x - W / u); i < p.x + W / u; i++)
    for (let j = Math.floor(p.z - H / u); j < p.z + H / u; j++) {
      const a = Math.sin(i * 17 + j * 71);
      circle(i + a * 0.4, j, 0.035, "#32525b");
      if (a > 0.91) {
        c.fillStyle = "#1c4049";
        c.fillRect(i, j, 0.055, 0.32);
        c.fillRect(i + 0.12, j + 0.12, 0.05, 0.23);
      }
    }
  circle(p.x, p.z, s.w.reach, "#56e8dc0b");
  c.strokeStyle = "#86eedd38";
  c.lineWidth = 0.025;
  c.stroke();
  for (const m of s.mobs) {
    c.save();
    c.translate(m.x, m.z);
    const r = m.boss ? 1 : m.fast ? 0.32 : 0.43;
    c.scale(r, r);
    circle(0, 0.25, 1, "#06192388");
    c.fillStyle = m.boss ? "#b383ee" : m.fast ? "#ffb56e" : "#ec6977";
    c.beginPath();
    c.moveTo(-1, -1.25);
    c.lineTo(0, -0.44);
    c.lineTo(1, -1.25);
    c.lineTo(0.89, 0.38);
    c.lineTo(0, 1);
    c.lineTo(-0.89, 0.38);
    c.fill();
    circle(-0.38, 0, 0.17, "#301b33");
    circle(0.38, 0, 0.17, "#301b33");
    c.fillStyle = "#ffe0ab";
    c.fillRect(-0.85, 1.15, (1.7 * m.hp) / m.max, 0.1);
    c.restore();
  }
  for (const f of s.fx) {
    const a = f.angle ?? 0,
      b =
        f.angle == null
          ? Math.PI
          : s.w.type === "spear"
            ? 0.2
            : s.w.type === "axe"
              ? 2.05
              : 1.65;
    c.globalAlpha = f.life / 8;
    c.beginPath();
    c.moveTo(f.x, f.z);
    c.arc(f.x, f.z, f.r, a - b, a + b);
    c.closePath();
    c.fillStyle = "#71ffe733";
    c.fill();
    c.strokeStyle = "#aaffed";
    c.lineWidth = 0.08;
    c.stroke();
    c.globalAlpha = 1;
  }
  const boss = s.mobs.find((m) => m.boss);
  if (boss) {
    const dx = boss.x - p.x,
      dz = boss.z - p.z;
    const ratio = Math.max(
      (Math.abs(dx) * u) / (W * 0.42),
      (Math.abs(dz) * u) / (H * 0.35),
    );
    if (ratio > 1) {
      c.save();
      c.translate(p.x + dx / ratio, p.z + dz / ratio);
      c.rotate(Math.atan2(dz, dx));
      c.fillStyle = "#ebbdff";
      c.beginPath();
      c.moveTo(0.5, 0);
      c.lineTo(-0.3, -0.32);
      c.lineTo(-0.3, 0.32);
      c.fill();
      c.restore();
    }
  }
  c.translate(p.x, p.z);
  circle(0, 0.15, 0.54, "#061923");
  circle(0, 0, 0.49, p.guard > 0 ? "#ff897b" : "#5fe1cd");
  circle(0, -0.15, 0.33, "#fff1d5");
  c.rotate(0.65);
  c.fillStyle = "#e5fffb";
  c.fillRect(0.36, -1.12, 0.12, 1.16);
  c.fillStyle = "#ffca68";
  c.fillRect(0.14, -0.15, 0.55, 0.11);
  hud.firstChild.innerHTML =
    "生命 " +
    p.hp +
    "/" +
    p.max +
    "　Lv." +
    s.level +
    "　擊殺 " +
    s.kills +
    '<meter value="' +
    p.hp +
    '" max="' +
    p.max +
    '"></meter>' +
    (boss
      ? "獸王 " + boss.hp + " · " + Math.ceil((3600 - s.t) / 30) + "秒"
      : "獸王降臨 " + Math.ceil((1800 - s.t) / 30) + " 秒") +
    "　經驗 " +
    s.xp +
    "/" +
    s.need;
}
function frame(now) {
  lag += Math.min(150, now - last);
  last = now;
  while (lag >= 1000 / 30 && s.phase === "run") {
    lag -= 1000 / 30;
    advance();
  }
  draw();
  requestAnimationFrame(frame);
}
start();
requestAnimationFrame(frame);
