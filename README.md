# thirdlife_platform

第三人生平台（主世界）的主程式：官網，之後加上帳號中心、後台、討論區、交易所、紀念碑。

規格、交接、進度都寫在核心 `siwenhuang/thirdlife_core` 的 `platform/`。

## 本機執行

```
npm start        # http://localhost:8080
```

## 宣傳圖

```
pip install playwright
npm run promo    # tools/promo/promo.html → site/assets/promo/*.png
```

## 部署（Cloud Run）

```
gcloud run deploy thirdlife-platform --source . --region asia-east1 --project vietgo-184001 --allow-unauthenticated
```

網址 `https://thirdlifegame.app`，完整流程見核心 `platform/DEPLOY.md`。

```
```
