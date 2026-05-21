# `apps/web` 架构说明

本文描述本目录（`@app/web`）的职责、技术栈、目录结构与数据流，便于新成员理解与扩展。

与根目录 `ARCHITECTURE.md` 的关系：根文档关注全局架构（web/api/worker/shared），本文聚焦 `apps/web` 模块内部实现与约束。

---

## 1. 应用定位

`apps/web` 是 monorepo 中的 **Next.js 15 前端应用**，面向用户的 Web UI：英语口语练习录音、上传、任务轮询与**转写结果**展示（**一期核心**）；**打分相关 UI** 随任务数据可选展示，属**可拔插扩展**。提供 **邮箱密码登录 / 注册** 与 **免登录试用** 上传流程。

业务 JSON API **不直接写裸 `fetch` 调 tRPC**，统一通过 tRPC 客户端或服务端代理（见第 5 节）。**multipart 音频上传** 使用 tRPC 返回的 `uploadUrl` 后对存储端点执行 `fetch`（项目明确允许的例外）。

---

## 2. 技术栈

| 类别 | 选型 |
|------|------|
| 框架 | Next.js 15（App Router）、React 19 |
| 语言 | TypeScript（配置继承 `@repo/config/tsconfig.next.json`） |
| 样式 | Tailwind CSS、PostCSS；全局样式 `app/globals.css` |
| UI 组件 | shadcn/ui 风格组件，位于 `components/ui/` |
| 服务端会话 | Auth.js v5（`next-auth`），Credentials + Prisma Adapter |
| 数据与类型 | tRPC v11 + **superjson**；`AppRouter` 类型来自 `@repo/trpc` |
| 客户端请求状态 | TanStack Query（由 `TrpcProvider` 注入） |
| 表单 | `react-hook-form` + `@hookform/resolvers/zod` |
| 与后端共享 | `@repo/shared`（路由常量、Zod schema、上传约束等）、`@repo/db`（Auth 适配器用 Prisma） |

构建与运行脚本见 `package.json`：`next dev` / `next build` / `next start`。

---

## 3. 目录结构总览

