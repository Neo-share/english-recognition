# 本仓库学习指南（面向 Vue/React 前端）

> 配套 [.cursor/plans](../.cursor/plans) 中的"spoken-english 学习路线"而生的**落地文档**。
>
> 每个阶段都绑定了仓库里的具体文件、具体行，尽量边读代码边学。建议把这份文档和 [AGENTS.md](../AGENTS.md)、[docs/PRODUCT.md](./PRODUCT.md)、[apps/web/ARCHITECTURE.md](../apps/web/ARCHITECTURE.md) 三者结合起来看。

---

## 学前须知

你已经会的（可跳过）：
- React（JSX、Hooks、组件通信、受控表单）
- TypeScript 基础语法和泛型
- HTTP / 浏览器 / 基本前端构建

本路线重点补足：
- **Next.js 15 App Router** + RSC 思维（Server vs Client Component）
- **tRPC + Zod** 的端到端类型安全（本仓库核心魔法）
- **Node 服务端**：Fastify、Prisma、BullMQ、JWT（jose）
- **基础设施**：Docker Compose、对象存储、Biome、Vitest/Playwright

技术栈总图：

```mermaid
flowchart LR
    subgraph web["apps/web (Next.js 15)"]
        RSC["Server Component<br/>lib/trpc/server.ts"]
        CC["Client Component<br/>lib/trpc/Provider.tsx"]
        Auth["Auth.js v5<br/>apps/web/auth.ts"]
    end

    subgraph api["apps/api (Fastify 5)"]
        tRPC["tRPC adapter<br/>/trpc/*"]
        Upload["/upload<br/>multipart"]
        AuthPlug["plugins/auth.ts<br/>jose 解密"]
    end

    subgraph worker["apps/worker"]
        BMW["BullMQ Worker"]
        ASR["AsrProvider<br/>packages/asr"]
    end

    subgraph infra["基础设施"]
        PG[("Postgres 16")]
        Redis[("Redis 7")]
        S3[("MinIO / OSS")]
    end

    CC -->|"/api/trpc (rewrites)"| tRPC
    RSC -->|"API_INTERNAL_URL"| tRPC
    Auth -->|"cookie (JWE)"| AuthPlug
    tRPC -->|"enqueue"| Redis
    Redis -->|"job"| BMW
    BMW --> ASR
    tRPC --> PG
    BMW --> PG
    Upload --> S3
    BMW --> S3
```

---

## 阶段 1 — 工程地基（2~3 天）

### 目标

看得懂仓库结构、跑得起本地开发环境、知道从哪里开始读代码。

### 1.1 必读三件套

- [AGENTS.md](../AGENTS.md)：**10 条项目约束**请过一遍，它们几乎决定了后面所有代码的样子。
- [docs/PRODUCT.md](./PRODUCT.md)：一期只做"语音转文字"，打分是可拔插扩展。
- [apps/web/ARCHITECTURE.md](../apps/web/ARCHITECTURE.md)：前端分层与数据流。

### 1.2 Monorepo 地图

顶层配置：

- [pnpm-workspace.yaml](../pnpm-workspace.yaml)：workspace 成员（`apps/*`、`packages/*`）
- [turbo.json](../turbo.json)：Turbo 任务编排（`dev`/`build`/`typecheck`），`globalEnv` 列出所有环境变量。
- [package.json](../package.json)：根 `scripts`，是你日常开发的唯一入口。
- [docker-compose.dev.yml](../docker-compose.dev.yml)：开发态起 `postgres` / `redis` / `minio`。
- [docker-compose.yml](../docker-compose.yml)：完整生产栈（含 `nginx` / `web` / `api` / `worker`）。

目录速查（记住这个表，读代码会快很多）：

| 位置 | 作用 |
|------|------|
| `apps/web` | Next.js 15 前端（App Router + Auth.js + tRPC client） |
| `apps/api` | Fastify 5 + tRPC 服务端；**不跑 worker** |
| `apps/worker` | 独立进程的 BullMQ 消费者 |
| `packages/shared` | Zod schema / 常量 / 纯类型（**单一事实源**） |
| `packages/db` | Prisma schema + 单例 client |
| `packages/asr` | `AsrProvider` 抽象 + mock/aliyun 实现 |
| `packages/trpc` | **仅** `AppRouter` 类型的 re-export |
| `packages/config` | 共享 tsconfig |
| `infra/nginx`、`infra/docker` | 反代配置与各服务 Dockerfile |

