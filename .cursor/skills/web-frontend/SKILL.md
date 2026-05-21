---
name: web-frontend
description: Implements or modifies UI in apps/web using Next.js 15 App Router, React 19, Tailwind, shadcn/ui, TanStack Query, Auth.js v5, and tRPC. Use when editing pages under apps/web, adding forms, data fetching, protected routes, or styling; triggers include Next.js frontend, App Router, tRPC client, shadcn, or apps/web.
---

# 本仓库前端 Skill（`apps/web`）

## 先读约定

- 更细的规则见仓库 [`.cursor/rules/frontend.mdc`](../../rules/frontend.mdc)；全局栈与禁令见根目录 [`AGENTS.md`](../../../AGENTS.md) 第二节、第四节第 1～3、11 条（含 CSS / flex+gap 约定）。
- Toast 与错误展示：`frontend.mdc` 中 **「错误与 Toast」**：真实错误进 toast、`messageFromUnknown`、少写死万能话术。

## 技术栈（勿擅自替换）

Next.js 15 **App Router**、React 19、TypeScript strict、Tailwind CSS、**shadcn/ui**（`components/ui/`）、**TanStack Query**、**Auth.js v5**、**tRPC v11** + **superjson**。

## 组件与 shadcn/ui（Agent 默认）

- **默认**：表单与交互控件优先使用 `apps/web/components/ui/` 下已有 shadcn 组件（`Button`、`Input`、`Card`、`Label` 等）。
- **缺件时**：在 `apps/web` 目录执行官方 CLI 添加（例如 `pnpm dlx shadcn@latest add dialog`），生成到 `components/ui` 后引用；与 Tailwind 主题、`cn()` 工具保持一致。
- **不要**：在页面里用大量任意 class 手写「看起来像」设计系统的按钮/输入框/弹层，除非有明确理由且写在注释或 PR 说明中。
- **确认框**：优先 `@/components/confirm-dialog`；若后续用 CLI 安装了 `alert-dialog`，应收敛到单一封装以免分叉。

| 场景 | 做法 |
|------|------|
| Client Component | `import { trpc } from '@/lib/trpc/shared'`，使用 `trpc.<router>.<proc>.useQuery/useMutation`（由 `TrpcProvider` 提供 React Query） |
| Server Component / Server Action | `import { api } from '@/lib/trpc/server'`，`await api().<router>.<proc>.query/mutate(...)`；依赖 `API_INTERNAL_URL` 直连 Fastify 并透传 `cookie` |

**禁止**：为业务接口写 `fetch('/api/trpc/...')`、`fetch('/trpc/...')` 或裸 axios 调 tRPC。

**例外（基础设施）**：multipart 上传到 Next 反代的 **`/api/upload` / `/api/upload/guest`** 可使用 `fetch`，并按需 `credentials: 'include'`（登录用户上传）；这是仓库明确允许的直传，不是业务 JSON API。

## 类型与 `@repo/trpc`

- `AppRouter` 仅从 `@repo/trpc` 做 **type-only** 消费；勿把 `@repo/trpc` 当运行时包在无关处导入。

## 表单与校验

- 使用 `react-hook-form` + `@hookform/resolvers/zod`。
- **input schema 一律从 `@repo/shared` 引入**（如 `RegisterInputSchema`），禁止在组件内复制 `z.object(...)` 定义业务结构。

## 路由与鉴权

- 页面放在 `app/`；受保护布局在 Server Component 里 `auth()`，未登录 `redirect`（见 `app/(protected)/layout.tsx` 模式）。
- 路由常量用 `@repo/shared` 的 `ROUTES`，避免魔法字符串。

## 目录

- `app/` — 路由与 layout
- `components/` — 业务复用组件；`components/ui/` — shadcn
- `lib/` — 工具与 tRPC 封装
- `hooks/` — 自定义 hooks

## 样式

- 以 **Tailwind** 为主；**允许** `flex`/`inline-flex` + `gap-*`（可与 `flex-wrap` 搭配）；需要时也可用 `space-x-*` / `space-y-*` 或 margin（与 `AGENTS.md`、`.cursor/rules/frontend.mdc` 一致）。

## 异步识别类页面

- 创建任务后轮询 `getTask` / `guestGetTask` 时，用 `refetchInterval` 在终态（`succeeded` / `failed`）关闭；注意 `enabled` 与空 id 避免无效请求。

## 常用命令

```bash
pnpm --filter @app/web dev
pnpm --filter @app/web typecheck
```

## 自检（改完过一遍）

- [ ] 业务数据是否只经 `trpc` / `api()`？
- [ ] 新表单字段是否已有 `@repo/shared` schema，若无是否先加 shared 再绑表单？
- [ ] 是否误在 Client 使用 Node API，或在 RSC 使用 hooks？
- [ ] 样式是否与 `frontend.mdc` / `AGENTS.md` 第四节第 11 条一致（含 flex+gap 可用）？
