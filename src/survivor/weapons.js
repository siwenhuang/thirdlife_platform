// Adapted from thirdlife_modes 373f775, web/adventure/weapons.mjs. No scripted boss lock.
// Practice balance. Damage is normalized to 23 idle attack at the starter tier.
const profiles = {
  sword: ["劍", "橫斬", 2.95, 0.35, 0.55, 0.29, [23, 26, 41]],
  axe: ["斧", "重劈", 2.8, 0.63, 0.82, 0.54, [42, 48, 69]],
  spear: ["槍", "貫刺", 4.25, 0.44, 0.61, 0.37, [27, 31, 45]],
  bow: ["弓", "射擊", 8, 0.65, 0.78, 0.53, [31, 35, 49]],
  dagger: ["匕首", "快刺", 2.15, 0.2, 0.32, 0.19, [14, 16, 26]],
  fist: ["拳", "連拳", 2, 0.24, 0.34, 0.21, [16, 18, 27]],
};
function weaponProfile(type = "sword", power = 23) {
  if (!Object.hasOwn(profiles, type)) type = "fist";
  const [label, action, reach, cd, finish, duration, hits] = profiles[type];
  const scale = Number.isFinite(power) ? Math.max(1, power) / 23 : 1;
  return {
    type,
    label,
    action,
    reach,
    cd,
    finish,
    duration,
    hits: hits.map((n) => Math.max(1, Math.round(n * scale))),
  };
}
const cooldown = (weapon, combo) => (combo === 3 ? weapon.finish : weapon.cd);
function targets(p, mobs, lock, w) {
  const available = mobs
    .filter((m) => m.hp > 0 && Math.hypot(p.x - m.x, p.z - m.z) <= w.reach)
    .sort(
      (a, b) =>
        (p.strategy?.aim === "weak"
          ? a.hp - b.hp
          : p.strategy?.aim === "strong"
            ? b.hp - a.hp
            : 0) ||
        Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z),
    );
  const aim = available.find((m) => m.id === lock) || available[0];
  if (!aim) return [];
  const yaw = Math.atan2(aim.x - p.x, aim.z - p.z);
  return [
    aim,
    ...available.filter((m) => {
      if (m === aim) return false;
      const x = m.x - p.x,
        z = m.z - p.z,
        dot = x * Math.sin(yaw) + z * Math.cos(yaw);
      switch (w.type) {
        case "sword":
          return dot >= -0.3;
        case "axe":
          return dot >= -0.46 * Math.hypot(x, z);
        case "spear":
          return (
            dot > 0 && Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) < 0.84
          );
        default:
          return false;
      }
    }),
  ];
}

export { weaponProfile, targets, cooldown };
