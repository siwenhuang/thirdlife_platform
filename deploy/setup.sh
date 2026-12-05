#!/usr/bin/env bash
# 第一次部署前跑一次：建立小說送稿金鑰（Secret Manager），讓 Cloud Run 讀得到。
set -euo pipefail
PROJECT=vietgo-184001
SA=mkt-run@vietgo-184001.iam.gserviceaccount.com

if gcloud secrets describe thirdlife-novel --project "$PROJECT" >/dev/null 2>&1; then
  echo "小說金鑰 thirdlife-novel 已經有了，不重建。"
else
  openssl rand -hex 24 | tr -d '\n' | gcloud secrets create thirdlife-novel --project "$PROJECT" --replication-policy automatic --data-file=-
  echo "已建立小說金鑰 thirdlife-novel"
fi
gcloud secrets add-iam-policy-binding thirdlife-novel --project "$PROJECT" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
echo "已讓 $SA 讀小說金鑰。"
echo
echo "送稿時要用的金鑰（給 tools/novel_send.py 的 TL_NOVEL_KEY）："
echo "  export TL_NOVEL_KEY=\$(gcloud secrets versions access latest --secret thirdlife-novel --project $PROJECT)"

# AI 代理金鑰（核心 platform/AGENT_API.md）：AI 用它直接操作平台資料，每一次呼叫都寫進系統紀錄
if gcloud secrets describe thirdlife-agent --project "$PROJECT" >/dev/null 2>&1; then
  echo "AI 代理金鑰 thirdlife-agent 已經有了，不重建。"
else
  openssl rand -hex 32 | tr -d '\n' | gcloud secrets create thirdlife-agent --project "$PROJECT" --replication-policy automatic --data-file=-
  echo "已建立 AI 代理金鑰 thirdlife-agent"
fi
gcloud secrets add-iam-policy-binding thirdlife-agent --project "$PROJECT" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
echo "AI 代理要用的金鑰（放在 AI 的環境變數 TL_AGENT_KEY，標頭 x-agent-key）："
echo "  export TL_AGENT_KEY=\$(gcloud secrets versions access latest --secret thirdlife-agent --project $PROJECT)"

# ── 產圖（核心 platform/IMAGE_GEN.md）：放圖的 bucket、Vertex AI、Cloud Tasks 佇列、Claude 金鑰 ──
REGION=asia-east1
BUCKET="${IMG_BUCKET:-thirdlife-images}"
QUEUE="${IMG_QUEUE:-thirdlife-img}"
gcloud services enable aiplatform.googleapis.com cloudtasks.googleapis.com storage.googleapis.com --project "$PROJECT" >/dev/null
echo "已開啟 Vertex AI、Cloud Tasks、Cloud Storage。"

if gcloud storage buckets describe "gs://$BUCKET" --project "$PROJECT" >/dev/null 2>&1; then
  echo "bucket $BUCKET 已經有了。"
else
  gcloud storage buckets create "gs://$BUCKET" --project "$PROJECT" --location "$REGION" --uniform-bucket-level-access --public-access-prevention >/dev/null
  echo "已建立私人 bucket $BUCKET（圖只從平台後台和 AI 代理 API 拿，不公開）。"
fi
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$SA" --role roles/storage.objectAdmin >/dev/null
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$SA" --role roles/aiplatform.user --condition None >/dev/null
echo "已讓 $SA 讀寫 bucket、呼叫 Vertex AI。"

if gcloud tasks queues describe "$QUEUE" --location "$REGION" --project "$PROJECT" >/dev/null 2>&1; then
  echo "佇列 $QUEUE 已經有了。"
else
  # 同時最多 4 張在產（Gemini 的速率限制），失敗最多試 5 次
  gcloud tasks queues create "$QUEUE" --location "$REGION" --project "$PROJECT" --max-concurrent-dispatches 4 --max-dispatches-per-second 2 --max-attempts 5 --min-backoff 15s --max-backoff 300s >/dev/null
  echo "已建立 Cloud Tasks 佇列 $QUEUE。"
fi
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$SA" --role roles/cloudtasks.enqueuer --condition None >/dev/null
# 排工作時要以 $SA 的身分簽 OIDC 權杖給回呼用
gcloud iam service-accounts add-iam-policy-binding "$SA" --project "$PROJECT" --member "serviceAccount:$SA" --role roles/iam.serviceAccountUser >/dev/null
echo "已讓 $SA 排產圖工作。"

# Claude（Anthropic Console 的 API 金鑰）：審圖與起草用。金鑰只進 Secret Manager，不寫進任何檔案
if gcloud secrets describe thirdlife-anthropic --project "$PROJECT" >/dev/null 2>&1; then
  echo "Claude 金鑰 thirdlife-anthropic 已經有了，不重建（要換：gcloud secrets versions add thirdlife-anthropic --data-file=-）。"
else
  read -rsp "貼上 Anthropic Console 的 API 金鑰（sk-ant- 開頭，畫面不會顯示；直接按 Enter 跳過）：" ANTHROPIC_KEY; echo
  if [ -n "$ANTHROPIC_KEY" ]; then
    printf '%s' "$ANTHROPIC_KEY" | gcloud secrets create thirdlife-anthropic --project "$PROJECT" --replication-policy automatic --data-file=- >/dev/null
    unset ANTHROPIC_KEY
    echo "已建立 Claude 金鑰 thirdlife-anthropic"
  else
    echo "跳過：沒有 Claude 金鑰時照樣能產圖，只是不會審圖、不能起草。"
  fi
fi
if gcloud secrets describe thirdlife-anthropic --project "$PROJECT" >/dev/null 2>&1; then
  gcloud secrets add-iam-policy-binding thirdlife-anthropic --project "$PROJECT" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
  echo "已讓 $SA 讀 Claude 金鑰。"
fi
echo "產圖設定完成。接著跑 ./deploy/deploy.sh。"
