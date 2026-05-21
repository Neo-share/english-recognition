# 项目整体架构说明

本文描述 `spoken-english-recognition` 的整体技术架构、分层职责、关键数据流与扩展约束，作为项目级入口文档。

---

## 1. 系统目标

该系统面向英语口语练习场景，提供从音频上传到转写结果回显的完整链路，支持两类入口：

- 登录用户：可管理个人历史任务与结果。
- 访客试用：免登录体验上传与转写流程。

核心能力包含：

- 音频上传（预签名/直传）。
- 异步转写任务编排。
- 结果查询与前端展示。
- 可扩展的 ASR Provider 抽象。

---

## 2. 技术栈总览

| 维度 | 选型 |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| 语言 | TypeScript 5.7（strict） |
| 前端 | Next.js 15 App Router + React 19 + Tailwind |
| 后端 API | Fastify 5 + tRPC v11 |
| 数据库 | PostgreSQL 16 + Prisma 6 |
| 队列 | BullMQ 5 + Redis 7 |
| 鉴权 | Auth.js v5（JWT）+ Fastify 侧校验 |
| 对象存储 | 阿里云 OSS（生产）/ MinIO（开发） |
| ASR | `@repo/asr` Provider 抽象（whisper/mock/aliyun） |
| 测试 | Vitest + Playwright |
| 规范 | Biome（lint + format） |
| Agent 自动化（最小版） | `agents/*.tasks.yaml` + `ops/agent-scope-check.mjs` + `pnpm agent:gate` |

---

## 3. Monorepo 分层结构

```text
apps/
  web/      Next.js 前端
  api/      Fastify + tRPC 服务
  worker/   BullMQ 后台任务消费者
packages/
  shared/   跨端 schema/类型/常量（单一事实源）
  db/       Prisma schema + 单例 client
  asr/      ASR Provider 抽象与实现
  trpc/     AppRouter 类型导出（type-only）
  config/   共享配置
agents/
  *.md      Agent 执行规范与流程文档
  *.tasks.yaml  机读任务清单（最小可执行任务描述）
ops/
  *.sh/*.mjs  运维与自动化脚本（含路径范围校验）
infra/
  docker/   各服务镜像构建
  nginx/    网关与反向代理配置
```

---

## 4. 分层职责

### 4.1 `apps/web`

- 用户交互与页面渲染。
- 通过 `lib/trpc` 统一调用后端业务接口。
- 负责上传入口、任务轮询、结果展示。

### 4.2 `apps/api`

- 对外业务入口统一由 tRPC 暴露。
- Procedure 仅做编排，业务逻辑下沉到 `service` 层。
- 提供健康检查、上传兜底等基础设施路由。

### 4.3 `apps/worker`

- 消费转写任务队列。
- 调用 `@repo/asr` 执行音频识别。
- 回写任务状态与转写结果。

### 4.4 `packages/shared`

- 维护所有跨端 Zod Schema、常量与公共类型。
- 作为请求/响应结构唯一定义位置。

### 4.5 `packages/db`

- Prisma schema 与统一 `prisma` 单例导出。
- API 与 Worker 共享同一数据库访问层。

### 4.6 `packages/asr`

- 统一 ASR 接口定义与多实现切换能力。
- 支持本地开发、测试 mock 与生产 provider。

---

## 5. 关键数据流

### 5.1 上传与任务创建

1. 前端请求 API 获取上传地址（或上传策略）。
2. 前端将音频直传至对象存储。
3. 前端调用 tRPC 创建转写任务。
4. API 将任务入队（BullMQ）。

### 5.2 异步转写执行

1. Worker 从队列拉取任务。
2. 下载/读取音频并调用 ASR Provider。
3. 解析并结构化结果。
4. 持久化任务状态与转写产物。

### 5.3 前端结果回显

1. 前端轮询任务状态。
2. 任务完成后获取转写详情。
3. 展示 transcript、标注信息与相关交互能力。

---

## 6. 架构约束（必须遵守）

- Schema 单一事实源：所有请求/响应结构定义在 `packages/shared`。
- 业务 API tRPC-only：禁止新增并行 REST 业务路由。
- 前端调用统一入口：禁止直接 `fetch('/trpc/...')`。
- Prisma 统一单例：禁止在应用内重复 `new PrismaClient()`。
- 环境变量统一校验：各应用通过 `env.ts` 暴露配置对象。
- 错误与日志统一：后端使用 `TRPCError`/`AppError` 与 pino。

---

## 7. 运行拓扑（开发态）

- `web`：用户界面与会话入口。
- `api`：业务编排与数据读写。
- `worker`：异步任务执行。
- `postgres`：结构化持久化。
- `redis`：队列与缓存。
- `minio`：对象存储（本地替代 OSS）。
- `whisper-asr`：本地 ASR（可选）。

整体链路：`web -> api -> queue(redis) -> worker -> db/storage -> web轮询回显`。

---

## 8. 扩展建议

- 新业务字段：优先改 `packages/shared` schema，再落地 API 与 Web。
- 新转写能力：在 `packages/asr` 增加 provider，不直接耦合业务层。
- 新异步任务：沿用 BullMQ 模式，保持 API 快速返回与 Worker 重任务处理。
- 新页面功能：前端保持 UI 状态与服务器状态分离（React State + TanStack Query）。
- 新自动化任务：优先在 `agents/*.tasks.yaml` 声明输入/输出/校验/回滚，再落地实现。

---

## 9. Agent 自动执行架构（最小版本）

为支持 AI Agent 稳定执行，本项目在业务分层之外补充“执行控制层”，由以下三层组成：

### 9.1 任务定义层（Task Definition）

- 位置：`agents/agent-orchestration.tasks.yaml`（入口）+ `agents/tasks/*.tasks.yaml`（子域）
- 职责：将“文档约定”转换为“机器可读任务”，每个任务至少包含：
  - `id/title/owner_scope`
  - `inputs/outputs`
  - `verify`（完成判定命令）
  - `rollback`（失败撤销命令）

### 9.2 范围策略层（Scope Policy）

- 位置：`ops/agent-scope-check.mjs`
- 职责：限制 Agent 改动边界，避免跨域误改。
- 当前支持 scope：
  - `auto` -> 按改动自动判定
  - `web` -> `apps/web/**`
  - `api` -> `apps/api/**`
  - `worker` -> `apps/worker/**`
  - `backend` -> `apps/api/**` + `apps/worker/**`
  - `contract` -> `packages/**`
  - `all` -> 全仓库（用于维护类任务）

### 9.3 质量门禁层（Quality Gate）

- 入口：`pnpm agent:gate`（本地最小：`typecheck -> lint -> test:run`）；PR/CI 完整链路：`pnpm gate:pr`；发布前：`pnpm gate:release`
- 目的：把“完成”定义为可验证结果，而非主观描述。

---

## 10. Agent 最小执行流程

1. 先读取 `agents/agent-orchestration.tasks.yaml` 入口任务定义。
2. 再按 `task_catalog` 读取 `agents/tasks/*.tasks.yaml` 与 `owner_scope`。
3. 执行范围校验：`pnpm agent:scope:<scope>`（或 `pnpm agent:scope:auto`）。
4. 实施改动后执行门禁：`pnpm agent:gate`。
5. 校验通过才允许进入交付；失败按任务 `rollback` 指引回退。
6. 复杂任务再叠加人工审批节点（如发布、数据迁移）。

---

若本文与模块级文档（如 `apps/web/ARCHITECTURE.md`）有冲突，以代码与仓库全局约定（`AGENTS.md`）为准，并同步修正文档。
