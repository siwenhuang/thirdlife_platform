#!/usr/bin/env bash
# 部署平台到 Cloud Run（和館主同一個 GCP 專案、同一個資料庫）。
# 手動上版（Actions 額度滿了也能用）：本機或 Cloud Shell 跑 ./deploy/deploy.sh；自動上版會多給 IMAGE。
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
# AI 代理金鑰（核心 platform/AGENT_API.md）與社群直接發文的權杖（platform/SOCIAL.md）：有建 secret 才帶，沒建的平台是複製模式
for pair in ANTHROPIC_API_KEY=thirdlife-anthropic AGENT_API_KEY=thirdlife-agent FB_PAGE_TOKEN=thirdlife-fb-token THREADS_TOKEN=thirdlife-threads-token IG_TOKEN=thirdlife-ig-token; do
  if gcloud secrets describe "${pair#*=}" --project "$PROJECT" >/dev/null 2>&1; then
    SECRETS="$SECRETS,${pair%%=*}=${pair#*=}:latest"
  fi
done
AGENT_AS="${AGENT_AS:-siwen0205@gmail.com}" # AI 代理在討論區發文用的平台帳號
# 帳號編號不是密碼，放環境變數：FB 粉專、Threads 使用者、IG 商業帳號（沒給就是空的＝複製模式）
# 沒給的就不動（自動上版不會帶這些變數，不能把雲端上已經設好的洗成空的）
SOCIAL_IDS=""
for kv in RPG_PLAY_PUBLIC_KEY FB_PAGE_ID THREADS_USER_ID IG_USER_ID; do
  if [ -n "${!kv:-}" ]; then SOCIAL_IDS="${SOCIAL_IDS}|${kv}=${!kv}"; fi
done

# 產圖（核心 platform/IMAGE_GEN.md）：先跑 ./deploy/setup.sh 建 bucket、佇列、權限；bucket 不存在就不開產圖
IMG_BUCKET="${IMG_BUCKET:-thirdlife-images}"
IMG_ENV=""
if gcloud storage buckets describe "gs://$IMG_BUCKET" --project "$PROJECT" >/dev/null 2>&1; then
  IMG_ENV="|IMG_BUCKET=${IMG_BUCKET}|IMG_QUEUE=${IMG_QUEUE:-thirdlife-img}|IMG_QUEUE_LOCATION=${REGION}|IMG_TASK_SA=${SA}|GCP_PROJECT=${PROJECT}|IMG_MODEL=${IMG_MODEL:-gemini-3.1-flash-image}"
fi

# 遊戲開通金鑰（核心 platform/GAMES_ACCESS.md）：有建 secret 才帶，沒建的遊戲放行時會回「還沒設定開通金鑰」
if gcloud secrets describe thirdlife-grant-guanzhu --project "$PROJECT" >/dev/null 2>&1; then
  SECRETS="$SECRETS,GUANZHU_GRANT_KEY=thirdlife-grant-guanzhu:latest" # 先跑 ./deploy/grant-key.sh 產生
fi
# 刀劍神遊：金鑰由刀劍神遊那邊建好（secret 名稱 sao-grant-key），平台的執行身分 $SA 要有 secretAccessor 權限
if gcloud secrets describe sao-grant-key --project "$PROJECT" >/dev/null 2>&1; then
  SECRETS="$SECRETS,SAO_GRANT_KEY=sao-grant-key:latest"
fi

# 自動上版（.github/workflows/deploy.yml）會先建好映像再給 IMAGE；本機沒給就讓 Cloud Build 從原始碼建
if [ -n "${IMAGE:-}" ]; then SRC=(--image "$IMAGE"); else SRC=(--source .); fi

gcloud run deploy "$SERVICE" "${SRC[@]}" \
  --project "$PROJECT" --region "$REGION" --allow-unauthenticated \
  --service-account "$SA" \
  --memory 1Gi --timeout 600 \
  --add-cloudsql-instances "$SQL" \
  --set-secrets "$SECRETS" \
  --update-env-vars "^|^FIREBASE_PROJECT_ID=${FIREBASE_PROJECT_ID}|FIREBASE_API_KEY=${FIREBASE_API_KEY}|ADMIN_EMAILS=${ADMIN_EMAILS}|SITE_ORIGIN=https://thirdlifegame.app|GA_ID=${GA_ID:-GTM-NMBLFC4M}|AGENT_AS=${AGENT_AS}${SOCIAL_IDS}${IMG_ENV}"
