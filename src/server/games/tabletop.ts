// 一頁江湖：武俠桌遊（使用者 2026-12-05 提出）。放在第三人生平台的「小遊戲」，純消遣用，不屬於任何一個世界、不連帳號。
// 一顆 d20、紙筆就能玩，一場 20～30 分鐘；規則一頁、五個預製角色、一個單場劇本。數字與文字都在這裡，網頁（tabletop-pages.ts）與 PDF（tools/tabletop-pdf.ts）直接讀，改了兩邊一起變。
// 純資料與純函式，不碰 DOM。設計說明在核心專案 platform/GAMES.md。
// 角色用到《我是館主》的名詞（門派、幫派、公家、兵種、火候），但規則獨立，不需要玩過館主。

/** 語言：先做中文與英文（使用者 2026-12-05 定遊戲版本要多國語言）。所有給人看的字都放成 { zh, en }，之後加語言只要多一欄。 */
export type Lang = "zh" | "en";
export interface Tx { zh: string; en: string }
export const tx = (t: Tx, lang: Lang): string => t[lang];
export const LANGS: { id: Lang; label: string; path: string }[] = [
  { id: "zh", label: "中文", path: "/games/tabletop" },
  { id: "en", label: "English", path: "/games/tabletop/en" },
];

export const STAT_LABEL: Record<"筋骨" | "身法" | "內息" | "人面", Tx> = {
  筋骨: { zh: "筋骨", en: "Might" },
  身法: { zh: "身法", en: "Agility" },
  內息: { zh: "內息", en: "Inner Qi" },
  人面: { zh: "人面", en: "Presence" },
};
export const FACTION_LABEL: Record<"門派" | "幫派" | "公家", Tx> = {
  門派: { zh: "門派", en: "Sect" },
  幫派: { zh: "幫派", en: "Gang" },
  公家: { zh: "公家", en: "Crown" },
};
export const KIND_LABEL: Record<"硬功" | "兵器" | "暗器" | "輕功" | "機關", Tx> = {
  硬功: { zh: "硬功", en: "Iron Body" },
  兵器: { zh: "兵器", en: "Arms" },
  暗器: { zh: "暗器", en: "Hidden Weapons" },
  輕功: { zh: "輕功", en: "Lightfoot" },
  機關: { zh: "機關", en: "Mechanisms" },
};
export const WEAPON_LABEL: Record<"輕" | "中" | "重", Tx> = {
  輕: { zh: "輕", en: "light" },
  中: { zh: "中", en: "medium" },
  重: { zh: "重", en: "heavy" },
};

export const STAT_KEYS = ["筋骨", "身法", "內息", "人面"] as const;
export type StatKey = (typeof STAT_KEYS)[number];

/** 每名角色的四項屬性加值，一定是 +3、+2、+1、+0 各一個（測試會檢查）。 */
export const STAT_SET = [3, 2, 1, 0] as const;

/** 判定：d20 + 屬性 ≥ 難度。 */
export const DC: { name: Tx; dc: number }[] = [
  { name: { zh: "輕鬆", en: "Easy" }, dc: 8 },
  { name: { zh: "普通", en: "Normal" }, dc: 12 },
  { name: { zh: "困難", en: "Hard" }, dc: 15 },
  { name: { zh: "極難", en: "Extreme" }, dc: 18 },
];

/** 武器傷害：輕、中、重。 */
export const WEAPON_DMG = { 輕: 2, 中: 3, 重: 4 } as const;

export const HP_BASE = 10; // 氣血 = 10 + 筋骨×2
export const HP_PER_STAT = 2;
export const QI_BASE = 3; // 內力 = 3 + 內息
export const DEF_BASE = 10; // 防 = 10 + 身法
export const BREATH_QI = 2; // 調息一次回復的內力
export const DOWN_ROUNDS = 3; // 倒地後幾回合內要被搭救
export const RESCUE_DC = 12;
export const FIRE_MAX = 3; // 火候上限
export const BOSS_HP_PER_PLAYER = 16; // 頭目氣血 = 人數 × 16
export const BOSS_DEF = 13;
export const BOSS_ATK = 5;
export const BOSS_DMG = 5;
/** 頭目每回合攻擊幾次：2 人局 1 次，3 人以上 2 次（試算：2～5 人勝率約 91%、52%、81%、96%，打倒的人可以搭救）。 */
export const bossAttacks = (players: number): number => (players <= 2 ? 1 : 2);
export const MOOK_DEF = 10;
export const CLASH_QI = 2; // 過招輸的人失去的內力