### 1.3 跑起来

```bash
# 进仓库根目录
pnpm install

# 起依赖容器（后台运行）
pnpm docker:up

# 首次同步数据库 schema（不用写 migration）
pnpm db:push

# 一键跑 web + api + worker
pnpm dev
```

- Web: `http://localhost:3000`
- API: `http://localhost:3001`（一般不直接访问，通过前端 rewrites 代理）
- MinIO console: `http://localhost:9001`

摸一遍页面：

- `/` 首页
- `/try` 免登录上传一段英文音频
- `/register` → `/login` → `/speak`（受保护页）
- `/dashboard`（受保护页）

### 1.4 里程碑作业

- 能独立启停整套（含 `pnpm docker:down`）。
- 能说出 `/try` 这条路径在前端和后端分别落到哪个文件（提示：`apps/web/app/try/page.tsx` + `apps/api/src/modules/speech/speech.router.ts` 里的 `guestCreateUploadUrlBatch` / `guestCreateTaskBatch` / `guestGetTask`）。

---

## 阶段 2 — Next.js 15 前端（约 1 周）

### 目标

把 Vue / 传统 CRA React 的思维切到 **App Router + RSC**，并熟悉本项目的前端分层。

### 2.1 App Router 文件约定

看 [apps/web/app](../apps/web/app) 目录：

| 文件 | 含义 |
|------|------|
| `layout.tsx` | 布局（会套在所有子路由外） |
| `page.tsx` | 页面组件 |
| `loading.tsx` | 路由加载态 |
| `error.tsx` | 路由错误边界 |
| `(protected)/` | **路由组**（括号目录不会出现在 URL 里），本项目用它给登录态页套一层 `layout.tsx` |
| `api/auth/[...nextauth]/route.ts` | Auth.js 的路由处理器，**不是 `page.tsx`** |

映射到本仓库：

- 根布局：`apps/web/app/layout.tsx`
- 登录后页面：`apps/web/app/(protected)/dashboard/page.tsx`、`apps/web/app/(protected)/speak/page.tsx`，共用 `apps/web/app/(protected)/layout.tsx`
- 登录/注册：`apps/web/app/login/page.tsx`、`apps/web/app/register/page.tsx`
- 访客试用：`apps/web/app/try/page.tsx`

### 2.2 Server Component vs Client Component（最重要的认知切换）

这是 React 老用户踩坑最多的地方。记住两条：

1. **默认都是 Server Component**，不能用 `useState`/`useEffect`/浏览器 API；可以 `async`、可以直接读数据库/调 tRPC 的 server caller。
2. **需要交互的组件**在文件顶部加 `"use client"`，这整个文件及其导入树的子级都会被打进浏览器 bundle。

验证示例（`TrpcProvider` 就必须是 Client Component）：

```1:8:apps/web/lib/trpc/Provider.tsx
'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { httpBatchLink, loggerLink } from '@trpc/client'
import { useState, type ReactNode } from 'react'
import superjson from 'superjson'
import { getBaseUrl, trpc } from './shared'
```

而 Server 侧调 tRPC 的 helper 加了 `server-only` 保护，**一旦**被 Client Component import 会直接报错：

```1:10:apps/web/lib/trpc/server.ts
import 'server-only'
import type { AppRouter } from '@repo/trpc'
import { createTRPCProxyClient, httpBatchLink } from '@trpc/client'
import { headers } from 'next/headers'
import superjson from 'superjson'

/**
 * RSC/Server Action 中调用后端 API 的 helper。
 * 直接打 API_INTERNAL_URL（绕过 nginx/rewrites），并把 cookie 透传过去。
 */
```

### 2.3 Tailwind + shadcn/ui

- 看 [apps/web/components/ui](../apps/web/components/ui)：`button.tsx`、`card.tsx`、`input.tsx` 是 shadcn 抄过来的"样板组件"。
- `cn()` 工具：用 `clsx + tailwind-merge`，是 shadcn 生态里 className 合并的标配。
- **项目约定**：**允许** `flex`/`inline-flex` + `gap-*`；需要时也可用 `space-x-*` / `space-y-*` 或 `margin`（见根目录 `AGENTS.md` 第四节第 11 条与 `.cursor/rules/frontend.mdc`）。

