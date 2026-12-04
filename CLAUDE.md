# thirdlife_platform — 工作規則

- 這個 repo 只放主程式和測試。規格、交接、決定、進度一律寫在核心 `siwenhuang/thirdlife_core` 的 `platform/`（做這邊的 session 要同時掛核心）。做完一批，同一次更新 `platform/README.md` 的進度和核心 `STATUS.md` 那一列。
- 平台概念見核心 `platform/CONCEPT.md`。
- 部署在 Cloud Run（`Dockerfile`，`PORT` 由環境給）。
- 推 `main`。開工先 `git pull`，不要 force push。commit 不寫模型識別碼；不主動開 PR。