export type Faction = "門派" | "幫派" | "公家";
export type TroopKind = "硬功" | "兵器" | "暗器" | "輕功" | "機關";

/** 陣營特色：一人一個，一句話（對應遊戲裡門派守、幫派搶、公家出征的味道）。 */
export const FACTION_TRAIT: Record<Faction, Tx> = {
  門派: { zh: "守得住：這回合你沒有移動，防 +1。", en: "Hold the line: if you did not move this turn, Defense +1." },
  幫派: { zh: "搶先手：每場戲你第一次攻擊，傷害 +2。", en: "First strike: your first attack each scene deals +2 damage." },
  公家: { zh: "有靠山：和一名同伴在相鄰格時，你的命中 +1。", en: "Backed up: while adjacent to an ally, your attack rolls get +1." },
};

export interface TTSkill {
  name: Tx;
  /** 火候 1～3：使用時命中與傷害各加這個數（火候只加數值，不改效果）。 */
  fire: number;
  /** 內力花費。 */
  cost: number;
  text: Tx;
}
export interface TTChar {
  key: string;
  name: Tx;
  faction: Faction;
  kind: TroopKind;
  line: Tx;
  stats: Record<StatKey, number>;
  weapon: { name: Tx; dmg: keyof typeof WEAPON_DMG; reach: Tx; stat: StatKey };
  skills: [TTSkill, TTSkill];
  ult: { name: Tx; text: Tx };
  hook: Tx;
}

const MELEE: Tx = { zh: "貼身", en: "adjacent" };
const RANGED: Tx = { zh: "遠程（看得到就打得到）", en: "ranged (anything you can see)" };