### 2.4 TanStack Query（v5）

通过 tRPC 集成暴露：

- `trpc.xxx.useQuery(input)` → 底下就是 `useQuery`
- `trpc.xxx.useMutation()` → 底下就是 `useMutation`
- `queryClient.invalidateQueries(...)` 用于刷新

项目默认配置见 [apps/web/lib/trpc/Provider.tsx](../apps/web/lib/trpc/Provider.tsx)（`staleTime: 10s`，关闭 `refetchOnWindowFocus`）。

推荐通读 TanStack Query 官方文档"Guides"部分：Queries / Mutations / Query Invalidation / Dependent Queries 这四个主题。

### 2.5 表单：React Hook Form + Zod resolver

原则：**表单 schema 必须从 `@repo/shared` 复用**，不要在组件里重复 `z.object(...)`。

### 2.6 Auth.js v5（客户端侧）

看 [apps/web/auth.ts](../apps/web/auth.ts)：

```8:16:apps/web/auth.ts
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: 'jwt' },
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  pages: {
    signIn: '/login',
  },
```

记忆点：
- `session.strategy = 'jwt'` → 没有数据库 session 表，token 存在 cookie 里。
- `callbacks.jwt` 把 `user.id` 写进 `token.sub`；`callbacks.session` 再放回 `session.user.id`。
- 受保护页在 Server Component 里直接 `await auth()` 判空即可。

### 2.7 前端→后端的两种姿势

| 场景 | 用什么 | 在哪定义 |
|------|--------|----------|
| Client Component | `trpc.xxx.useQuery / useMutation` | [apps/web/lib/trpc/shared.ts](../apps/web/lib/trpc/shared.ts) + [Provider.tsx](../apps/web/lib/trpc/Provider.tsx) |
| Server Component / Server Action | `const c = await api(); c.xxx.query(...)` | [apps/web/lib/trpc/server.ts](../apps/web/lib/trpc/server.ts) |

**禁止** `fetch('/api/trpc/...')` 或裸 `axios`。前端 URL 到后端的映射由 [apps/web/next.config.mjs](../apps/web/next.config.mjs) 的 `rewrites()` 完成（`/api/trpc` → `API_INTERNAL_URL/trpc`）。

### 2.8 里程碑作业

新增一个页面 `apps/web/app/history-demo/page.tsx`：

- 页面主体是 Server Component：在服务端用 `api()` 调一次 `speech.listMyTasks`（你需要先登录）。
- 嵌套一个 Client Component 做"刷新"按钮：点击后用 `trpc.speech.listMyTasks.useQuery` 重新拉。
- 体会同一个 API 在 Server/Client 两种姿势下的类型提示完全一致。

---

## 阶段 3 — 同构链路：tRPC v11 + Zod（3~5 天）

### 目标

理解"一次类型定义，前后端共享"的完整链路，**本仓库的核心魔法**就在这里。

### 3.1 端到端类型安全的链路

```mermaid
flowchart LR
    Schema["packages/shared/schemas<br/>Zod Schema"] -->|input| Router["apps/api/src/modules/<br/>*.router.ts"]
    Router --> Root["apps/api/src/trpc/root.ts<br/>appRouter"]
    Root -->|type-only| Trpc["packages/trpc<br/>export type AppRouter"]
    Trpc --> WebShared["apps/web/lib/trpc/shared.ts<br/>createTRPCReact<AppRouter>()"]
    Trpc --> WebServer["apps/web/lib/trpc/server.ts<br/>createTRPCProxyClient<AppRouter>()"]
    WebShared --> UI1["Client Component<br/>trpc.xxx.useQuery"]
    WebServer --> UI2["Server Component<br/>await api()"]
```

### 3.2 后端 procedure 三件套

[apps/api/src/trpc/trpc.ts](../apps/api/src/trpc/trpc.ts) 建立 `router / publicProcedure / protectedProcedure`：

```25:34:apps/api/src/trpc/trpc.ts
const enforceUser = t.middleware(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Login required' })
  }
  return next({
    ctx: { ...ctx, user: ctx.user },
  })
})

export const protectedProcedure = t.procedure.use(enforceUser)
```

[apps/api/src/trpc/context.ts](../apps/api/src/trpc/context.ts) 构造 `ctx`：

