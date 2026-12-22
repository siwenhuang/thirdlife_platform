import { weaponProfile, targets, cooldown } from "./weapons.js";
// Fixed 30 Hz. Only the simulation consumes the seed.
const skills = [
  ["磨刃", "每擊傷害 +12"],
  ["疾風", "攻擊間隔縮短 18%"],
  ["劍氣", "攻擊距離 +0.7 格"],
  ["回春", "回復 40 生命，上限 +15"],
  ["震地", "每 2 秒震傷周圍，傷害 +35"],
  ["汲血", "每擊殺回復 2 生命"],
];
function createWorld(type, seed) {
  const p = {
    x: 0,
    z: 0,
    hp: 100,
    max: 100,
    cd: 0,
    combo: 0,
    guard: 0,
    haste: 1,
    pulse: 0,
    drain: 0,
  };
  return {
    p,
    w: weaponProfile(type),
    seed,
    t: 0,
    kills: 0,
    level: 1,
    xp: 0,
    need: 5,
    mobs: [],
    fx: [],
    phase: "run",
  };
}
function choose(s, i) {
  if (s.phase !== "level" || !s.options.includes(i)) return;
  const { p, w } = s;
  if (i === 0) w.hits = w.hits.map((n) => n + 12);
  if (i === 1) p.haste *= 0.82;
  if (i === 2) w.reach += 0.7;
  if (i === 3) {
    p.max += 15;
    p.hp = Math.min(p.max, p.hp + 40);
  }
  if (i === 4) p.pulse += 35;
  if (i === 5) p.drain += 2;
  s.phase = "run";
}
function tick(s, x, z) {
  if (s.phase !== "run") return;
  const { p, w, mobs } = s,
    t = ++s.t;
  function random() {
    s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
    return s.seed / 4294967296;
  }
  const length = Math.max(1, Math.hypot(x, z));
  p.x += (x / length) * 0.14;
  p.z += (z / length) * 0.14;
  p.guard--;
  s.fx = s.fx.filter((f) => --f.life > 0);
  function spawn(boss) {
    const a = random() * Math.PI * 2,
      fast = random() < 0.28,
      hp = boss ? 1800 : fast ? 30 : 45 + 15 * Math.floor(t / 600);
    mobs.push({
      id: t,
      boss,
      fast,
      hp,
      max: hp,
      x: p.x + 9 * Math.cos(a),
      z: p.z + 9 * Math.sin(a),
      speed: boss ? 0.095 : fast ? 0.123 : 0.064 + t / 90000,
    });
  }
  if (t === 1800) spawn(true);
  else if (
    (t - 1) % Math.max(6, 24 - Math.floor(t / 100)) === 0 &&
    mobs.length < 140
  )
    spawn(false);
  for (const m of mobs) {
    const dx = p.x - m.x,
      dz = p.z - m.z,
      d = Math.hypot(dx, dz) || 0.001;
    if (d > 0.5) {
      m.x += (dx / d) * m.speed;
      m.z += (dz / d) * m.speed;
    }
    if (d < (m.boss ? 1.25 : 0.78) && p.guard <= 0) {
      p.hp = Math.max(0, p.hp - (m.boss ? 23 : 10));
      p.guard = 19;
    }
  }
  if (!p.hp || t >= 3600) {
    s.phase = p.hp ? "timeout" : "dead";
    return;
  }
  if (--p.cd <= 0) {
    const list = targets(p, mobs, -1, w);
    if (list.length) {
      const a = list[0];
      s.fx.push({
        x: p.x,
        z: p.z,
        r: w.reach,
        angle: Math.atan2(a.z - p.z, a.x - p.x),
        life: 7,
      });
      for (const m of list) m.hp -= w.hits[p.combo];
      p.cd = Math.ceil(30 * p.haste * cooldown(w, ++p.combo));
      p.combo %= 3;
    }
  }
  if (p.pulse && t % 60 === 0) {
    for (const m of mobs)
      if (Math.hypot(m.x - p.x, m.z - p.z) < 4) m.hp -= p.pulse;
    s.fx.push({ x: p.x, z: p.z, r: 4, life: 7 });
  }
  s.mobs = mobs.filter((m) => {
    if (m.hp > 0) return true;
    s.kills++;
    s.xp++;
    p.hp = Math.min(p.max, p.hp + p.drain);
    if (m.boss) s.phase = "won";
    return false;
  });
  if (s.phase === "run" && s.xp >= s.need) {
    s.xp -= s.need;
    s.need += 3;
    s.level++;
    s.phase = "level";
    const pool = skills.map((_, i) => i);
    s.options = Array.from(
      { length: 3 },
      () => pool.splice(Math.floor(random() * pool.length), 1)[0],
    );
  }
}

export { skills, createWorld, tick, choose };
export function apply(s, n) {
  if (s.phase === "level") choose(s, n);
  else tick(s, (Math.floor(n / 201) - 100) / 100, ((n % 201) - 100) / 100);
}
export function replay(day, weapon, moves) {
  if (
    !["sword", "axe", "spear"].includes(weapon) ||
    !Array.isArray(moves) ||
    moves.length > 3700
  )
    return null;
  const s = createWorld(weapon, day);
  for (const n of moves) {
    if (!Number.isInteger(n) || n < 0 || n > 40400) return null;
    if (s.phase === "level" ? !s.options.includes(n) : s.phase !== "run")
      return null;
    apply(s, n);
  }
  if (["run", "level"].includes(s.phase)) return null;
  return { phase: s.phase, t: s.t, kills: s.kills };
}