export const CHARS: TTChar[] = [
  {
    key: "lei", name: { zh: "雷鐵山", en: "Lei Tieshan" }, faction: "門派", kind: "硬功",
    line: { zh: "鐵衫門的大師兄，天塌下來先頂著。", en: "Senior disciple of the Iron Robe Sect. If the sky falls, he holds it up first." },
    stats: { 筋骨: 3, 身法: 0, 內息: 2, 人面: 1 },
    weapon: { name: { zh: "鐵拳", en: "Iron Fists" }, dmg: "重", reach: MELEE, stat: "筋骨" },
    skills: [
      { name: { zh: "金鐘罩", en: "Golden Bell Guard" }, fire: 2, cost: 1, text: { zh: "被命中時使用：這次傷害減 3（至少 1）。", en: "When you are hit: reduce that damage by 3 (minimum 1)." } },
      { name: { zh: "排山掌", en: "Mountain-Pushing Palm" }, fire: 1, cost: 1, text: { zh: "攻擊所有和你相鄰的敵人，各擲一次。", en: "Attack every enemy adjacent to you, rolling once for each." } },
    ],
    ult: { name: { zh: "一人當關", en: "One Man Holds the Pass" }, text: { zh: "每場一次：本回合所有敵人只能打你，而且你受到的傷害減半。", en: "Once per scene: this round every enemy can only target you, and you take half damage." } },
    hook: { zh: "師父臨終要你護著師弟妹，可他們誰也不聽你的。", en: "Your master's dying wish was that you protect your juniors, but none of them will listen to you." },
  },
  {
    key: "shen", name: { zh: "沈青槍", en: "Shen Qingqiang" }, faction: "公家", kind: "兵器",
    line: { zh: "縣衙最年輕的捕頭，一桿長槍比腰牌好使。", en: "The youngest constable in the county yamen. Her spear opens more doors than her badge." },
    stats: { 筋骨: 2, 身法: 3, 內息: 0, 人面: 1 },
    weapon: { name: { zh: "長槍", en: "Long Spear" }, dmg: "中", reach: { zh: "兩格內", en: "within 2 squares" }, stat: "身法" },
    skills: [
      { name: { zh: "回馬槍", en: "Turning Thrust" }, fire: 2, cost: 1, text: { zh: "有敵人貼近你時使用：立刻攻擊他一次，不占你的動作。", en: "When an enemy closes in on you: attack him at once. This does not cost your action." } },
      { name: { zh: "橫掃千軍", en: "Sweeping Arc" }, fire: 1, cost: 1, text: { zh: "攻擊兩個相鄰的敵人，各擲一次。", en: "Attack two adjacent enemies, rolling once for each." } },
    ],
    ult: { name: { zh: "官威", en: "Weight of Office" }, text: { zh: "每場一次：人面判定難度 12，成功就讓一個雜兵或路人乖乖投降。", en: "Once per scene: a Presence check against 12. On a success, one mook or bystander surrenders." } },
    hook: { zh: "上頭要你辦的案子，查到最後牽出了你的恩人。", en: "The case your superiors handed you leads, in the end, to your benefactor." },
  },
  {
    key: "liu", name: { zh: "柳七娘", en: "Liu Qiniang" }, faction: "幫派", kind: "暗器",
    line: { zh: "漕幫的賬房，算盤打得精，飛刀扔得更準。", en: "Bookkeeper of the Canal Gang. She counts well and throws knives even better." },
    stats: { 筋骨: 0, 身法: 3, 內息: 1, 人面: 2 },
    weapon: { name: { zh: "飛刀", en: "Throwing Knives" }, dmg: "輕", reach: RANGED, stat: "身法" },
    skills: [
      { name: { zh: "連珠鏢", en: "Chain of Darts" }, fire: 2, cost: 1, text: { zh: "這個動作攻擊兩次（可以是同一人）。", en: "This action makes two attacks (they may target the same enemy)." } },
      { name: { zh: "淬毒", en: "Poisoned Edge" }, fire: 1, cost: 1, text: { zh: "命中的敵人接下來兩回合所有判定 −2。", en: "A hit enemy takes −2 on all rolls for the next two rounds." } },
    ],
    ult: { name: { zh: "江湖規矩", en: "Rules of the River" }, text: { zh: "每場一次：在不被發現的情況下，順走一個人身上或桌上的小東西，自動成功。", en: "Once per scene: lift a small item from someone's person or table without being noticed. Automatic success." } },
    hook: { zh: "賬本上少了一筆錢，幫主要你查，而你知道是誰拿的。", en: "Money is missing from the ledger. The gang boss orders you to find the thief, and you already know who it is." },
  },
  {
    key: "yan", name: { zh: "燕無蹤", en: "Yan Wuzong" }, faction: "門派", kind: "輕功",
    line: { zh: "崑崙山下來的年輕劍客，腳不沾地，話也不多。", en: "A young swordsman down from Kunlun Mountain. His feet barely touch the ground, and he says little." },
    stats: { 筋骨: 1, 身法: 3, 內息: 2, 人面: 0 },
    weapon: { name: { zh: "輕劍", en: "Light Sword" }, dmg: "輕", reach: MELEE, stat: "身法" },
    skills: [
      { name: { zh: "踏雪無痕", en: "Snow-Treading Step" }, fire: 2, cost: 1, text: { zh: "被攻擊時使用：自動閃開這一擊。", en: "When you are attacked: automatically dodge that attack." } },
      { name: { zh: "燕子三抄水", en: "Swallow Skims the Water" }, fire: 1, cost: 1, text: { zh: "移動時不受牆、水、人擋，落地順手攻擊一次。", en: "Move ignoring walls, water and people in the way, then make one attack as you land." } },
    ],
    ult: { name: { zh: "天外飛仙", en: "Immortal from Beyond the Sky" }, text: { zh: "每場一次：一次必中的攻擊，傷害加倍。", en: "Once per scene: one attack that cannot miss and deals double damage." } },
    hook: { zh: "你下山是為了找一個人，你只記得他使的劍法和你一樣。", en: "You came down the mountain to find one man. All you remember is that he fights with your own sword style." },
  },
  {
    key: "mo", name: { zh: "墨小七", en: "Mo Xiaoqi" }, faction: "幫派", kind: "機關",
    line: { zh: "黑市最會修東西的工匠，什麼鎖都開得了。", en: "The best fixer in the black market. There is no lock she cannot open." },
    stats: { 筋骨: 0, 身法: 1, 內息: 3, 人面: 2 },
    weapon: { name: { zh: "機關弩", en: "Trick Crossbow" }, dmg: "中", reach: RANGED, stat: "內息" },
    skills: [
      { name: { zh: "連弩機關", en: "Repeater Trap" }, fire: 2, cost: 1, text: { zh: "放一座機關：接下來兩回合，經過的敵人受 2 + 火候點傷害。", en: "Set a trap: for the next two rounds, enemies passing through take 2 + Mastery damage." } },
      { name: { zh: "煙霧彈", en: "Smoke Bomb" }, fire: 1, cost: 1, text: { zh: "你身邊所有敵人下一回合命中 −2。", en: "All enemies near you take −2 on attack rolls next round." } },
    ],
    ult: { name: { zh: "萬機歸宗", en: "All Mechanisms Return to One" }, text: { zh: "每場一次：任何機關自動拆解或修好；戰鬥中改為放出機關傀儡，替全隊擋下兩次攻擊。", en: "Once per scene: automatically disarm or repair any mechanism. In a fight, instead deploy a puppet that absorbs two attacks for the whole party." } },
    hook: { zh: "你的機關圖被人偷走了，現在有人拿它做壞事。", en: "Your blueprints were stolen, and now someone is using them to do harm." },
  },
];

