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
  { method: "POST", op: "social-image", args: "data（JPEG base64，4 MB 內）", does: "上傳社群用的圖（IG、FB、Threads 都能帶），回 id 與公開網址" },
  { method: "POST", op: "social-send", args: "thread, channel (fb|threads|ig), mode (api|draft|copy), message?, parts?, image? 或 imageUrl?, replyTo?（Threads：第一則回覆這則串文的編號，補發中途失敗的後半段）", does: "發到社群；不給文字就用 social 轉好的。draft 只有 FB（粉專草稿，不帶圖）。IG 一定要有圖；FB、Threads 帶圖是選擇性的（FB 發成相片貼文、連結補在文字最後；Threads 圖放第一則）" },
  { method: "GET", op: "img-status", args: "", does: "產圖：能不能產圖、能不能用 Claude 審圖與起草、各專案的風格說明" },
  { method: "GET", op: "img-batches", args: "project?", does: "產圖批次列表（各組狀態的數量、Claude 花費）" },
  { method: "GET", op: "img-batch", args: "id", does: "一批的每一組與每張圖：狀態、AI 分數與意見、AI 首選、選圖、圖檔網址（url.full、url.thumb）" },
  { method: "GET", op: "img-file", args: "id, size? (full|thumb)", does: "下載一張圖（原圖或縮圖）" },
  { method: "GET", op: "img-decisions", args: "id", does: "選圖紀錄，格式同 ai-image-studio 的 decisions.json" },
  { method: "GET", op: "img-refs", args: "project", does: "這個專案上傳過的參考圖" },
  { method: "POST", op: "img-ref", args: "project, path（照 repo 的相對路徑，如 art/raw/style_base.png）, data（base64，8 MB 內）", does: "上傳參考圖；批次檔的 refs 寫同一個路徑就會用到。out:<批號>/<檔名> 可以指之前產過的圖" },
  { method: "POST", op: "img-batch", args: "spec（jobs.json 同格式）, review?, autoPick?, maxRounds?（預設 2）", does: "送出一批產圖；review 預設 Claude 審圖，autoPick=true 讓 AI 直接選用首選，全部不合格時 AI 改寫 prompt 重產最多 maxRounds 輪" },
  { method: "POST", op: "img-pick", args: "batch, picks: [{file 或 item, decision (approve|reject|''), note}] 或 acceptAi: true（jobs? 限定組）", does: "選圖；AI 看過圖可以直接選，或一次採用 Claude 審圖的首選" },
  { method: "POST", op: "img-retry", args: "batch, job, prompt?, n?", does: "重產一組（新的一輪），可以換 prompt" },
  { method: "POST", op: "img-flags", args: "batch, autoPick?, review?", does: "改一批的設定（之後審完的組直接選用 AI 首選等）" },
  { method: "POST", op: "img-draft", args: "project, brief, n?, aspect_ratio?, batch?", does: "Claude 照專案風格說明起草批次檔（不送出，回 spec）" },
  { method: "GET", op: "img-ledger", args: "month?（YYYY-MM，台灣時間，預設本月）, project?, format? (csv)", does: "產圖記帳：Gemini 產圖（估計值）、Claude 審圖與起草的花費，依專案、模型、種類、日期、批次加總與明細" },
  { method: "POST", op: "img-style", args: "project, guide, defaults? {aspect_ratio, image_size, n, refs}", does: "設定專案的風格說明（起草時 Claude 照做）與預設值" },
  { method: "GET", op: "logs", args: "via (web|admin|agent|script), q, before, limit", does: "系統紀錄（新的在前）" },
];
