---
name: start-services
description: 交互式启动本项目的开发服务。当用户说"启动服务"、"跑起来"、"start dev"、"启动开发环境"、"run services"时触发。引导用户选择启动全部服务或自选服务组合，涵盖 Docker 基础服务（postgres/redis/minio/whisper-asr）和 Node.js 应用（api/web/worker）。
---

# 交互式启动服务

## 服务清单

### Docker 基础服务（docker-compose.dev.yml）

| 服务 | 说明 | 端口 |
|------|------|------|
| `postgres` | 主数据库 | 5432 |
| `redis` | 缓存/队列 | 6379 |
| `minio` | 对象存储（含控制台） | 9000, 9001 |
| `whisper-asr` | 语音识别服务 | 9100 |

### Node.js 应用服务（pnpm dev）

| 服务 | 说明 | 端口 |
|------|------|------|
| `api` | Fastify API 服务 | 由 .env 决定 |
| `web` | Next.js 前端 | 3000 |
| `worker` | 后台工作进程 | — |

## 启动工作流

### 第一步：使用 AskQuestion 工具询问用户

向用户展示以下问题：

**问题 1**：启动哪些 Docker 基础服务？

选项：
- `all-docker` — 全部启动（postgres + redis + minio + whisper-asr）
- `core` — 核心三件套（postgres + redis + minio，不含 whisper-asr）
- `postgres-only` — 只启动 postgres
- `redis-only` — 只启动 redis
- `minio-only` — 只启动 minio
- `whisper-only` — 只启动 whisper-asr
- `none-docker` — 不启动 Docker 服务

**问题 2**：启动哪些 Node.js 应用？

选项（allow_multiple: true）：
- `api` — API 服务
- `web` — 前端 Web
- `worker` — Worker 进程
- `all-apps` — 全部（api + web + worker）
- `none-apps` — 不启动应用

### 第二步：根据用户回答执行命令

#### Docker 服务命令

| 用户选择 | 执行命令 |
|----------|----------|
| `all-docker` | `docker compose -f docker-compose.dev.yml up -d` |
| `core` | `docker compose -f docker-compose.dev.yml up -d postgres redis minio` |
| `postgres-only` | `docker compose -f docker-compose.dev.yml up -d postgres` |
| `redis-only` | `docker compose -f docker-compose.dev.yml up -d redis` |
| `minio-only` | `docker compose -f docker-compose.dev.yml up -d minio` |
| `whisper-only` | `docker compose -f docker-compose.dev.yml up -d whisper-asr` |
| `none-docker` | 跳过 |

> 所有 Docker 命令在项目根目录执行（/Users/ningliu/spoken-english-recognition）。

#### Node.js 应用命令

若用户选择 `all-apps`，使用 turbo 并行启动：
```bash
pnpm dev
```

若用户选择部分应用，分别在独立终端后台启动：
```bash
# api
pnpm --filter @app/api dev

# web
pnpm --filter @app/web dev

# worker
pnpm --filter @app/worker dev
```

> **重要**：Node.js 应用使用 `block_until_ms: 0` 立即放入后台运行，避免阻塞。

### 第三步：汇报启动结果

列出已启动的服务及对应访问地址：

```
已启动服务：
- postgres   → localhost:5432
- redis      → localhost:6379
- minio      → localhost:9000（API）/ localhost:9001（控制台）
- whisper    → localhost:9100
- api        → 后台运行中
- web        → http://localhost:3000
- worker     → 后台运行中
```

## 注意事项

- 若 Docker 服务已在运行，`up -d` 会复用现有容器，无副作用。
- whisper-asr 镜像较大，首次拉取需要时间，提醒用户耐心等待。
- Node.js 应用依赖 `.env` 文件，若启动报错请确认根目录存在 `.env`（参考 `.env.example`）。
- 若用户只想重启某个服务，可以运行 `docker compose -f docker-compose.dev.yml restart <服务名>`。
