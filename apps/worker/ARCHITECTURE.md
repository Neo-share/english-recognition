# `apps/worker` 架构说明

本文描述 `@app/worker` 的职责、目录结构、任务处理流程与运行约束，帮助快速理解转写 Worker 的实现边界。

---

## 1. 应用定位

`apps/worker` 是独立于 Web/API 的后台进程，专门负责消费转写队列并执行重任务。

核心职责：

- 从 BullMQ 队列拉取转写任务。
- 从存储层读取音频内容。
- 调用 `@repo/asr` 的 Provider 执行识别。
- 将转写结果、分段/词级信息与评分写回数据库。

---

## 2. 技术栈

| 类别 | 选型 |
|---|---|
| 语言 | TypeScript（ESM） |
| 运行时 | Node.js |
| 队列 | BullMQ + ioredis |
| 数据访问 | Prisma（`@repo/db` 单例） |
| ASR | `@repo/asr`（`mock` / `whisper` / `aliyun`） |
| 日志 | pino（开发态 `pino-pretty`） |
| 配置校验 | zod |
| 测试 | Vitest（Node 环境） |

---

## 3. 目录结构

```text
apps/worker/
├── src/
│   ├── index.ts               # 进程入口：初始化 Redis / Worker / ASR provider
│   ├── storage.ts             # 按 objectKey 读取本地音频文件
│   ├── logger.ts              # pino 日志实例
│   ├── config/
│   │   └── env.ts             # 环境变量加载与 zod 校验
│   └── __tests__/
│       └── setup.ts           # Vitest 测试环境变量默认值
├── package.json
├── tsconfig.json
├── tsconfig.build.json
└── vitest.config.ts
```

---

## 4. 任务消费主链路

### 4.1 初始化阶段（`src/index.ts`）

1. 创建 Redis 连接（`new Redis(env.REDIS_URL)`）。
2. 根据 `env.ASR_PROVIDER` 构建对应 ASR Provider。
3. 创建 BullMQ `Worker`，监听队列 `QUEUE_NAMES.transcribe`。
4. 设置并发度 `concurrency = env.WORKER_CONCURRENCY`。

### 4.2 单任务处理（`processTranscribe`）

1. 读取 job 载荷（`taskId`、`useWhisperWordTimestamps`）。
2. 查询 `speechTask`，不存在则记录 warning 并跳过。
3. 将任务状态更新为 `processing`，同时写入 `provider`。
4. 从存储读取音频并调用 `asrProvider.transcribe(...)`。
5. 转写成功时写回：
   - `status = succeeded`
   - `transcript`
   - `transcriptWords` / `transcriptSegments`
   - 评分字段（accuracy / fluency / pronunciation）
   - `rawResponse`（若 provider 提供）
6. 转写失败时写回：
   - `status = failed`
   - `errorMessage`
   并抛出错误交由 BullMQ 失败机制处理。

---

## 5. 数据与依赖边界

- 数据库访问：统一使用 `@repo/db` 的 `prisma` 单例。
- 队列常量/载荷类型：统一来自 `@repo/shared`（`QUEUE_NAMES`、`TranscribeJobPayload`）。
- ASR 调用：统一经过 `@repo/asr` 抽象，Worker 不直接耦合厂商 SDK。
- 音频读取：通过 `storage.ts` 从 `LOCAL_UPLOADS_DIR`（或默认目录）读取文件。

---

## 6. 配置与环境变量

`src/config/env.ts` 负责以下能力：

- 开发态默认加载仓库根 `.env`（并 `override: true`，避免本地残留变量污染）。
- 测试态/生产态不读取仓库 `.env` 文件，依赖外部注入。
- 使用 Zod 对关键变量做强校验，校验失败时进程直接退出。

常用变量：

- `DATABASE_URL`
- `REDIS_URL`
- `ASR_PROVIDER`
- `WHISPER_ASR_URL`
- `ALIYUN_*`
- `LOCAL_UPLOADS_DIR`
- `WORKER_CONCURRENCY`

---

## 7. 日志与进程生命周期

- 日志：统一 `logger.ts`（开发态可读化，生产态结构化输出）。
- 事件监听：
  - `ready`：输出 Worker 就绪日志。
  - `completed`：输出 job 完成调试日志。
  - `failed`：输出 job 失败日志。
- 优雅退出：监听 `SIGINT` / `SIGTERM`，按顺序关闭 Worker 与 Redis 连接。

---

## 8. 测试约定

- 测试框架：Vitest（`environment: node`）。
- 用例匹配：`src/**/*.test.ts`。
- `src/__tests__/setup.ts` 默认注入测试环境变量（如 `ASR_PROVIDER=mock`）。
- 当前配置 `passWithNoTests: true`，允许在逐步补齐测试时通过。

---

## 9. 架构约束

- Worker 只负责异步任务处理，不承载 HTTP 接口。
- 不在 Worker 内重新定义共享类型或 schema，统一复用 `@repo/shared`。
- 不在业务代码直接读取 `process.env`，统一走 `config/env.ts`。
- 不使用 `console.log`，统一走 pino logger。

---

## 10. 常用命令

```bash
# 仓库根目录执行
pnpm --filter @app/worker dev
pnpm --filter @app/worker typecheck
pnpm --filter @app/worker test
pnpm --filter @app/worker build
```

---

如与仓库全局约定冲突，以根目录 `AGENTS.md` 与实际代码实现为准。
