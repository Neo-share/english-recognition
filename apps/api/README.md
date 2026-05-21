# `@app/api` — HTTP API 服务

Monorepo 中的 **Fastify 后端进程**：对外提供健康检查、开发期文件上传，以及 **tRPC** 业务接口。数据库写入、队列投递与对象存储等「外部世界」的访问集中在 `infra` 与各模块的 `service` 中；**实际语音转写与打分在 `apps/worker` 中消费队列完成**，本包不包含 worker 逻辑。

---

## 技术栈与依赖

| 类别 | 说明 |
|------|------|
| 运行时 | Node 20+，ESM（`"type": "module"`） |
| Web 框架 | Fastify 5 |
| 业务 API | tRPC v11 + `@trpc/server/adapters/fastify`，传输使用 `superjson` |
| 数据 | `@repo/db`（Prisma 单例）、`@repo/shared`（Zod schema / 常量） |
| 鉴权 | `jose` + `@panva/hkdf` 解密 Auth.js v5 会话 cookie，与前端 Next.js（Auth.js）共用 `AUTH_SECRET` |
| 队列 | BullMQ + ioredis，向转写队列投递任务（与 worker 共用队列名，定义在 `@repo/shared`） |
| ASR | `@repo/asr`（`src/infra/asr.ts` 按环境变量构造 Provider；当前转写主路径在 worker） |

---

## 目录与文件说明

```
apps/api/
├── package.json          # 包名 @app/api；导出入口与 ./trpc/root（供类型消费）
├── tsconfig.json         # 开发/类型检查
├── tsconfig.build.json   # 构建 dist（排除测试文件）
├── vitest.config.ts      # Node 环境单测
├── README.md             # 本说明
└── src/
    ├── server.ts         # 进程入口：listen、SIGINT/SIGTERM 关闭队列连接
    ├── app.ts            # Fastify 实例：插件、路由、tRPC、全局错误处理
    ├── config/
    │   └── env.ts        # Zod 校验的环境变量，业务代码只应 import `env`
    ├── plugins/
    │   └── auth.ts       # 每个请求从 cookie 解析会话，填充 `request.user`
    ├── routes/
    │   └── upload.ts     # 非 tRPC：multipart 上传兜底（开发本地落盘）
    ├── trpc/
    │   ├── trpc.ts       # initTRPC、publicProcedure / protectedProcedure
    │   ├── context.ts    # createContext：user、prisma、log、reqIp
    │   └── root.ts       # appRouter：聚合各业务 router
    ├── modules/          # 按领域拆分：router 编排 + service 实现
    │   ├── user/
    │   │   ├── user.router.ts
    │   │   └── user.service.ts
    │   └── speech/
    │       ├── speech.router.ts
    │       └── speech.service.ts
    ├── infra/            # 基础设施封装（可被 service 引用）
    │   ├── storage.ts    # 本地目录存储、objectKey 规则、公开 URL 拼接
    │   ├── queue.ts      # Redis 连接、转写队列单例、enqueue、进程退出时关闭
    │   └── asr.ts        # 基于 env 的 AsrProvider 懒加载单例（便于与 worker 对齐或后续 API 直调）
    └── __tests__/        # Vitest：setup 注入测试用 env；healthz / tRPC 冒烟等
```

### 路由约定（与仓库 AGENTS 一致）

- **业务接口**：一律通过 tRPC，前缀由 `@repo/shared` 中的 `TRPC_PATH` 决定（通常为 `/trpc`）。
- **允许的 Fastify 直挂路由**：如 `HEALTH_PATH`（`/healthz`）、`UPLOAD_PATH`（上传兜底）等非业务 REST；**不要在 api 上新增 REST 业务接口**。

### 模块职责摘要

| 模块 | Router | Service 要点 |
|------|--------|----------------|
| `user` | `me`（公开，未登录返回 null）、`register`、`whoami`（需登录） | 注册 bcrypt 哈希；`me` 从 DB 拉取当前用户档案 |
| `speech` | 均需登录：`createUploadUrl`、`createTask`、`getTask`、`listMyTasks` | 上传票据（当前 MVP 指向经 Next 转发的本地上传 URL）；创建任务并入队；查询与分页列表 |

---

## 环境变量

由 `src/config/env.ts` 统一解析，启动失败时会打印校验错误并退出。主要项包括：

- `NODE_ENV`、`API_PORT`
- `DATABASE_URL`、`REDIS_URL`
- `AUTH_SECRET`（至少 16 字符）、`AUTH_URL`（CORS origin，并与上传 URL 拼接相关）
- `ASR_PROVIDER`（`whisper` | `mock` | `aliyun`）、`WHISPER_ASR_URL`（whisper 时）及阿里云 NLS 相关可选变量
- `OSS_*`：开发默认指向本地 MinIO 风格配置；`OSS_PUBLIC_URL` 用于任务中记录的音频访问地址

本地开发请复制仓库根目录 `.env.example` 并按说明填写；api 与 web/worker 共用部分变量名。

---

## 常用脚本

```bash
# 在仓库根目录
pnpm --filter @app/api dev      # tsx watch 开发
pnpm --filter @app/api build    # 输出 dist/
pnpm --filter @app/api start     # node dist/server.js
pnpm --filter @app/api test      # vitest
pnpm --filter @app/api typecheck
```

测试默认期望本机 PostgreSQL / Redis（见 `src/__tests__/setup.ts` 中的默认连接串）；CI 或本地需保证依赖服务可用或改用 mock。

---

## 包导出

- `"."` → `src/server.ts`（便于集成测试 `buildApp()`）
- `"./trpc/root"` → `src/trpc/root.ts`（导出 `appRouter` / `AppRouter` 类型链路中的一环；**类型消费注意 `@repo/trpc` 约定，勿把其当运行时包**）

---

## 扩展新功能时的建议顺序

1. 在 `packages/shared/schemas` 增加 Zod schema 与推导类型。
2. 在 `packages/db`（Prisma）中如需则迁移模型。
3. 在本目录 `src/modules/<domain>/` 新增 `*.service.ts` 实现，`*router.ts` 仅做 `input` + 调用 service。
4. 在 `src/trpc/root.ts` 挂载子 router。
5. 前端通过 `apps/web` 的 tRPC client 调用，避免裸 `fetch('/trpc/...')`。
