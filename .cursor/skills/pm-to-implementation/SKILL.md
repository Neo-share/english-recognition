---
name: pm-to-implementation
description: Translates product-manager-style requirements into concrete frontend, backend, and shared-schema work for the spoken-english-recognition monorepo. Use when the user describes features in product language, acceptance criteria, user stories, or asks to turn PM specs into implementation without a technical ticket.
---

# 产品经理需求 → 全栈实现（本仓库）

## 何时启用

用户在用**产品视角**提需求（用户、场景、页面、文案、优先级、成功/失败体验），并期望得到**可落地的代码改动**时，先读本 Skill，再读仓库根目录 `AGENTS.md` 中的硬约定。

## 核心原则

1. **先对齐交付物**：用简短列表复述「用户能做什么 / 不能做什么 / MVP 边界」，有歧义时先问 1～2 个澄清问题再写代码。
2. **单一事实源**：请求/响应形状以 `packages/shared` 的 Zod schema 为准；api/web/worker 不重复造同名结构。
3. **接口形态**：业务走 tRPC（`/trpc`）；仅健康检查、multipart 上传等基础设施可走 Fastify 直挂路由；前端业务调用经 `apps/web/lib/trpc`，禁止裸 `fetch('/trpc/...')` 做业务。
4. **分层**：tRPC procedure 只做编排；业务逻辑在 `apps/api/src/modules/<domain>/<domain>.service.ts`；外部系统（Prisma、Redis、存储、ASR）进 `infra` 或 service，procedure 不直连。
5. **环境变量**：仅 `apps/*/src/config/env.ts`（及同类）校验后导出，业务代码不直接读散落 `process.env`。
6. **异步识别**：涉及转写/打分时，默认考虑 **api 入队 + `apps/worker` 消费**；前端轮询或预留流式说明写进实现或注释。

## 需求拆解清单（实现前在思考中过一遍）

- [ ] **用户与鉴权**：必须登录 / 可匿名 / 混合（如试用 + 登录历史）？
- [ ] **入口**：新路由还是改现有页（参考 `packages/shared` 的 `ROUTES`）？
- [ ] **数据**：是否改 `packages/db/prisma/schema.prisma`？迁移或 `db:push` 由谁执行需在回复里说明。
- [ ] **契约**：`packages/shared/src/schemas/` 需新增或扩展哪些 input/output？
- [ ] **后端**：`apps/api` 新 procedure / 新 `routes/*` / `infra/*`？是否 `TRPCError` 与统一错误形态？
- [ ] **前端**：`apps/web` 页面与组件、加载/空/错误态、是否符合 `frontend.mdc` / `AGENTS.md` 前端与 CSS 约定。
- [ ] **Worker**：若改队列载荷或任务字段，同步检查 `apps/worker`。
- [ ] **验收**：用产品语言写 2～3 条可手动验证的步骤（含未登录/已登录分支）。

## 「产品话术 → 技术落点」速查（本栈）

| 产品表述 | 典型落点 |
|----------|----------|
| 上传音频、文件大小/格式限制 | `UPLOAD_CONSTRAINTS`、multipart 路由、`AudioMimeTypeSchema` |
| 识别结果、分数、状态 | `SpeechTask` 字段、`normalizeTask` 输出、页面轮询 `getTask` / 匿名 `guestGetTask` |
| 免登录试用 | `publicProcedure`、`guest*` 路由与 schema、`guestSecret` 等模型字段 |
| 登录后历史 | `protectedProcedure`、`listMyTasks`、受保护布局 |
| 文案与可见性 | 前端组件与 `metadata`；不在此 Skill 展开设计系统细节 |

## 输出习惯

- 用**中文**向用户说明改了什么、为何满足需求；代码与标识符保持仓库现有风格。
- 改表后提醒执行：`pnpm db:push` 或 `pnpm db:migrate` 与 `pnpm db:generate`（按项目惯例）。
- 不擅自扩大范围（不做无关重构、不主动加未要求的文档文件）。

## 示例（触发方式）

**用户说**：「未登录用户上传 mp3 后要能在同一页看到转写和三个分数。」

**Agent 应想到**：匿名链路是否已有；若无则扩展 `SpeechTask` / guest 上传与 `guestGetTask` 返回字段；`/try` 或新页面展示与轮询；worker 是否写入 `score*` 与 `transcript`；在回复中列出需改的包与文件路径。
