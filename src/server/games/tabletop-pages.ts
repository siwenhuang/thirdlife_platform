// 小遊戲「一頁江湖」的頁面（武俠桌遊，使用者 2026-12-05 定：放在第三人生平台讓人消遣；先做中文與英文）。
// 規則、角色、劇本的資料在 ./tabletop.ts，這裡只負責排成網頁；PDF 版由 tools/tabletop-pdf.ts 用同一份資料產生。
import { esc } from "../md.ts";
import * as TT from "./tabletop.ts";

/** 一頁江湖的各段落（網頁與 PDF 共用）：規則、單場劇本、掌櫃手冊。 */
export function tabletopParts(lang: TT.Lang): { rules: string; scenario: string; notes: string } {
  const t = (zh: string, en: string) => (lang === "en" ? en : zh);
  const x = (v: TT.Tx) => esc(TT.tx(v, lang));
  const dcRows = TT.DC.map((d) => `<tr><td>${x(d.name)}</td><td>${d.dc}</td></tr>`).join("");
  const w = TT.WEAPON_DMG;
  const openings = TT.OPENINGS.map((o) => `<li><b>${x(o.name)}</b>${t("：", ": ")}${x(o.text)}</li>`).join("");
  const S = TT.SCENARIO;
  const beats = S.beats.map((b) => `<div class="ttbeat"><h3>${x(b.name)}<small>${b.mins} ${t("分鐘", "min")}</small></h3><ul>${b.lines.map((l) => `<li>${x(l)}</li>`).join("")}</ul></div>`).join("");
  const bossStats = t(
    `氣血 ＝ 玩家人數 ×${TT.BOSS_HP_PER_PLAYER}，防 ${TT.BOSS_DEF}，命中 +${TT.BOSS_ATK}，傷害 ${TT.BOSS_DMG}，每回合攻擊 ${TT.bossAttacks(3)} 次（兩人局 ${TT.bossAttacks(2)} 次）。`,
    `Health = players ×${TT.BOSS_HP_PER_PLAYER}, Defense ${TT.BOSS_DEF}, +${TT.BOSS_ATK} to hit, ${TT.BOSS_DMG} damage, ${TT.bossAttacks(3)} attacks per round (${TT.bossAttacks(2)} in a two-player game).`,
  );
  const scenario = `<section class="ttscn"><h2>${t("單場劇本：", "One-shot scenario: ")}${x(S.title)}</h2>
<p class="note">${x(S.pitch)}</p>
<h3>${t("掌櫃開場唸這一段", "Read this aloud to open")}</h3>
<blockquote>${x(S.read)}</blockquote>
${beats}
<h3>${t("登場人物", "Cast")}</h3>
<ul>${S.npcs.map((n) => `<li><b>${x(n.name)}</b>${t("：", ": ")}${x(n.text)}</li>`).join("")}<li><b>${x(S.boss.name)}</b>${t("：", ": ")}${x(S.boss.line)} ${esc(bossStats)}<ul>${S.boss.moves.map((m) => `<li>${x(m)}</li>`).join("")}</ul></li></ul>
<h3>${t("結局", "Endings")}</h3>
<ul>${S.endings.map((e) => `<li><b>${x(e.name)}</b>${t("：", ": ")}${x(e.text)}</li>`).join("")}</ul>
<h3>${t("掌櫃小提醒", "Tips for the Innkeeper")}</h3>
<ul>${S.tips.map((l) => `<li>${x(l)}</li>`).join("")}</ul></section>`;
  const rules = `<section class="ttpage"><h2>${t("一頁規則", "The rules on one page")}</h2>
<h3>${t("判定", "Checks")}</h3>
<p>${t(
    "擲 d20 加上相關屬性，大於等於難度就成功。擲出 20 是大成功（結果更好，攻擊傷害加倍），擲出 1 是失手（掌櫃說出倒楣的事）。",
    "Roll a d20 and add the relevant stat. Meet or beat the difficulty to succeed. A natural 20 is a great success (a better result, and attacks deal double damage). A natural 1 is a slip: the Innkeeper describes something unlucky.",
  )}</p>
<table><thead><tr><th>${t("難度", "Difficulty")}</th><th>${t("要擲到", "Roll at least")}</th></tr></thead><tbody>${dcRows}</tbody></table>
<h3>${t("四項屬性與數值", "Four stats and derived numbers")}</h3>
<p>${t(
    "筋骨（力氣與耐打）、身法（輕功與準頭）、內息（內力與悟性）、人面（交際與察言觀色）。每人四項加值剛好是 +3、+2、+1、+0。",
    "Might (strength and toughness), Agility (lightness skill and aim), Inner Qi (inner power and insight), Presence (charm and reading people). Every character has exactly one each of +3, +2, +1 and +0.",
  )}</p>
<p><b>${t("氣血", "Health")}</b> = ${TT.HP_BASE} + ${t("筋骨", "Might")} ×${TT.HP_PER_STAT}; <b>${t("內力", "Qi")}</b> = ${TT.QI_BASE} + ${t("內息", "Inner Qi")}; <b>${t("防", "Defense")}</b> = ${TT.DEF_BASE} + ${t("身法", "Agility")}.</p>
<h3>${t("打架", "Fighting")}</h3>
<ol class="steps"><li><b>${t("先後", "Order")}</b>${t("：每人擲 d20 加身法，高的先動，同分玩家先。之後每回合照這個順序。", ": everyone rolls d20 + Agility. Highest goes first, players win ties. Keep that order every round.")}</li><li><b>${t("你的回合", "Your turn")}</b>${t("：一次移動（走到眼前能到的地方）加一個動作。", ": one move (go anywhere nearby) plus one action.")}</li><li><b>${t("普通攻擊", "Basic attack")}</b>${t(`：擲 d20 加武器屬性，大於等於對方的防就命中，傷害是武器傷害（輕 ${w.輕}、中 ${w.中}、重 ${w.重}）。`, `: roll d20 + your weapon's stat. Meet or beat the target's Defense to hit. Damage is set by the weapon (light ${w.輕}, medium ${w.中}, heavy ${w.重}).`)}</li><li><b>${t("武學", "Martial arts")}</b>${t("：花內力使用，攻擊類的命中和傷害各加武學的「火候」，並帶特效。", ": spend Qi to use one. Attack arts add their Mastery to both the attack roll and the damage, and bring a special effect.")}</li><li><b>${t("調息", "Catch your breath")}</b>${t(`：用掉動作，回復 ${TT.BREATH_QI} 點內力。`, `: spend your action to regain ${TT.BREATH_QI} Qi.`)}</li></ol>
<h3>${t("倒地與搭救", "Going down and being rescued")}</h3>
<p>${t(
    `氣血歸零就倒地，不會死。隊友用一個動作靠近你，擲 d20 加人面或內息大於等於 ${TT.RESCUE_DC}，成功就讓你站起來（氣血回 3）。${TT.DOWN_ROUNDS} 回合內沒人救，你就被擄走或重傷退場，下一場戲再回來。`,
    `At 0 Health you go down, but you do not die. An ally spends an action to reach you and rolls d20 + Presence or Inner Qi against ${TT.RESCUE_DC}. On a success you stand up with 3 Health. If nobody saves you within ${TT.DOWN_ROUNDS} rounds, you are captured or badly hurt and sit out, returning next scene.`,
  )}</p>
<h3>${t("雜兵、頭目與過招", "Mooks, bosses and clashes")}</h3>
<ul><li><b>${t("雜兵", "Mooks")}</b>${t(`：防 ${TT.MOOK_DEF}，被命中就倒，不用算傷害；範圍武學對每個雜兵各擲一次。一票雜兵每回合合起來攻擊一次，傷害 2。`, `: Defense ${TT.MOOK_DEF}. One hit takes a mook down, no damage roll needed. Area arts roll once per mook. A group of mooks attacks together once per round for 2 damage.`)}</li><li><b>${t("頭目", "Boss")}</b>${t(`：氣血 ＝ 玩家人數 ×${TT.BOSS_HP_PER_PLAYER}，防 ${TT.BOSS_DEF}，命中加 ${TT.BOSS_ATK}，傷害 ${TT.BOSS_DMG}，每回合攻擊 ${TT.bossAttacks(3)} 次（兩人局 ${TT.bossAttacks(2)} 次），攻擊對象由掌櫃決定。`, `: Health = number of players ×${TT.BOSS_HP_PER_PLAYER}, Defense ${TT.BOSS_DEF}, +${TT.BOSS_ATK} to hit, ${TT.BOSS_DMG} damage, ${TT.bossAttacks(3)} attacks per round (${TT.bossAttacks(2)} in a two-player game). The Innkeeper picks the targets.`)}</li><li><b>${t("過招", "Clash")}</b>${t(`：兩人拚內力，各擲 d20 加內息，高的贏，輸的人失去 ${TT.CLASH_QI} 點內力。`, `: two fighters pit their inner power against each other. Both roll d20 + Inner Qi. The higher roll wins and the loser loses ${TT.CLASH_QI} Qi.`)}</li></ul>
<h3>${t("成長", "Growth")}</h3>
<p>${t(
    `每打完一場，每人選一個武學火候加 1（上限 ${TT.FIRE_MAX}），或讓絕技在下一場多一次。火候只加命中與傷害，不會改變武學的效果。`,
    `After each session, every player raises the Mastery of one martial art by 1 (maximum ${TT.FIRE_MAX}) or gains an extra use of their signature move next session. Mastery only adds to attack rolls and damage. It never changes what an art does.`,
  )}</p>
</section>`;
  const notes = `<h2>${t("掌櫃手冊", "Innkeeper's notes")}</h2>
<ul><li>${t("第一次當掌櫃，從下面挑一個開場，劇情由大家一起編。", "Running the game for the first time? Pick an opening below and let the story grow from there.")}<ul>${openings}</ul></li><li>${t("難度不要卡太死：大部分判定用「普通」，真的危險才用「困難」。", "Do not be stingy: use Normal for most checks and save Hard for real danger.")}</li><li>${t("人少的局別硬湊頭目，頭目氣血與攻擊次數看上面的規則自己調。", "With few players, scale the boss using the Health and attack numbers above rather than forcing a full-strength boss.")}</li><li>${t("想換個口味？換掉角色的牽掛，就是另一個故事。", "Want a different flavor? Swap a character's bond and you have a new story.")}</li></ul>
`;
  return { rules, scenario, notes };
}