```5:19:apps/api/src/trpc/context.ts
export interface TrpcContext {
  user: AuthedUser | null
  prisma: typeof prisma
  log: CreateFastifyContextOptions['req']['log']
  reqIp: string
}

export function createContext({ req }: CreateFastifyContextOptions): TrpcContext {
  return {
    user: req.user,
    prisma,
    log: req.log,
    reqIp: req.ip,
  }
}
```

> **重要**：procedure 文件里**不要**直接 `import { prisma }`，都通过 `ctx.prisma` 访问——这让后端更好测、依赖更清晰。

### 3.3 读懂一个真实 router

`apps/api/src/modules/speech/speech.router.ts`（完整，信息量大，建议一行行看）：

```14:51:apps/api/src/modules/speech/speech.router.ts
export const speechRouter = router({
  createUploadUrl: protectedProcedure
    .input(CreateUploadUrlInputSchema)
    .mutation(({ ctx, input }) => speechService.createUploadUrl(ctx, input)),

  createTask: protectedProcedure
    .input(TranscribeTaskCreateSchema)
    .mutation(({ ctx, input }) => speechService.createTask(ctx, input)),

  getTask: protectedProcedure
    .input(TaskIdInputSchema)
    .query(({ ctx, input }) => speechService.getTask(ctx, input)),

  listMyTasks: protectedProcedure
    .input(PaginationInputSchema)
    .query(({ ctx, input }) => speechService.listMyTasks(ctx, input)),

  /** 免登录试用 */
  guestCreateUploadUrl: publicProcedure
    .input(CreateUploadUrlInputSchema)
    .mutation(({ ctx, input }) => speechService.guestCreateUploadUrl(ctx, input)),
```

看完这个文件你就知道：**router 只做"参数校验 + 调 service"，没有业务逻辑**。

### 3.4 Zod schema 共享约束

**新增接口的正确顺序**（反向会产生重复定义，AGENTS.md 明确禁止）：

1. 在 `packages/shared/src/schemas/xxx.ts` 里先写 Zod schema
2. 在 `packages/shared/src/index.ts` 里 re-export
3. 后端 procedure `.input(XxxSchema)` 引用
4. 前端表单 `@hookform/resolvers/zod` 复用同一个 schema

### 3.5 `@repo/trpc` 的秘密

这个包只做一件事：导出 `AppRouter` **类型**，让前端拿到类型推导，但不把后端运行时代码打进 bundle。

```
packages/trpc/src/index.ts
└── export type { AppRouter } from '@app/api/trpc/root'
```

**千万不要**在前端 `import { appRouter } from '@repo/trpc'`。

### 3.6 里程碑作业

新增一个 `hello` 模块完整打通链路：

1. `packages/shared/src/schemas/hello.ts`：`HelloInputSchema = z.object({ name: z.string().min(1) })`
2. `apps/api/src/modules/hello/hello.router.ts`：`publicProcedure.input(HelloInputSchema).query(({ input }) => ({ greeting: \`Hi, \${input.name}\` }))`
3. 注册到 `apps/api/src/trpc/root.ts`
4. 前端 Server Component 和 Client Component 分别调一次，观察类型推导完全一致。

---

## 阶段 4 — 后端三件套：Fastify + Prisma + BullMQ（1.5~2 周）

### 目标

对前端来说这是全新领域。分四小步吃掉。

### 4.1 Node.js / TypeScript 服务端心智模型

要建立的新心智：

- **进程生命周期**：不是请求即销毁，而是长驻进程，连接池、Redis 连接、队列 worker 都常驻内存。
- **错误边界**：未 catch 的 `throw` 会把进程拖下水，一定要有兜底 `setErrorHandler`。
- **环境变量**：**禁止**散落在代码里读 `process.env.X`。全部过一遍 Zod 校验的 `env` 对象：[apps/api/src/config/env.ts](../apps/api/src/config/env.ts) / [apps/worker/src/config/env.ts](../apps/worker/src/config/env.ts)。

### 4.2 Fastify 5

通读 [apps/api/src/app.ts](../apps/api/src/app.ts)，这是整个后端的"总装车间"：

