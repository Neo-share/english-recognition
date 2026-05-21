---
name: backend-api-worker
description: Implements or modifies Fastify + tRPC backend in apps/api and BullMQ workers in apps/worker for this monorepo: Prisma via @repo/db, Zod from @repo/shared, BullMQ, Auth.js cookie verification, and infra routes. Use when editing apps/api, apps/worker, tRPC procedures, speech/upload/queue flows, or server-side env validation.
---

# 本仓库后端 Skill（`apps/api` + `apps/worker`）

## 先读约定

- 细则见 [`.cursor/rules/backend.mdc`](../../rules/backend.mdc)；全局禁令与栈见根目录 [`AGENTS.md`](../../../AGENTS.md) 第二节、第四节。

## 职责边界

| 目录 | 职责 |
|------|------|
| `apps/api` | Fastify：健康检查、multipart 上传（基础设施）、**tRPC** 业务入口；**不**跑 BullMQ 消费循环 |
| `apps/worker` | BullMQ **Worker**：消费队列、读音频、调 `@repo/asr`、**Prisma 回写任务**；无 Fastify、tRPC |

## `apps/api` 必守

1. **业务只走 tRPC**：不在 Fastify 上新增业务 REST；允许的直挂路由仅限 `AGENTS.md` 所列（如 `HEALTH_PATH`、`UPLOAD_PATH`、`UPLOAD_GUEST_PATH`、`/trpc/*`）。
2. **分层**：`src/modules/<domain>/<domain>.router.ts` 只做 `input` + 调 `*.service.ts`；**service** 承载业务与 Prisma/队列/存储调用；**禁止在 router 里直连 Redis/OSS/文件系统**。
3. **上下文**：`createContext` 提供 `user`、`prisma`、`log`、`reqIp`（见 `src/trpc/context.ts`）。service 通过 **`ctx.prisma`** 访问数据库，勿在业务模块 `new PrismaClient()`；统一 **`import { prisma } from '@repo/db'`** 仅允许在 `context.ts` 等组装处（与现实现一致）。
4. **鉴权**：需登录用 `protectedProcedure`；公开能力用 `publicProcedure`。会话来自 `plugins/auth.ts`（与 Auth.js 同源 `AUTH_SECRET`）。
5. **入参**：`.input(...)` 必须使用 **`@repo/shared`** 已有 Zod schema；**禁止**在 api 内复制定义同名请求结构。
6. **错误**：可预期失败抛 **`TRPCError`**；日志用 **`ctx.log` / `req.log`**，**禁止 `console.log`** 进入提交。
7. **环境变量**：只读 **`src/config/env.ts`** 导出的 `env`，禁止散落 `process.env`。
8. **横切能力**：队列封装 `src/infra/queue.ts`；本地上传路径等 `src/infra/storage.ts`；ASR 工厂 `src/infra/asr.ts`（与 worker 对齐时可复用模式）。

## 新增 tRPC 能力时的推荐顺序

1. 在 `packages/shared/src/schemas/` 增加/扩展 Zod 与类型导出。  
2. 若需持久化，改 `packages/db/prisma/schema.prisma` 并迁移 / `db:push`。  
3. 在 `modules/<domain>/` 实现 service，router 挂载 procedure。  
4. 在 `src/trpc/root.ts` 聚合子 router。  
5. 若任务处理逻辑或载荷变化，同步检查 **`apps/worker`**。

## `apps/worker` 必守

- 使用 **`@repo/db` 的 `prisma`** 单例；**禁止** `new PrismaClient()`。
- 使用 **`@repo/shared`** 的队列名/任务名常量（如 `QUEUE_NAMES`）。
- ASR：**`createAsrProvider`** + `env`（worker 自有 `src/config/env.ts`）；与 api 的 `ASR_PROVIDER` 行为保持一致。
- 日志：项目内 pino 封装，**禁止 `console.log`** 进入提交。
- **不向 worker 增加 HTTP 业务面**；异步工作只通过队列与 DB 与前端间接联动。

## 常用命令

```bash
pnpm --filter @app/api dev
pnpm --filter @app/api test
pnpm --filter @app/worker dev
```

## 自检（改完过一遍）

- [ ] 是否误加业务 REST 到 Fastify？  
- [ ] 新入参是否已落在 `@repo/shared`？  
- [ ] router 是否仍「薄」、重逻辑是否在 service？  
- [ ] 改 `SpeechTask` 或队列载荷后 worker 是否仍兼容？  
- [ ] `env` 与 `TRPCError` 使用是否符合上文？
