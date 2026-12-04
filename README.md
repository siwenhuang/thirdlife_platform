# thirdlife_platform

第三人生平台（主世界）的主程式：官網、帳號（Google 登入即註冊）、討論區、原著小說、設定集，以及給各世界拉帳號層資料的 API。

規格、交接、進度都寫在核心 `siwenhuang/thirdlife_core` 的 `platform/`。

## 結構

| 路徑 | 內容 |
|---|---|
| `src/server/` | 伺服器（Node、TypeScript）：`http.ts` 路由、`store.ts` 資料表（`tl_` 開頭，和館主同一個資料庫）、`pages.ts` 頁面、`rules.ts` 規則、`auth.ts` 登入 |
| `src/client/` | 瀏覽器腳本：`account.ts`（登入、暱稱）、`forum.ts`（發文回覆按讚）、`admin.ts`（後台） |
| `content/home.html` | 首頁內容 |
| `content/lore/*.md` | 設定集（開頭 `---` 寫 title、order、summary） |
| `site/assets/` | 樣式、圖示、宣傳圖 |
| `tools/novel_send.py` | 小說送稿腳本 |
| `tools/promo/` | 宣傳圖版面與輸出 |
| `deploy/` | Cloud Run 部署腳本 |

## 本機執行

```
npm install
npm test
npm run dev      # http://localhost:8080，開發模式：資料在記憶體、登入輸入代號、代號 dev 是管理員
```

## 部署（Cloud Run）

```
./deploy/setup.sh                                  # 第一次：建小說金鑰
ADMIN_EMAILS=你的Gmail ./deploy/deploy.sh
```

網址 `https://thirdlifegame.app`，完整流程見核心 `platform/DEPLOY.md`。

## 小說送稿

```
export TL_NOVEL_KEY=$(gcloud secrets versions access latest --secret thirdlife-novel --project vietgo-184001)
python3 tools/novel_send.py work sword --title 劍是拿來擋的 --published
python3 tools/novel_send.py send sword ../thirdlife_core/novel/vol1/ch0*.md
python3 tools/novel_send.py publish sword 1-8
```
