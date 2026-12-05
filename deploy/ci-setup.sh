#!/usr/bin/env bash
# 讓平台 repo 的 GitHub Actions 能用部署帳號上版（在 Cloud Shell 或本機執行一次；重跑不會壞）。
# 館主的 Workload Identity 原本只認 siwenhuang/wulin_guanzhu 一個 repo，這裡改成同時認平台。
set -euo pipefail
PROJECT=vietgo-184001
PROJECT_NUMBER=839609730423
POOL=github
PROVIDER=mkt-github
DEPLOY_SA=mkt-deploy@vietgo-184001.iam.gserviceaccount.com
REPOS=("siwenhuang/wulin_guanzhu" "siwenhuang/thirdlife_platform")

gcloud iam workload-identity-pools providers update-oidc "$PROVIDER" --project "$PROJECT" --location global --workload-identity-pool "$POOL" \
  --attribute-condition "assertion.repository == '${REPOS[0]}' || assertion.repository == '${REPOS[1]}'" >/dev/null
echo "已讓 Workload Identity 同時認 ${REPOS[*]}"
for r in "${REPOS[@]}"; do
  gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" --project "$PROJECT" --role roles/iam.workloadIdentityUser \
    --member "principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${r}" >/dev/null
  echo "  $r 可以用 $DEPLOY_SA"
done
# 平台的 Cloud Run 要有 Cloud Build 以外的權限嗎？不用：映像由 Actions 推到 Artifact Registry，部署帳號已有寫入權限。
# 部署帳號要能讀 Secret Manager 的 secret 是否存在（deploy.sh 用 describe 判斷有沒有建）：
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$DEPLOY_SA" --role roles/secretmanager.viewer --condition None >/dev/null
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$DEPLOY_SA" --role roles/storage.objectViewer --condition None >/dev/null
echo "完成。之後推 main 就會自動上版。"
