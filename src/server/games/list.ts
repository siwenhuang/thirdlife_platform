// 小遊戲清單（資料化：之後加第二款，只要在這裡多一筆）。小遊戲是放在平台上、讓人消遣用的，不屬於任何一個世界。
export interface MiniGame {
  id: string;
  name: { zh: string; en: string };
  desc: { zh: string; en: string };
  /** 標籤，例如「2～5 人」 */
  tags: { zh: string; en: string }[];
  /** 各語言的網址 */
  href: { zh: string; en?: string };
  action?: string;
  preview?: { href: string; label: string };
}

export const MINI_GAMES: MiniGame[] = [
  {
    id: "baseball",
    name: { zh: "三人上場", en: "Diamond Duel" },
    desc: {
      zh: "練出專屬必殺球與打者技能，邀好友 3 對 3 輪流投打。觸身球一出，六人衝進球場即時亂鬥！也能玩五球打擊賽、單人練習和同機對戰。",
      en: "Train your signature pitch and batting skills for online 3v3. A hit by pitch starts a six-player brawl. Also includes five-pitch team play, solo practice and local duels.",
    },
    tags: [
      { zh: "棒球試玩版", en: "Baseball demo" },
      { zh: "單人／同機雙人／連線組隊", en: "Solo, local or online teams" },
      { zh: "繁體中文", en: "Traditional Chinese" },
    ],
    href: { zh: "/games/baseball" },
    action: "開始試玩",
    preview: { href: "/games/baseball/preview", label: "3 對 3 動畫預覽" },
  },
  {
    id: "basketball",
    name: { zh: "天台鬥牛", en: "Rooftop 3×3" },
    desc: {
      zh: "每人操控一名球員，抓準時機出手或蓋火鍋。開房後把六位數房號傳給朋友，人沒到齊也能用電腦球員補位。",
      en: "Control one player in a half-court match. Share a six-digit room code with friends or fill empty spots with bots.",
    },
    tags: [
      { zh: "籃球", en: "Basketball" },
      { zh: "1～6 人連線", en: "1–6 online players" },
      { zh: "免安裝", en: "Browser" },
    ],
    href: { zh: "/games/basketball" },
    action: "開始對戰",
  },
  {
    id: "tabletop",
    name: { zh: "一頁江湖", en: "One-Page Jianghu" },
    desc: {
      zh: "一顆骰子、紙筆就能玩的武俠桌遊：一頁規則加五個預製角色，找朋友輪流當掌櫃說故事。附單場劇本，可列印與下載 PDF。",
      en: "A wuxia tabletop game you can play with one die, pencil and paper: a one-page rule sheet, five ready-made characters and a one-shot scenario. Printable, with PDF downloads.",
    },
    tags: [
      { zh: "桌遊", en: "Tabletop" },
      { zh: "2～5 人", en: "2 to 5 players" },
      { zh: "一場 20～30 分鐘", en: "20 to 30 minutes" },
      { zh: "中文／English", en: "中文 / English" },
    ],
    href: { zh: "/games/tabletop", en: "/games/tabletop/en" },
  },
];
