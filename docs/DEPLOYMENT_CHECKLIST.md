# Production Deployment Checklist

This document is the phase-10 runbook for deploying `spoken-english-recognition` on a VPS with Docker Compose.

## 1. Preflight

- Ensure Docker Engine + Docker Compose plugin are installed.
- Ensure DNS A record points to your VPS public IP.
- Copy `.env.example` to `.env` and fill all production secrets.
- Validate key env vars:
  - `AUTH_SECRET` (at least 32 chars)
  - `DATABASE_URL`
  - `REDIS_URL`
  - `ASR_PROVIDER=aliyun`
  - `ALIYUN_ACCESS_KEY_ID`, `ALIYUN_ACCESS_KEY_SECRET`, `ALIYUN_NLS_APP_KEY`
  - `OSS_*` vars

## 2. First Deploy

```bash
pnpm install
pnpm db:generate
docker compose up -d --build
docker compose ps
```

## 3. Database Migration

Run migrations inside api container before traffic cutover:

```bash
docker compose exec api pnpm db:migrate
```

For zero-downtime deploys, run migration in a one-off job before restarting app services.

## 4. Health Checks

- API: `GET /healthz`
- Web -> API proxy: `GET /api/healthz`
- Optional queue check: verify worker logs contain ready/connected markers

Quick validation:

```bash
curl -f http://127.0.0.1/healthz
curl -f http://127.0.0.1/api/healthz
docker compose logs --tail=100 worker
```

说明：nginx 同时暴露根路径 `/healthz` 与 `/api/healthz`，均转发到 API 的 `GET /healthz`。

## 5. TLS (Let's Encrypt + Certbot)

Recommended pattern:

1. Use a reverse-proxy container (nginx) with volume mount for cert files.
2. Run certbot to issue certificate for your domain.
3. Reload nginx after issuance.
4. Schedule automatic renewal twice a day.

Example renewal cron (host level):

```bash
0 3,15 * * * /bin/bash /path/to/repo/infra/scripts/renew-cert.sh >> /var/log/cert-renew.log 2>&1
```

## 6. Backup & Recovery

- Daily PostgreSQL backup with 7-30 days retention.
- Store backups outside app disk if possible (OSS/S3).
- Run restore drill at least once per month.

Scripts:

- `infra/scripts/backup-postgres.sh`
- `infra/scripts/restore-postgres.sh`

## 7. Alerting Baseline

Set alerts for:

- API container restart loops
- Worker queue backlog (`waiting` too high)
- Worker failed jobs growth
- PostgreSQL disk usage > 80%
- Redis memory pressure
- TLS certificate expiry (<= 14 days)

## 8. Rollback

1. Keep previous image tags.
2. Roll back app images first; keep DB schema backward compatible.
3. If migration is destructive, require explicit backup + tested rollback SQL.

## 9. Release Checklist

### 9.1 机器阻断（必须通过）

在合并到主干或发布生产镜像前，在 CI 或 staging 上执行：

- `pnpm gate:pr` — PR 默认门禁（`typecheck` + `lint` + `test:run` + `@critical` E2E）
- `pnpm gate:release` — 发布前全量（含 `@full` E2E）；GitHub Actions 见 `release-gate` workflow

任一失败则**禁止合并 / 禁止上线**，并下载失败产物（`playwright-report`、`test-results`、`.ci-logs`）排查。

若主 CI 在 **Gitee** 等其他平台，请在对应流水线中复刻相同命令链（`pnpm gate:pr` / `pnpm gate:release`），与 GitHub Actions 行为对齐。

### 9.2 人工确认（仍建议保留）

- [ ] `pnpm check` passes
- [ ] `pnpm test` passes
- [ ] `pnpm gate:release` passes in staging（或 CI release-gate 全绿）
- [ ] `docker compose up -d --build` success
- [ ] `/healthz` and `/api/healthz` both green
- [ ] backup job success in last 24h
- [ ] alert channels tested