```
apps/web/
├── app/                          # App Router：路由、布局、页面
│   ├── layout.tsx                # 根布局：Session + tRPC 包裹全站
│   ├── page.tsx                  # 首页（按登录态展示入口）
│   ├── globals.css               # 全局 CSS / Tailwind 层
│   ├── (protected)/              # 路由组：受保护区域（不改变 URL 路径前缀）
│   │   ├── layout.tsx            # Server Component：auth()，未登录 redirect
│   │   ├── dashboard/page.tsx    # 历史任务列表（客户端 tRPC）
│   │   └── speak/page.tsx        # 登录用户练习页：录音 + 上传 + 轮询任务
│   ├── try/page.tsx              # 免登录试用上传与 guest 任务轮询
│   ├── login/page.tsx            # 登录（signIn credentials）
│   ├── register/page.tsx         # 注册（tRPC user.register + 自动登录）
│   └── api/
│       └── auth/[...nextauth]/route.ts  # Auth.js 路由处理器（委托 `auth.ts`）
├── components/                   # 业务与壳层组件
│   ├── SessionProvider.tsx       # 将 RSC 取得的 session 注入客户端 NextAuth Provider
│   ├── LogoutButton.tsx
│   └── ui/                       # shadcn 基础组件（button、card、input）
├── hooks/
│   └── useAudioRecorder.ts       # 浏览器 MediaRecorder 录音封装
├── lib/
│   ├── cn.ts                     # `clsx` + `tailwind-merge` 类名合并
│   └── trpc/
│       ├── shared.ts             # `createTRPCReact<AppRouter>()` + getBaseUrl
│       ├── Provider.tsx          # QueryClient + httpBatchLink → `/api/trpc`
│       └── server.ts             # RSC/Server Action 用直连 Fastify 的 proxy client
├── types/
│   └── next-auth.d.ts            # 扩展 Session / JWT 类型（如 `user.id`）
├── auth.ts                       # NextAuth 配置：Prisma、Credentials、callbacks
├── next.config.mjs               # rewrites：将 /api/trpc 等代理到 Fastify
├── tailwind.config.ts
├── postcss.config.mjs
├── tsconfig.json                 # `paths`: `@/*` → 项目根
├── package.json
└── ARCHITECTURE.md               # 本文件
```

**路径别名**：`@/` 映射到 `apps/web` 根目录（见 `tsconfig.json`），例如 `@/lib/trpc/shared`。

---

## 4. 路由与页面职责

### 4.1 公开路由

| URL（逻辑路径） | 文件 | 说明 |
|-----------------|------|------|
| `/` | `app/page.tsx` | 落地页：试用、登录/注册或已登录入口 |
| `/try` | `app/try/page.tsx` | 免登录：选文件 → guest tRPC → 上传 → `guestGetTask` 轮询 |
| `/login` | `app/login/page.tsx` | 凭证登录；支持 `callbackUrl` 查询参数 |
| `/register` | `app/register/page.tsx` | `trpc.user.register` 后 `signIn` 自动登录 |

路由路径字符串应优先使用 `@repo/shared` 的 **`ROUTES`**，避免散落魔法字符串。

### 4.2 受保护路由 `(protected)`

路由组目录名 `(protected)` **不出现在 URL 中**，仅用于组织代码与共享布局。

| URL | 文件 | 说明 |
|-----|------|------|
| `/dashboard` | `app/(protected)/dashboard/page.tsx` | `speech.listMyTasks` 列表 |
| `/speak` | `app/(protected)/speak/page.tsx` | 录音、`createUploadUrl` → `fetch` 上传 → `createTask` → `getTask` 轮询 |

`app/(protected)/layout.tsx` 为 **Server Component**：`await auth()`，无 `session.user` 时 `redirect` 到登录页并带上 `callbackUrl`（默认指向 `ROUTES.speak`）。子页面可为 Client Component（当前 dashboard、speak 均为 `'use client'`）。

### 4.3 API 路由（Next 内）

- `app/api/auth/[...nextauth]/route.ts`：导出 `handlers` 的 `GET` / `POST`，与 `auth.ts` 中的 NextAuth 配置对应。

---

## 5. 数据层：tRPC 双通道

### 5.1 浏览器 / Client Component：`lib/trpc/shared` + `Provider.tsx`

- `trpc` 由 `createTRPCReact<AppRouter>()` 创建，在客户端组件中 `trpc.xxx.useQuery/useMutation`。
- `TrpcProvider`（`app/layout.tsx` 中包裹 `children`）创建：
  - `QueryClient`（默认 `staleTime: 10s`，`refetchOnWindowFocus: false`）
  - tRPC 客户端：`httpBatchLink` 指向 **`${getBaseUrl()}/api/trpc`**，`transformer: superjson`，`fetch` 带 **`credentials: 'include'`** 以携带 cookie。
- 开发环境可启用 `loggerLink` 便于调试。

浏览器侧请求先到 **同源** 的 `/api/trpc`，再由 Next **`rewrites`** 转发到 Fastify（见第 7 节），避免 CORS 与 cookie 域问题。

### 5.2 Server Component / Server Action：`lib/trpc/server.ts`

- 文件顶部 `'server-only'`，防止被客户端误引。
- `api()` 异步工厂返回 `createTRPCProxyClient<AppRouter>`：
  - 目标 URL：**`API_INTERNAL_URL`（默认 `http://localhost:3001`）+ `/trpc`**
  - 通过 `headers()` 读取当前请求的 **`cookie`** 并传入 link，实现与浏览器会话一致的后端鉴权。
- 用途：在 RSC 或 Server Action 中需要直连 API 服务、绕过 Next rewrites 时使用（当前仓库页面以客户端 tRPC 为主，此层为扩展能力）。

**约定**：业务 JSON 接口经 tRPC；**上传**使用 tRPC 返回的预签或直传 URL 后 `fetch` FormData（见 `speak` / `try` 页面）。

---

## 6. 认证（Auth.js）

- **配置入口**：根目录 `auth.ts`（非 `app/` 下），导出 `handlers`、`auth`、`signIn`、`signOut`。
- **Adapter**：`PrismaAdapter` + `@repo/db` 的 `prisma`。
- **会话策略**：`session: { strategy: 'jwt' }`（与数据库用户仍可通过 `authorize` 查 Prisma 对齐）。
- **Provider**：Credentials，校验逻辑使用 `@repo/shared` 的 `LoginInputSchema` + bcrypt 比对 `passwordHash`。
- **Callbacks**：在 JWT / session 中写入 `user.id`（`sub`）等，供业务使用。
- **根布局**：`await auth()` 将 `session` 传给 `SessionProvider`，客户端组件可使用 `next-auth/react`。
- **类型扩展**：`types/next-auth.d.ts` 声明 `Session['user']` 上的 `id` 等字段。

---

## 7. `next.config.mjs` 与反向代理

- **`transpilePackages`**：`@repo/shared`、`@repo/trpc`、`@repo/db`，保证 monorepo 包在 Next 编译链中可用。
- **`experimental.serverComponentsExternalPackages`**：将 `@prisma/client`、`bcryptjs` 等视为外部，避免不当打包。
- **`rewrites`**（开发典型场景）：
  - `/api/trpc/:path*` → `API_INTERNAL_URL/trpc/:path*`
  - `/api/upload`、`/api/upload/guest`、`/api/healthz` → Fastify 对应路径  

生产环境可由 nginx 做同类分流（仓库根目录部署文档中有说明）。

---

## 8. UI 与样式约定

- **Tailwind** 为主；组件类名合并使用 `lib/cn.ts`。
- **布局**：**允许**使用 `flex`/`inline-flex` 与 Tailwind `gap-*`（可与 `flex-wrap` 搭配）；亦可按需使用 `space-x-*` / `space-y-*` 或 margin（与仓库 `AGENTS.md`、`.cursor/rules/frontend.mdc` 一致）。
- **`components/ui/`**：按钮、卡片、输入等基础控件，新增复杂表单控件时可延续 shadcn 模式。

---

## 9. 与 monorepo 其他包的关系

| 包 | 在前端中的典型用途 |
|----|---------------------|
| `@repo/shared` | `ROUTES`、`LoginInputSchema`、`RegisterInputSchema`、`UPLOAD_CONSTRAINTS`、`AudioMimeType` 等 |
| `@repo/trpc` | **仅类型**：`import type { AppRouter } from '@repo/trpc'`（不在无关处作运行时依赖） |
| `@repo/db` | `auth.ts` 内 Prisma 客户端，供 NextAuth 适配器与登录校验 |

---

## 10. 环境变量（与架构相关）

| 变量 | 作用 |
|------|------|
| `AUTH_SECRET` | NextAuth 密钥 |
| `API_INTERNAL_URL` | `next.config` rewrites 目标；`lib/trpc/server.ts` 直连 Fastify 基址（默认 `http://localhost:3001`） |
| `VERCEL_URL` / `PORT` | `getBaseUrl()` 在服务端渲染场景下拼接站点 URL（Vercel 或本地端口） |

具体以部署文档与 `.env.example`（若存在）为准。

---

## 11. 扩展新功能时的建议路径

1. **新页面**：在 `app/` 下按是否需要登录选择 `(protected)` 或顶层路由；鉴权复制 `(protected)/layout.tsx` 模式或单独 `auth()` + `redirect`。
2. **新接口调用**：Client 用 `@/lib/trpc/shared`；服务端用 `@/lib/trpc/server` 的 `api()`。
3. **新表单字段**：在 `@repo/shared` 增加/复用 Zod schema，页面用 `zodResolver` 绑定，**勿在组件内复制业务结构**。
4. **异步任务 UI**：轮询 `useQuery` 的 `refetchInterval` 在终态关闭；`enabled` 与空 id 避免无效请求（参考 `speak` / `try`）。

---

## 12. 常用命令

```bash
# 在仓库根目录
pnpm --filter @app/web dev
pnpm --filter @app/web build
pnpm --filter @app/web typecheck
pnpm --filter @app/web lint
```

---

*文档随代码演进可更新；若与根目录 `AGENTS.md` 或 `.cursor/rules/frontend.mdc` 冲突，以仓库全局约定为准。*
