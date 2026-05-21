# 项目技术基线

本文件用于给 Agent 提供“可执行的速览基线”；系统目标、分层职责与关键链路以仓库根目录 `ARCHITECTURE.md` 为准。

---

## 1. 核心技术栈

| 层 | 选型 |
|---|---|
| 语言 | TypeScript 5.7 strict |
| 运行时 | Node >= 20 |
| 包管理 | pnpm workspaces + Turborepo |
| 前端 | Next.js 15 + React 19 + Tailwind + **shadcn/ui**（`apps/web/components/ui/`，新增组件优先官方 CLI 落入此目录） |
| 后端 | Fastify 5 + tRPC v11 + Prisma 6 |
| 队列 | BullMQ 5 + Redis 7 |
| 数据库 | PostgreSQL 16 |
| 鉴权 | Auth.js v5（JWT） |
| 存储 | 阿里云 OSS / MinIO |
| 测试 | Vitest + Playwright |
| 规范 | Biome |
| Agent 执行控制 | `agents/agent-orchestration.tasks.yaml` + `agents/tasks/*.tasks.yaml` + `pnpm agent:scope:*` + `pnpm agent:gate/gate:pr/gate:release/gate:nightly` |

---

## 2. Monorepo 目录约定

```text
apps/
  web/      Next.js 前端应用
  api/      Fastify + tRPC 后端
  worker/   BullMQ 异步任务进程
packages/
  shared/   跨端 schema/常量/类型（无副作用）
  db/       Prisma schema + 单例 client
  asr/      ASR Provider 抽象与实现
  trpc/     AppRouter 类型导出（type-only）
  config/   共享配置
infra/
  nginx/    反向代理配置
  docker/   镜像构建文件
```

---

## 3. 包与依赖约束

- 内部包统一 `@repo/*` 命名。
- 应用层依赖内部包使用 `workspace:*`。
- `@repo/trpc` 只用于类型，不能作为运行时依赖使用。

---

## 4. 架构原则

- Schema 单一事实源：统一放在 `packages/shared/schemas`。
- API 业务接口统一通过 tRPC 暴露。
- 前端调用后端统一通过 `apps/web/lib/trpc`。
- 前端 UI：`apps/web/components.json` 为 shadcn 机读配置；主题变量在 `app/globals.css`（与 Tailwind 3 `tailwind.config.ts` 语义色映射一致）。
- 数据库访问统一通过 `@repo/db` 单例。
- 当本文件与 `ARCHITECTURE.md` 细节不一致时，以 `ARCHITECTURE.md` 为准并尽快同步。
