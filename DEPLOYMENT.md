# Production Deployment Runbook

本文档用于把 `spoken-english-recognition` 以 Docker Compose 方式部署到 VPS。

## 1. 前置条件

- 服务器系统：Ubuntu 22.04+/Debian 12+
- 已安装：Docker、Docker Compose v2、`openssl`
- 域名已解析到服务器（示例：`speech.example.com`）
- 已准备 `.env`（可基于 `.env.example`）

## 2. 必填环境变量

至少设置以下变量（生产环境）：

- `NODE_ENV=production`
- `AUTH_SECRET`（`openssl rand -base64 32` 生成）
- `AUTH_URL=https://<你的域名>`
- `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB`
- `ASR_PROVIDER=whisper|mock|aliyun`（默认 whisper；Compose 已含 `whisper-asr` 服务）
- `WHISPER_ASR_URL`（覆盖默认 `http://whisper-asr:9000` 时）
- `ALIYUN_ACCESS_KEY_ID` / `ALIYUN_ACCESS_KEY_SECRET` / `ALIYUN_NLS_APP_KEY`（若使用阿里云）
- `OSS_ENDPOINT` / `OSS_BUCKET` / `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` / `OSS_PUBLIC_URL`
- `HTTP_PORT=80`

可选：

- `SENTRY_DSN`（API/Worker 错误上报）

## 3. 首次上线步骤

1. 构建并启动：

```bash
docker compose up -d --build
```

2. 检查核心服务：

```bash
docker compose ps
docker compose logs -f api
docker compose logs -f worker
```

3. 核验健康检查：

```bash
curl -f http://127.0.0.1/api/healthz
```

4. 业务链路冒烟：

- 打开 `http://<域名>/register` 注册用户
- 登录后访问 `/speak`
- 上传一段音频，确认任务状态从 `pending` 到 `succeeded`/`failed`

## 4. TLS（Certbot）上线

推荐两段式执行，避免首次签发与业务容器耦合：

1. 先让服务以 80 端口可访问运行；
2. 在宿主机执行（替换域名和邮箱）：

```bash
docker run --rm -it \
  -p 80:80 \
  -v letsencrypt:/etc/letsencrypt \
  certbot/certbot certonly --standalone \
  -d speech.example.com \
  --agree-tos -m you@example.com --no-eff-email
```

签发后将 nginx 切到 TLS 配置（`infra/nginx/nginx.tls.conf`），并在 compose 中挂载 `letsencrypt` 卷。

## 5. 数据库备份与恢复

仓库提供了 `ops` 脚本：

- 备份：`ops/backup-postgres.sh`
- 恢复：`ops/restore-postgres.sh`

建议通过 cron 每天执行一次备份（保留 7-14 天）。

## 6. 告警与错误上报建议

- 健康巡检：定时执行 `ops/check-stack.sh`
- 队列堆积：监控 Redis/BullMQ 深度（可通过管理面板或脚本）
- 错误采集：配置 `SENTRY_DSN`，捕获 API/Worker 未处理异常
- 日志采集：`docker compose logs` 接入 Loki/ELK（可选）

## 7. 版本升级流程

```bash
git pull
docker compose up -d --build
docker compose exec api pnpm --filter @repo/db prisma:migrate:deploy
```

升级后再次执行：

```bash
./ops/check-stack.sh
```