```31:54:apps/api/src/app.ts
  await app.register(helmet, { contentSecurityPolicy: false })
  await app.register(cors, {
    origin: [env.AUTH_URL],
    credentials: true,
  })
  await app.register(cookie)
  await app.register(multipart, {
    limits: { fileSize: UPLOAD_CONSTRAINTS.maxSizeBytes },
  })
  await app.register(authPlugin)
  await app.register(uploadRoutes)
  await app.register(guestUploadRoutes)
  app.get(HEALTH_PATH, async () => ({ ok: true, service: 'api' as const }))
  await app.register(fastifyTRPCPlugin, {
    prefix: TRPC_PATH,
    trpcOptions: {
      router: appRouter,
      createContext,
      onError(opts: { error: unknown; path?: string }) {
        const { error, path } = opts
        app.log.error({ err: error, path }, 'trpc error')
      },
    },
  })
```

要点：

- Fastify 用 **plugin** 组合能力（类似 React 的组件化）。
- `@fastify/multipart` 处理大文件上传；`@fastify/cookie` 给 auth 插件用。
- `fastifyTRPCPlugin` 把整个 `appRouter` 挂到 `/trpc` 前缀下。
- `setErrorHandler` 统一错误响应格式为 `{ code, message }`，对应 [packages/shared/src/types/index.ts](../packages/shared/src/types/index.ts) 的 `ApiErrorShape`。
- **禁止 `console.log`**，用 `request.log` 或 app.log（pino）。

### 4.3 Prisma 6

- 模型：[packages/db/prisma/schema.prisma](../packages/db/prisma/schema.prisma)（先读 `User`、`SpeechTask`）。
- 单例：[packages/db/src/index.ts](../packages/db/src/index.ts) 用 `globalThis` 缓存，防止 dev HMR 导致连接爆炸。
- **禁止** `new PrismaClient()`，一律 `import { prisma } from '@repo/db'`。
- **禁止**手写 SQL。

常用命令：

```bash
pnpm db:push        # 开发期快速同步 schema，不生成 migration
pnpm db:migrate     # 正规生成迁移（生产部署前用）
pnpm db:studio      # 可视化查库
pnpm db:generate    # 手动重新生成 Prisma Client（改完 schema 一定要跑）
```

### 4.4 BullMQ + Redis

本项目的"异步转写"链路：

```mermaid
sequenceDiagram
  participant FE as 前端
  participant API as apps/api
  participant DB as Postgres
  participant Q as Redis (BullMQ)
  participant W as apps/worker
  participant ASR as ASR Provider

  FE->>API: speech.createTask(objectKey, ...)
  API->>DB: INSERT SpeechTask(status=pending)
  API->>Q: enqueueTranscribe({ taskId })
  API-->>FE: { taskId, status: pending }
  FE->>API: speech.getTask(id) 轮询
  W->>Q: 取 job
  W->>DB: UPDATE status=processing
  W->>ASR: transcribe(audio)
  ASR-->>W: transcript + score
  W->>DB: UPDATE status=succeeded + transcript
  FE->>API: speech.getTask(id)
  API-->>FE: { status: succeeded, transcript }
```

- 生产者：[apps/api/src/infra/queue.ts](../apps/api/src/infra/queue.ts) 里 `getTranscribeQueue()` 和 `enqueueTranscribe()`。
- 在 service 里被调用：

```54:59:apps/api/src/modules/speech/speech.service.ts
  try {
    await enqueueTranscribe({ taskId: task.id })
  } catch (err) {
    ctx.log.error({ err, taskId: task.id }, 'failed to enqueue transcribe job')
    // 失败不中断前端流程：worker 未启动时，允许手动触发/重试
  }
```

- 消费者：[apps/worker/src/index.ts](../apps/worker/src/index.ts) 全文。重点看 `processTranscribe`：

```42:70:apps/worker/src/index.ts
  await prisma.speechTask.update({
    where: { id: taskId },
    data: { status: 'processing', provider: asrProvider.name },
  })

  try {
    const audio = await loadAudioByKey(task.audioObjectKey)
    const result = await asrProvider.transcribe({
      audio,
      mimeType: task.mimeType ?? 'audio/webm',
      language: (task.language as 'en-US' | 'en-GB') ?? 'en-US',
      referenceText: task.referenceText ?? undefined,
    })

    await prisma.speechTask.update({
      where: { id: taskId },
      data: {
        status: 'succeeded',
        transcript: result.transcript,
```