export const hpOf = (c: TTChar): number => HP_BASE + c.stats.筋骨 * HP_PER_STAT;
export const qiOf = (c: TTChar): number => QI_BASE + c.stats.內息;
export const defOf = (c: TTChar): number => DEF_BASE + c.stats.身法;
/** 普通攻擊的命中加值（武器對應的屬性）。 */
export const atkOf = (c: TTChar): number => c.stats[c.weapon.stat];
export const bossHp = (players: number): number => players * BOSS_HP_PER_PLAYER;

/** 開場一幕（給掌櫃用）。 */
export const OPENINGS: { name: Tx; text: Tx }[] = [
  { name: { zh: "客棧夜雨", en: "Rain at the Inn" }, text: { zh: "大雨夜，客棧裡的客人不是商旅，就是要殺人的。掌櫃是你們其中一個的舊識。", en: "A stormy night. Every guest at the inn is either a traveling merchant or someone here to kill. The innkeeper is an old acquaintance of one of you." } },
  { name: { zh: "渡口截鏢", en: "Ambush at the Ferry" }, text: { zh: "一支鏢車停在渡口，鏢師全倒了，車上的箱子卻沒被動過。有人在等你們來。", en: "An escort wagon sits at the ferry crossing. The guards are all down, yet the cargo chest is untouched. Someone is waiting for you to arrive." } },
  { name: { zh: "擂台之後", en: "After the Arena" }, text: { zh: "擂主在擂台上死了，兇手不在擂台上。每個人都有嫌疑，包括你們。", en: "The arena champion died in the ring, but the killer was never in it. Everyone is a suspect, including you." } },
];

/** 單場劇本「客棧夜雨」（使用者 2026-12-05 定要做）：一場約 25 分鐘，2～5 人。給掌櫃照著唸、照著演。 */
export interface Beat { name: Tx; mins: string; lines: Tx[] }
export interface Scenario {
  title: Tx;
  pitch: Tx;
  /** 掌櫃開場要唸的一段 */
  read: Tx;
  beats: Beat[];
  npcs: { name: Tx; text: Tx }[];
  boss: { name: Tx; line: Tx; moves: Tx[] };
  mookCount: (players: number) => number;
  endings: { name: Tx; text: Tx }[];
  tips: Tx[];
}

