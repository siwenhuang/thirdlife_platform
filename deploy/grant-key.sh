#!/usr/bin/env bash
# 產生「平台 ⇄ 遊戲」的開通金鑰，存進 Secret Manager，並讓兩邊的 Cloud Run 讀到。
# 在 Cloud Shell 或本機（已 gcloud auth login）執行；重跑不會換金鑰，要換金鑰加 ROTATE=1。
# 用法：./deploy/grant-key.sh            （預設處理《我是館主》）
#       ROTATE=1 ./deploy/grant-key.sh   （換一把新的）
# 做完後：平台 ./deploy/deploy.sh；館主照它自己的部署流程（它讀環境變數 PLATFORM_GRANT_KEY）。
set -euo pipefail
PROJECT=vietgo-184001
REGION=asia-east1
SECRET=thirdlife-grant-guanzhu          # 平台用 GUANZHU_GRANT_KEY、館主用 PLATFORM_GRANT_KEY，同一把
PLATFORM_SERVICE=thirdlife-platform
GAME_SERVICE=mkt                        # 館主的 Cloud Run 服務名稱（若不同，GAME_SERVICE=xxx 覆寫）
GAME_SERVICE="${GAME_SERVICE_OVERRIDE:-$GAME_SERVICE}"
SA=mkt-run@vietgo-184001.iam.gserviceaccount.com

if gcloud secrets describe "$SECRET" --project "$PROJECT" >/dev/null 2>&1; then
  if [ "${ROTATE:-}" = "1" ]; then
    openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add "$SECRET" --project "$PROJECT" --data-file=- >/dev/null
    echo "已換新金鑰（新版本）。"
  else
    echo "金鑰 $SECRET 已經有了，不重建（要換加 ROTATE=1）。"
  fi
else
  openssl rand -hex 32 | tr -d '\n' | gcloud secrets create "$SECRET" --project "$PROJECT" --replication-policy automatic --data-file=- >/dev/null
  echo "已建立金鑰 $SECRET"
fi
gcloud secrets add-iam-policy-binding "$SECRET" --project "$PROJECT" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
echo "已讓 $SA 讀這把金鑰。"

# 直接把金鑰掛到兩個已存在的服務（不重新部署程式，會產生新的 revision）
if gcloud run services describe "$PLATFORM_SERVICE" --project "$PROJECT" --region "$REGION" >/dev/null 2>&1; then
  gcloud run services update "$PLATFORM_SERVICE" --project "$PROJECT" --region "$REGION" --update-secrets "GUANZHU_GRANT_KEY=$SECRET:latest" >/dev/null
  echo "平台已掛上 GUANZHU_GRANT_KEY。"
else
  echo "找不到 Cloud Run 服務 $PLATFORM_SERVICE，略過（部署時 deploy.sh 會掛）。"
fi
if gcloud run services describe "$GAME_SERVICE" --project "$PROJECT" --region "$REGION" >/dev/null 2>&1; then
  gcloud run services update "$GAME_SERVICE" --project "$PROJECT" --region "$REGION" --update-secrets "PLATFORM_GRANT_KEY=$SECRET:latest" >/dev/null
  echo "館主 ($GAME_SERVICE) 已掛上 PLATFORM_GRANT_KEY。"
else
  echo "找不到館主的 Cloud Run 服務 $GAME_SERVICE，略過；請用 GAME_SERVICE_OVERRIDE=正確名稱 再跑一次。"
fi
echo
echo "完成。注意：之後各自部署時要保留這個設定（平台 deploy.sh 已自動加；館主的部署要有 PLATFORM_GRANT_KEY=$SECRET:latest）。"