- 可插拔的 `AsrProvider`：[packages/asr/src/provider.ts](../packages/asr/src/provider.ts) 抽象 + `providers/mock.ts`、`providers/aliyun.ts`。

### 4.5 鉴权贯通：Auth.js JWE → jose 解密

前端签发与后端验证共享同一个加密 cookie。

前端（已在阶段 2 看过）：

```8:11:apps/web/auth.ts
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: 'jwt' },
  secret: process.env.AUTH_SECRET,
```

后端 Fastify 用 `jose + @panva/hkdf` 解密同一 cookie：

```43:71:apps/api/src/plugins/auth.ts
const authPlugin: FastifyPluginAsync = async (app) => {
  app.decorateRequest('user', null)

  app.addHook('onRequest', async (request) => {
    request.user = null
    const cookieName = getCookieNameForEnv()
    const token = request.cookies?.[cookieName]
    if (!token) return

    try {
      const salt = cookieName
      const key = await deriveEncryptionKey(env.AUTH_SECRET, salt)
      const { payload } = await jwtDecrypt(token, key, {
        clockTolerance: 15,
      })
      const sub = typeof payload.sub === 'string' ? payload.sub : null
      const email = typeof payload.email === 'string' ? payload.email : null
      if (!sub || !email) return

      request.user = {
        id: sub,
        email,
        name: typeof payload.name === 'string' ? payload.name : null,
        image: typeof payload.picture === 'string' ? payload.picture : null,
      }
    } catch (err) {
      request.log.debug({ err }, 'auth: invalid session token')
    }
  })
}
```

记忆点：

- Auth.js v5 的 JWT 实际上是 **JWE**（加密过的），不是常见 `HS256` 明文签名。
- 两侧共享同一个 `AUTH_SECRET`，通过同一套 HKDF 派生对称密钥。
- cookie 名在 `packages/shared/src/constants/index.ts` 里统一（dev/prod 不同）。
- 中间件"失败静默"——token 无效就把 `request.user = null`，由 `protectedProcedure` 统一拒绝。

### 4.6 里程碑作业

新增一个 `speech.retry` mutation：

1. `packages/shared/src/schemas/speech.ts`：加 `RetryTaskInputSchema = z.object({ id: z.string() })`
2. `apps/api/src/modules/speech/speech.router.ts`：加 `retry: protectedProcedure.input(RetryTaskInputSchema).mutation(...)`
3. `speech.service.ts`：查任务存在且属于当前用户 → 更新 `status=pending` → 再次 `enqueueTranscribe`。
4. 前端 `/dashboard` 列表里给失败任务加一个"重试"按钮，用 `trpc.speech.retry.useMutation`，成功后 `invalidate` 列表查询。

完成这个作业代表你已经能独立在本项目里做端到端特性。

---

## 阶段 5 — 基础设施与质量体系（3~5 天）

### 5.1 对象存储：预签名直传思路

一期是本地上传兜底，正式环境走 OSS。关键文件：

- [apps/api/src/infra/storage.ts](../apps/api/src/infra/storage.ts)：`buildObjectKey`、`getPublicUrl`、`loadAudioByKey`。
- [apps/api/src/routes/upload.ts](../apps/api/src/routes/upload.ts) / [apps/api/src/routes/guest-upload.ts](../apps/api/src/routes/guest-upload.ts)：multipart 路由。
- [apps/worker/src/storage.ts](../apps/worker/src/storage.ts)：worker 侧下载音频。

service 里构造上传票据的样子：

```25:38:apps/api/src/modules/speech/speech.service.ts
export async function createUploadUrl(ctx: AuthedContext, input: CreateUploadUrlInput) {
  const objectKey = buildObjectKey(ctx.user.id, input.mimeType)

  return {
    uploadUrl: `${env.AUTH_URL.replace(/\/$/, '')}/api/upload`,
    objectKey,
    method: 'POST' as const,
    headers: {
      'x-object-key': objectKey,
      'x-content-type': input.mimeType,
    },
    publicUrl: getPublicUrl(objectKey),
  }
}
```

对外留的 `uploadUrl` 是相对前端 origin 的 `/api/upload`，由 Next rewrites 转到 Fastify；将来切 OSS 时替换成 presigned URL 即可，前端几乎不用改。

### 5.2 Docker Compose 与 Nginx

