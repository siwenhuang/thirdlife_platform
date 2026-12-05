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