/** 一頁江湖：網頁版（中文與英文）。數字與文字直接讀 ./tabletop.ts。 */
export function tabletopHtml(lang: TT.Lang): string {
  const p = tabletopParts(lang);
  const t = (zh: string, en: string) => (lang === "en" ? en : zh);
  const x = (v: TT.Tx) => esc(TT.tx(v, lang));
  const sg = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  const charCards = TT.CHARS.map((c) => {
    const stats = TT.STAT_KEYS.map((k) => `<span>${x(TT.STAT_LABEL[k])} <b>${sg(c.stats[k])}</b></span>`).join("");
    const skills = c.skills.map((k) => `<li><b>${x(k.name)}</b>${t("（火候 ", " (Mastery ")}${k.fire}${t("・內力 ", " · Qi ")}${k.cost}${t("）", ")")} ${x(k.text)}</li>`).join("");
    const title = lang === "en" ? `${x(c.name)} <small>${esc(c.name.zh)}・${x(TT.FACTION_LABEL[c.faction])} · ${x(TT.KIND_LABEL[c.kind])}</small>` : `${x(c.name)}<small>${x(TT.FACTION_LABEL[c.faction])}・${x(TT.KIND_LABEL[c.kind])}</small>`;
    return `<div class="ttc"><h3>${title}</h3><p class="note">${x(c.line)}</p>
<div class="ttstats">${stats}</div>
<p class="ttder"><span>${t("氣血", "Health")} <b>${TT.hpOf(c)}</b></span><span>${t("內力", "Qi")} <b>${TT.qiOf(c)}</b></span><span>${t("防", "Defense")} <b>${TT.defOf(c)}</b></span></p>
<p><b>${x(c.weapon.name)}</b>${t("：", ": ")}${x(TT.STAT_LABEL[c.weapon.stat])} ${sg(TT.atkOf(c))}${t(" 命中，傷害 ", " to hit, damage ")}${TT.WEAPON_DMG[c.weapon.dmg]}${t("（", " (")}${x(TT.WEAPON_LABEL[c.weapon.dmg])}${t("），", "), ")}${x(c.weapon.reach)}${t("。", ".")}</p>
<ul>${skills}<li><b>${t("絕技・", "Signature move: ")}${x(c.ult.name)}</b>${t("：", ": ")}${x(c.ult.text)}</li><li><b>${t(`${TT.FACTION_LABEL[c.faction].zh}特色`, `${TT.FACTION_LABEL[c.faction].en} trait`)}</b>${t("：", ": ")}${x(TT.FACTION_TRAIT[c.faction])}</li></ul>
<p class="note">${t("牽掛：", "Bond: ")}${x(c.hook)}</p></div>`;
  }).join("");
  const switcher = TT.LANGS.map((l) => (l.id === lang ? `<b>${l.label}</b>` : `<a href="${l.path}">${l.label}</a>`)).join(" ・ ");
  return `<p class="empty" lang="en">${switcher}</p>
<h1>${t("一頁江湖：武俠桌遊", "One-Page Jianghu: a wuxia tabletop game")}</h1>
<p class="note">${t(
    "一顆 20 面骰、紙和筆，2～5 人，一場 20～30 分鐘。輪流當「掌櫃」說故事，其他人各扮一名江湖人。純消遣用，不用登入，也不影響遊戲裡的任何伺服器。",
    "One twenty-sided die, paper and pencil, 2 to 5 players, 20 to 30 minutes a session. Take turns as the Innkeeper (the storyteller) while everyone else plays a wanderer of the jianghu. Just for fun: no login, and it has nothing to do with the game servers.",
  )}</p>
<p><button type="button" class="btn primary" onclick="window.print()">${t("列印規則與角色", "Print rules and characters")}</button><a class="btn" href="/assets/tabletop/tabletop-cards-${lang}.pdf" target="_blank" rel="noopener">${t("下載角色卡 PDF", "Download character cards (PDF)")}</a><a class="btn" href="/assets/tabletop/tabletop-scenario-${lang}.pdf" target="_blank" rel="noopener">${t("下載劇本 PDF", "Download scenario (PDF)")}</a><a class="btn" href="/games">${t("回小遊戲", "Back to mini-games")}</a></p>
<h2>${t("怎麼開始", "Getting started")}</h2>
<ol class="steps"><li><b>${t("選角色", "Pick a character")}</b>${t("：從下面五名預製角色挑一個，抄下氣血、內力、防。", ": choose one of the five characters below and note down Health, Qi and Defense.")}</li><li><b>${t("選掌櫃", "Pick an Innkeeper")}</b>${t("：一人當掌櫃，從「開場一幕」挑一個說給大家聽，之後負責演出敵人、決定難度。每場換人。", ": one player runs the story. Read out an opening scene, then play the enemies and set the difficulty. Swap the role every session.")}</li><li><b>${t("開始演", "Play")}</b>${t("：想做什麼就說，掌櫃覺得有風險就叫你擲骰。", ": say what you want to do. When the Innkeeper thinks it is risky, you roll.")}</li></ol>
${p.rules}
<h2>${t("五個預製角色", "Five ready-made characters")}</h2>
<p class="note">${t("五個角色各是一種兵種，門派、幫派、公家都有。人不夠五個就挑自己喜歡的，同一場不要重複。", "Each character is a different fighting style, and the Sect, the Gang and the Crown are all represented. With fewer than five players, just pick the ones you like, and avoid duplicates in the same session.")}</p>
<div class="ttgrid">${charCards}</div>
${p.scenario}
${p.notes}
<p class="note">${t('規則是初稿，歡迎玩完到<a href="/forum">討論區</a>回報哪裡不順。', 'These rules are a draft. After you play, tell us what felt off in the <a href="/forum">forum</a> (Chinese).')}</p>`;
}

