#!/usr/bin/env bash
# 部署平台到 Cloud Run（和館主同一個 GCP 專案、同一個資料庫）。
# 用法：./deploy/deploy.sh（要多加後台帳號：ADMIN_EMAILS=a@gmail.com,b@gmail.com ./deploy/deploy.sh）
# 第一次部署前先跑一次 ./deploy/setup.sh（建小說金鑰、開權限）。
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=vietgo-184001
REGION=asia-east1
SERVICE=thirdlife-platform
SQL=vietgo-184001:asia-east1:quickpaytest       # 館主的 Cloud SQL（資料表用 tl_ 開頭，不碰館主的 mkt_）
SA=mkt-run@vietgo-184001.iam.gserviceaccount.com # 館主的執行身分，已經能讀資料庫連線字串
FIREBASE_PROJECT_ID=wulinsurvivor                 # 大俠的 Firebase（登入）
FIREBASE_API_KEY=AIzaSyDM_4oMWA3Gho9cbRoM_vmC8yJZOi1u0-4 # 公開的設定值，不是密碼
# GA4：平台自己的 Google 代碼 GTM-NMBLFC4M（2026-12-05 使用者建立）

ADMIN_EMAILS="${ADMIN_EMAILS:-siwen@quickpay.com.tw,siwen0205@gmail.com}" # 後台帳號

SECRETS="DATABASE_URL=mkt-db:latest" # 環境變數用 | 分隔（Email 裡有 @，不能拿 @ 當分隔）
if gcloud secrets describe thirdlife-novel --project "$PROJECT" >/dev/null 2>&1; then
  SECRETS="$SECRETS,NOVEL_API_KEY=thirdlife-novel:latest"
fi

if gcloud secrets describe thirdlife-grant-guanzhu --project "$PROJECT" >/dev/null 2>&1; then
  SECRETS="$SECRETS,GUANZHU_GRANT_KEY=thirdlife-grant-guanzhu:latest" # 先跑 ./deploy/grant-key.sh 產生
fi

gcloud run deploy "$SERVICE" --source . \
  --project "$PROJECT" --region "$REGION" --allow-unauthenticated \
  --service-account "$SA" \
  --add-cloudsql-instances "$SQL" \
  --set-secrets "$SECRETS" \
  --set-env-vars "^|^FIREBASE_PROJECT_ID=${FIREBASE_PROJECT_ID}|FIREBASE_API_KEY=${FIREBASE_API_KEY}|ADMIN_EMAILS=${ADMIN_EMAILS}|SITE_ORIGIN=https://thirdlifegame.app|GA_ID=${GA_ID:-GTM-NMBLFC4M}"