export const SCENARIO: Scenario = {
  title: { zh: "客棧夜雨", en: "Rain at the Inn" },
  pitch: {
    zh: "暴雨夜，望江客棧擠滿了避雨的人。鹽商胡萬金帶著一只上鎖的木匣，說有人要殺他。他說的是真的：殺手就坐在大堂裡。",
    en: "A stormy night, and the Wangjiang Inn is packed with people sheltering from the rain. Salt merchant Hu Wanjin carries a locked wooden box and says someone wants him dead. He is telling the truth: the killers are sitting in the common room.",
  },
  read: {
    zh: "雨從傍晚下到現在，江水漲過了渡口，今晚誰也走不了。望江客棧的大堂點著六盞油燈，爐子燒得很旺。你們各自找了個位子坐下，聽著屋頂的雨聲。角落裡，一個富態的男人把一只木匣緊緊抱在懷裡，眼睛一直往門口瞟。",
    en: "It has rained since dusk. The river has risen over the ferry landing and nobody is going anywhere tonight. The common room of the Wangjiang Inn is lit by six oil lamps and the stove burns hot. Each of you has found a seat and listens to the rain on the roof. In the corner a plump man hugs a wooden box to his chest, his eyes flicking toward the door.",
  },
  beats: [
    {
      name: { zh: "一、各說各話", en: "1. Everyone arrives" },
      mins: "5",
      lines: [
        { zh: "請每位玩家用一兩句話說：你為什麼在這間客棧？（可以用角色的「牽掛」當理由。）", en: "Ask each player for a sentence or two: why are you at this inn? (A character's Bond makes a good reason.)" },
        { zh: "察覺：身法或人面判定，難度 12。成功的人注意到三個客人衣服是濕的、靴子沾滿泥，卻說自己「住了兩天」。", en: "Notice: an Agility or Presence check, difficulty 12. A success notices that three guests are soaked and muddy, yet claim to have been staying here for two days." },
        { zh: "胡萬金看見你們佩著兵器，走過來低聲求你們：「今晚護我到天亮，我給你們每人五十兩。」", en: "Hu Wanjin sees your weapons and hurries over to beg in a low voice: \"Guard me until dawn and I will pay each of you fifty taels.\"" },
      ],
    },
    {
      name: { zh: "二、打探", en: "2. Digging around" },
      mins: "5～8",
      lines: [
        { zh: "老闆娘花姨知道全部，但她只賣消息：人面判定難度 12，或是請她一壺酒。她說三個客人是「黑水幫」的，領頭的人叫鬼手。", en: "Landlady Aunt Hua knows everything, but she only sells information: a Presence check at difficulty 12, or buy her a jug of wine. She says the three guests belong to the Black Water Gang, led by a man called Ghost Hand." },
        { zh: "問胡萬金：人面判定難度 12，他才肯說實話。木匣裡是一本賬冊，記著縣令和黑水幫私賣官鹽的每一筆。", en: "Press Hu Wanjin: a Presence check at difficulty 12 gets the truth. The box holds a ledger recording every sale in which the magistrate and the Black Water Gang smuggled government salt." },
        { zh: "開箱：機關鎖，身法或內息判定難度 15；墨小七用絕技自動成功。打不開也可以直接砸，但賬冊會被水泡爛一半。", en: "The box: a trick lock, an Agility or Inner Qi check at difficulty 15. Mo Xiaoqi's signature move opens it automatically. Smashing it works too, but half the ledger gets soaked and ruined." },
        { zh: "還沒問夠，殺手們就站起來了。進入下一幕。", en: "Before the players are done asking, the killers stand up. On to the next beat." },
      ],
    },
    {
      name: { zh: "三、動手", en: "3. Steel in the lamplight" },
      mins: "8～10",
      lines: [
        { zh: "鬼手拍桌站起，打手從後門衝進來，人數比玩家多一個。先攻照一般規則擲。", en: "Ghost Hand slams the table and stands. The thugs burst in through the back door, one more than there are players. Roll initiative as usual." },
        { zh: "場地：大堂有六盞油燈、幾張桌子、一道通往二樓的樓梯。踢翻油燈（身法判定難度 12）能讓相鄰的敵人各受 3 點傷害。把桌子推出去擋路，擋住一個格子。", en: "The room: six oil lamps, a few tables and a staircase to the upper floor. Kicking over a lamp (Agility check, difficulty 12) deals 3 damage to each adjacent enemy. A pushed table blocks one square." },
        { zh: "打手是雜兵（見下面的規則）；鬼手是頭目。胡萬金躲在桌子下，每回合有一個打手想去搶木匣，擋不住就被搶走。", en: "The thugs are mooks (see the rules). Ghost Hand is the boss. Hu Wanjin hides under a table. Each round one thug tries to grab the box, and if nobody stops him he gets it." },
        { zh: "鬼手氣血剩一半時，他想破窗帶著木匣逃跑，雨夜追逐：每個人用一個動作擲身法，難度 12，成功的人才追得上。", en: "When Ghost Hand drops to half Health he tries to escape through a window with the box. A chase in the rain: each player spends an action on an Agility check against 12, and only those who succeed keep up." },
      ],
    },
    {
      name: { zh: "四、天亮以後", en: "4. After dawn" },
      mins: "3～5",
      lines: [
        { zh: "雨停了。請玩家決定賬冊怎麼辦，掌櫃照下面的結局說完這個故事。", en: "The rain stops. Ask the players what to do with the ledger, then close the story with one of the endings below." },
        { zh: "照成長規則：每人選一個武學火候加 1，或讓絕技下一場多一次。", en: "Apply the growth rule: each player raises one martial art's Mastery by 1, or gains an extra use of their signature move next session." },
      ],
    },
  ],
  npcs: [
    { name: { zh: "胡萬金（鹽商）", en: "Hu Wanjin (salt merchant)" }, text: { zh: "怕死，會說謊，但付錢大方。氣血 6，防 10，不會戰鬥。", en: "Afraid to die and a liar, but pays well. Health 6, Defense 10, does not fight." } },
    { name: { zh: "花姨（老闆娘）", en: "Aunt Hua (landlady)" }, text: { zh: "見過太多江湖事，誰也不得罪。站在有錢的那邊，但也有底線：不准在她店裡死人。", en: "She has seen too much of the jianghu to offend anyone. She sides with whoever pays, but has one limit: nobody dies in her inn." } },
    { name: { zh: "黑水幫打手（雜兵）", en: "Black Water thugs (mooks)" }, text: { zh: "數量等於玩家人數加一。防 10，被命中就倒；一票打手合起來每回合攻擊一次，傷害 2。", en: "Number of players plus one. Defense 10, down on one hit. As a group they attack once per round for 2 damage." } },
  ],
  boss: {
    name: { zh: "鬼手（黑水幫香主）", en: "Ghost Hand (Black Water Gang captain)" },
    line: { zh: "瘦長的男人，雙手總是藏在袖子裡。說話很客氣，殺人也很客氣。", en: "A tall, thin man who keeps both hands in his sleeves. Polite when he talks, polite when he kills." },
    moves: [
      { zh: "鬼手抓：命中的人下一回合不能移動。", en: "Ghost Claw: a hit character cannot move next round." },
      { zh: "水煙遁：每場一次，退到暗處不被看見，下一次攻擊傷害 +2。", en: "Vanishing Mist: once per scene, slip into the shadows unseen, and his next attack deals +2 damage." },
    ],
  },
  mookCount: (players: number) => players + 1,
  endings: [
    { name: { zh: "交給官府", en: "Turn it over to the court" }, text: { zh: "賬冊送進州府，縣令被查辦。黑水幫記住了你們的臉。（公家角色在下一場有人情可用。）", en: "The ledger reaches the prefecture and the magistrate is investigated. The Black Water Gang remembers your faces. (A Crown character has a favor to call in next session.)" } },
    { name: { zh: "拿去換錢", en: "Sell it" }, text: { zh: "賬冊賣給出價最高的人，每人多了一百兩，也多了一個想滅口的買家。", en: "Sell the ledger to the highest bidder. Everyone gets a hundred taels richer, and gains a buyer who would rather leave no witnesses." } },
    { name: { zh: "燒掉", en: "Burn it" }, text: { zh: "賬冊燒成灰，胡萬金再也沒有理由被追殺，但縣令繼續當他的縣令。", en: "The ledger burns to ash. Hu Wanjin is no longer worth hunting, but the magistrate remains the magistrate." } },
  ],
  tips: [
    { zh: "玩家想做的事只要合理，就先讓他們做，有風險才擲骰。", en: "If a player's idea is reasonable, let it happen first, and ask for a roll only when there is risk." },
    { zh: "卡住就讓花姨多說一句，或讓胡萬金做一件蠢事。", en: "If the group stalls, let Aunt Hua say one more thing, or have Hu Wanjin do something foolish." },
    { zh: "只有兩個人玩：打手 3 個，鬼手每回合攻擊 1 次（規則已自動調整）。", en: "With only two players: three thugs, and Ghost Hand attacks once per round (the boss rule already adjusts for this)." },
  ],
};
