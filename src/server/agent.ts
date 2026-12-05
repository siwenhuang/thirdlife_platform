// AI 代理可以用的操作（GET /api/agent/help 回傳這張表，讓 AI 自己讀）。
// 呼叫方式：/api/agent/<op>，標頭 x-agent-key（金鑰，Secret Manager 的 thirdlife-agent）、x-agent-name（AI 的名字，寫進系統紀錄）。
// 金鑰等同後台權限；每一次呼叫（含查詢）都寫進系統紀錄（後台「系統紀錄」、GET logs）。說明文件在核心 platform/AGENT_API.md。
export interface AgentOp {
  method: "GET" | "POST";
  op: string;
  args: string;
  does: string;
}

export const AGENT_OPS: AgentOp[] = [
  { method: "GET", op: "help", args: "", does: "這張表、遊戲標籤、各社群平台是直接發（api）還是複製模式（copy）、AI 發文用的帳號" },
  { method: "GET", op: "overview", args: "", does: "後台總覽：帳號（最多 200）、看板、作品與章節、最近發言" },
  { method: "GET", op: "accounts", args: "q", does: "找帳號（暱稱、Email、uid 含 q）" },
  { method: "GET", op: "boards", args: "", does: "看板列表（含隱藏的）" },
  { method: "GET", op: "threads", args: "board, tag, p", does: "某看板的主題（可篩遊戲標籤）；不給 board 是全站最新" },
  { method: "GET", op: "thread", args: "id", does: "一篇主題的全部回覆，和發到社群的紀錄" },
  { method: "POST", op: "forum-thread", args: "board, title, body, tag", does: "用 AGENT_AS 的帳號發新主題；針對某遊戲要帶 tag（help 列出代號）" },
  { method: "POST", op: "forum-reply", args: "thread, body", does: "用 AGENT_AS 的帳號回覆" },
  { method: "POST", op: "thread", args: "id, pinned?, locked?, deleted?, tag?", does: "置頂、鎖定、刪除整篇、改標籤" },
  { method: "POST", op: "post-delete", args: "id", does: "刪一則發言" },
  { method: "POST", op: "board", args: "id?, name, descr, sort, hidden", does: "新增或修改看板" },
  { method: "POST", op: "mute", args: "uid, days (null＝永久), reason", does: "禁言" },
  { method: "POST", op: "unmute", args: "uid", does: "解除禁言" },
  { method: "POST", op: "ban", args: "uid, banned, reason", does: "停用或恢復帳號" },
  { method: "POST", op: "import-guanzhu", args: "", does: "把館主玩家搬進平台帳號" },
  { method: "GET", op: "novel-list", args: "work", does: "一部作品的章節（含草稿）" },
  { method: "GET", op: "chapter", args: "work, no", does: "一章的原稿" },
  { method: "POST", op: "work", args: "slug, title?, author?, intro?, sort?, published?", does: "新增或修改作品" },
  { method: "POST", op: "chapter", args: "work, src（整章原稿）或 no+title+body, publish?", does: "新增或覆蓋一章" },
  { method: "POST", op: "publish", args: "work, nos, published", does: "公開或下架章節" },
  { method: "POST", op: "chapter-delete", args: "work, no", does: "刪一章" },
  { method: "GET", op: "social-list", args: "", does: "社群發文：各平台模式、最近的主題、發過的紀錄" },
  { method: "GET", op: "social", args: "thread", does: "一篇主題轉好的 FB 文字、Threads 拆好的幾則、IG 說明文字與文字卡內容" },
  { method: "POST", op: "social-image", args: "data（JPEG base64，4 MB 內）", does: "上傳 IG 用的圖，回 id 與公開網址" },
  { method: "POST", op: "social-send", args: "thread, channel (fb|threads|ig), mode (api|draft|copy), message?, parts?, image? 或 imageUrl?", does: "發到社群；不給文字就用 social 轉好的。draft 只有 FB（粉專草稿）。IG 一定要有圖" },
  { method: "GET", op: "logs", args: "via (web|admin|agent|script), q, before, limit", does: "系統紀錄（新的在前）" },
];