- 开发：[docker-compose.dev.yml](../docker-compose.dev.yml) 只起三个基础设施（pg/redis/minio）。
- 完整栈：[docker-compose.yml](../docker-compose.yml) 加 `nginx` + `web` + `api` + `worker`。
- Nginx 反代：[infra/nginx](../infra/nginx)。
- 各服务 Dockerfile：[infra/docker](../infra/docker)。

想学 Docker 的话，只盯这两个 yml 就够了：`volumes`、`depends_on`、`healthcheck`、`networks`。

### 5.3 测试

- 后端单测（Vitest）：
  - [apps/api/vitest.config.ts](../apps/api/vitest.config.ts)
  - [apps/api/src/__tests__/trpc.smoke.test.ts](../apps/api/src/__tests__/trpc.smoke.test.ts)
  - [apps/api/src/__tests__/healthz.test.ts](../apps/api/src/__tests__/healthz.test.ts)
- 包单测：[packages/asr/src/__tests__/mock.test.ts](../packages/asr/src/__tests__/mock.test.ts)
- E2E（Playwright）：
  - [playwright.config.ts](../playwright.config.ts)
  - [tests/e2e/speak.spec.ts](../tests/e2e/speak.spec.ts)
  - [tests/e2e/health.spec.ts](../tests/e2e/health.spec.ts)

运行：

```bash
pnpm test              # 所有 Vitest
pnpm test:e2e:install  # 首次安装 Chromium
pnpm test:e2e          # 跑 Playwright（需提前 pnpm docker:up + pnpm dev）
pnpm gate:pr           # PR 完整门禁（脚本内会 docker up、迁移、起 web/api 后跑 @critical E2E）
pnpm gate:release      # 发布前全量 E2E（含 @full）
```

### 5.4 质量体系

- **Biome**：format + lint 一体。`pnpm check` 会自动修。配置见 [biome.json](../biome.json)。
- **TypeScript strict**：所有包都是 strict。`pnpm typecheck` 做全仓库类型检查。
- **日志**：统一 pino，`request.log.info/warn/error`；worker 侧单例 `logger`。

### 5.5 里程碑作业

- 给阶段 4 新增的 `speech.retry` 写一个 Vitest 单测（跑后端 smoke 的套路可参考 `trpc.smoke.test.ts`）。
- 写一个 Playwright 用例："访客在 `/try` 上传 mock 音频 → 轮询看到转写结果"。

---

## 附录 A：必记的陷阱清单

| # | 陷阱 | 正解 |
|---|------|------|
| 1 | 在 Server Component 里用 `useState` | 改成 Client Component（加 `"use client"`）或用 Server Action |
| 2 | 前端 `import { appRouter } from '@repo/trpc'` | 只能 `import type { AppRouter }` |
| 3 | 组件里又写了一遍 `z.object(...)` | 从 `@repo/shared` 导入唯一 schema |
| 4 | api/worker 里 `new PrismaClient()` | `import { prisma } from '@repo/db'` |
| 5 | 直接 `process.env.X` | 走 `src/config/env.ts` 的 `env` 对象 |
| 6 | 在 router 文件顶部 `import { prisma }` | 通过 `ctx.prisma` 访问 |
| 7 | `console.log` | `request.log.*` / `app.log.*` / worker `logger` |
| 8 | 前端 `fetch('/api/trpc/...')` | 用 `trpc` react-query 或 `api()` server caller |
| 9 | 误以为仍禁止 `flex + gap` | 本项目已允许；以 `AGENTS.md` 与 `frontend.mdc` 为准 |
| 10 | 改了 `schema.prisma` 没跑 `pnpm db:generate` | 生成完客户端再继续开发 |

## 附录 B：推荐外部资源

- Next.js 官方 [Learn](https://nextjs.org/learn) 教程（App Router 版本）
- [TanStack Query 官方文档](https://tanstack.com/query/latest/docs/framework/react/overview) 的"Guides"
- [tRPC v11 文档](https://trpc.io/docs)
- [Prisma 官方教程](https://www.prisma.io/docs/getting-started)
- [BullMQ 文档](https://docs.bullmq.io/)
- [Fastify 官网](https://fastify.dev/docs/latest/)
- [Auth.js v5 文档](https://authjs.dev/)
- [Zod 文档](https://zod.dev/)
