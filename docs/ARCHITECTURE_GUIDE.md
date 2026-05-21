# Spoken English Recognition 架构指南（人类可读版）

> 目标：把本项目的“业务架构 + 技术架构 + 工程化架构 + 运维架构 + Agent 执行架构”放在一份可读、可维护、可 onboarding 的文档里。  
> 读者：新同学、研发负责人、测试/运维、AI Agent 使用者。  
> 适用范围：当前主仓库代码与脚本（非历史版本）。

---

## 1. 项目是什么

这是一个面向英语口语练习的全栈系统，核心链路是：

1. 用户上传音频（登录或访客试用）。
2. API 创建转写任务并入队。
3. Worker 异步调用 ASR 提供方转写。
4. 前端轮询并展示 transcript、词级/段级时间轴与评分。

同时，项目在业务代码之外，包含了完整工程化体系：

- 质量门禁（`agent:gate` / `gate:pr` / `gate:release` / `gate:nightly`）
- CI 工作流（PR、发布、夜间）
- 容器化部署（Compose + nginx + TLS）
- 备份恢复与健康巡检
- AI Agent 的任务编排与范围治理

---

## 2. 系统全景架构

```mermaid
flowchart LR
  U[用户浏览器] --> W[Web\nNext.js 15 + React 19]
  W -->|tRPC /api/trpc| A[API\nFastify + tRPC]
  W -->|multipart /api/upload| A
  W -->|轮询任务状态| A

  A --> PG[(PostgreSQL 16)]
  A --> R[(Redis 7 / BullMQ)]
  A --> S[(对象存储\nMinIO / OSS)]

  R --> WK[Worker\nBullMQ Consumer]
  WK --> PG
  WK --> S
  WK --> ASR[ASR Provider\nmock / whisper / aliyun]
```

---

## 3. Monorepo 分层架构

```mermaid
flowchart TB
  subgraph apps
    WEB[apps/web\n前端应用]
    API[apps/api\n业务 API]
    WORKER[apps/worker\n异步任务执行]
  end

  subgraph packages
    SHARED[packages/shared\nSchema/常量/类型 单一事实源]
    DB[packages/db\nPrisma schema + 单例]
    ASRPKG[packages/asr\nASR Provider 抽象]
    TRPCPKG[packages/trpc\nAppRouter 类型导出]
    CFG[packages/config\n共享 TS 配置]
  end

  WEB --> SHARED
  WEB --> TRPCPKG
  WEB --> DB
  API --> SHARED
  API --> DB
  API --> ASRPKG
  WORKER --> SHARED
  WORKER --> DB
  WORKER --> ASRPKG
```

### 分层原则（关键）

- `packages/shared` 是请求/响应 schema 单一事实源。
- API 业务接口统一通过 tRPC 暴露。
- `PrismaClient` 只允许来自 `@repo/db` 单例。
- Web 调用业务接口统一走 `@/lib/trpc`（不裸调 `/trpc`）。

---

## 4. 运行时架构（开发 / 生产）

### 4.1 开发态（本地）

- Node 进程：`web`、`api`、`worker`
- Docker 依赖：`postgres`、`redis`、`minio`、`whisper-asr`
- API 与 Worker 共享 `LOCAL_UPLOADS_DIR`（避免一端写入、另一端读不到）

### 4.2 生产态（Compose）

```mermaid
flowchart TB
  INTERNET[Internet] --> NGINX[nginx\n80/443 Ingress]

  NGINX --> WEB[web container\nNext.js]
  NGINX --> API[api container\nFastify + tRPC]

  API --> PG[(postgres)]
  API --> REDIS[(redis)]
  API --> MINIO[(minio/oss endpoint)]

  WORKER[worker container] --> PG
  WORKER --> REDIS
  WORKER --> MINIO
  WORKER --> WHISPER[whisper-asr / aliyun]

  CERTBOT[certbot] --> NGINX
```

---

## 5. 应用内部架构

## 5.1 Web（`apps/web`）

- 框架：Next.js 15 App Router + React 19 + Tailwind + shadcn/ui
- 鉴权：Auth.js v5（JWT）
- 数据层：tRPC + TanStack Query
- 路由形态：
  - 公开：`/`、`/try`、`/login`、`/register`
  - 受保护：`/dashboard`、`/speak`（通过 `(protected)` layout 做 `auth()` 校验）

## 5.2 API（`apps/api`）

- 框架：Fastify + tRPC
- 模块域：`user`、`speech`、`rbac`
- 基础设施路由：`/healthz`、`/upload`、`/upload/guest`、音频/媒体代理读取
- 中间件：cookie、cors、helmet、multipart、Auth.js cookie 解密插件

```mermaid
flowchart LR
  REQ[HTTP 请求] --> F[Fastify app]
  F --> AUTH[auth plugin\n解析 Auth.js JWE cookie]
  F --> REST[基础设施路由\nupload/healthz/audio]
  F --> TRPC[tRPC Router\nuser/speech/rbac]
  TRPC --> SERVICE[Service 层]
  SERVICE --> DB[(Prisma / PostgreSQL)]
  SERVICE --> Q[(BullMQ / Redis)]
  SERVICE --> STORAGE[Storage 抽象]
```

## 5.3 Worker（`apps/worker`）

- 启动时按环境变量构造 ASR Provider（mock / whisper / aliyun）
- 消费队列 `transcribe`
- 状态流转：`pending -> processing -> succeeded/failed`
- 写回：`transcript`、`transcriptWords`、`transcriptSegments`、评分、错误信息

---

## 6. 核心业务时序

### 6.1 登录用户转写主链路

```mermaid
sequenceDiagram
  participant User as 用户
  participant Web as Web
  participant Api as API(tRPC/Fastify)
  participant Pg as PostgreSQL
  participant Redis as Redis/BullMQ
  participant Worker as Worker
  participant Asr as ASR Provider

  User->>Web: 选择音频并提交
  Web->>Api: speech.createUploadUrl
  Api-->>Web: uploadUrl + objectKey
  Web->>Api: POST /api/upload (multipart)
  Api-->>Web: 上传成功
  Web->>Api: speech.createTask(audioObjectKey)
  Api->>Pg: 创建 speech_tasks(pending)
  Api->>Redis: enqueue transcribe
  Api-->>Web: taskId

  loop 轮询
    Web->>Api: speech.getTask(taskId)
    Api->>Pg: 查询任务状态
    Api-->>Web: pending/processing/succeeded/failed
  end

  Worker->>Redis: 消费任务
  Worker->>Asr: transcribe(audio)
  Asr-->>Worker: transcript + words + segments + score
  Worker->>Pg: 更新任务为 succeeded
```

### 6.2 访客试用去重链路（`/try`）

```mermaid
sequenceDiagram
  participant Guest as 访客
  participant Web as Web(/try)
  participant Api as API
  participant Pg as PostgreSQL

  Guest->>Web: 选择文件
  Web->>Api: speech.guestResolveDedupBatch(hash/language/ref)
  Api->>Pg: 按 guestDedupKey 查询
  alt 命中 succeeded/inflight
    Api-->>Web: 复用既有 taskId/结果
  else 未命中
    Web->>Api: guestCreateUploadUrlBatch + guestCreateTaskBatch
    Api->>Pg: 新建 guest 任务并入队
    Api-->>Web: 新 taskId + guestSecret
  end
```

---

## 7. 数据架构（Prisma / PostgreSQL）

```mermaid
erDiagram
  User ||--o{ SpeechTask : owns
  User ||--o{ Account : has
  User ||--o{ Session : has
  User }o--o{ Role : assigned
  Role }o--o{ Permission : grants
  Permission ||--o{ Menu : guards

  User {
    string id PK
    string email UK
    string passwordHash
  }

  SpeechTask {
    string id PK
    string userId FK
    string guestSecret UK
    string status
    string audioObjectKey
    string audioUrl
    json transcriptWords
    json transcriptSegments
    float scoreAccuracy
    float scoreFluency
    float scorePronunc
  }

  Role {
    string id PK
    string code UK
    string name
  }

  Permission {
    string id PK
    string code UK
  }

  Menu {
    string id PK
    string code UK
    string path
    string permissionCode FK
  }
```

### 数据设计要点

- `SpeechTask` 同时支持登录任务与访客任务（`userId` 可空，访客依赖 `guestSecret`）。
- 访客去重依赖 `guestDedupKey`，优先复用已成功或进行中任务。
- transcript 既保留原始 ASR 产物，也支持用户保存版（marks/transcript/phonetics）。

---

## 8. ASR 适配架构

```mermaid
flowchart LR
  CALLER[API/Worker] --> FACTORY[createAsrProvider]
  FACTORY --> MOCK[mock provider]
  FACTORY --> WHISPER[whisper provider]
  FACTORY --> ALIYUN[aliyun provider]
```

- 通过 `packages/asr` 统一抽象，业务层不直接耦合厂商 SDK。
- `mock` 始终可用，保障本地开发与 CI 稳定。

---

## 9. 工程化架构（质量与 CI/CD）

### 9.1 质量门禁分层

| 层级 | 命令 | 内容 |
|---|---|---|
| 本地最小门禁 | `pnpm agent:gate` | `typecheck + lint + test:run` |
| PR 门禁 | `pnpm gate:pr` | 最小门禁 + `@critical` E2E |
| 发布门禁 | `pnpm gate:release` | 最小门禁 + 全量 E2E（含 `@full`） |
| 夜间巡检 | `pnpm gate:nightly` | 当前等价 release 门禁，可扩展覆盖率等策略 |

### 9.2 CI 工作流架构

```mermaid
flowchart LR
  TRIGGER[PR / Release / Nightly] --> INSTALL[pnpm install]
  INSTALL --> ENV[准备 .env + ASR_PROVIDER=mock]
  ENV --> SCOPE[自动判定 scope\nops/agent-ci-scope.mjs]
  SCOPE --> CHECK[范围校验\npnpm agent:scope:<scope>]
  CHECK --> GATE[执行 gate 脚本]
  GATE --> RESULT{是否通过}
  RESULT -- 是 --> PASS[可合并/可发布]
  RESULT -- 否 --> ART[上传失败产物\nplaywright-report/test-results/.ci-logs]
```

### 9.3 测试策略

- 单测：Vitest（api/web/worker/packages 分域）
- E2E：Playwright（desktop/tablet/mobile）
- 标签策略：
  - `@critical`：PR 必跑
  - `@full`：发布/夜间全量
- 覆盖目标清单单一事实源：`tests/quality/targets.yaml`

---

## 10. 运维与可用性架构

### 10.1 运维脚本能力

- 栈巡检：`ops/check-stack.sh`
- 备份恢复：`ops/backup-postgres.sh`、`ops/restore-postgres.sh`
- 基础设施脚本（含保留期清理 / 证书续期）：
  - `infra/scripts/backup-postgres.sh`
  - `infra/scripts/restore-postgres.sh`
  - `infra/scripts/renew-cert.sh`

### 10.2 TLS 与边缘入口

- nginx 负责入口路由分发（web/api/trpc/upload/audio）。
- TLS 方案为 `nginx.tls.conf` + certbot（`docker-compose.tls.yml`）。

### 10.3 发布与回滚原则

- 发布前必须通过 release 门禁。
- 优先保持数据库 schema 向后兼容，再滚动应用容器。
- 破坏性变更要求“先备份 + 可验证回滚”。

---

## 11. 安全与权限架构

- 身份鉴权：Auth.js v5（JWT）+ Fastify 侧 JWE cookie 解密。
- 接口权限：
  - `publicProcedure`：匿名可访问
  - `protectedProcedure`：必须登录
  - `permissionProcedure`：按 RBAC 权限码控制
- 最小暴露面：业务接口走 tRPC；REST 仅保留基础设施路由。
- 环境变量通过 `config/env.ts` + Zod 校验集中治理。

---

## 12. AI Agent 执行架构（研发流程层）

项目内置了 AI Agent 的“执行控制层”，包括：

1. 状态机工作流（S0-S5）
2. 机读任务编排（`agents/agent-orchestration.tasks.yaml` + 子域 tasks）
3. 变更范围治理（`agent:scope:*` + 脚本）
4. 质量门禁（`agent:gate` 与 PR/release/nightly）

```mermaid
stateDiagram-v2
  [*] --> S0
  S0: S0 上下文确认
  S1: S1 需求结构化(Spec)
  S2: S2 任务计划
  S3: S3 实施执行
  S4: S4 验证门禁
  S5: S5 交付报告
  S0 --> S1
  S1 --> S2
  S2 --> S3
  S3 --> S4
  S4 --> S5
  S4 --> S3: 门禁失败回退
```

---

## 13. 架构事实源索引（建议阅读顺序）

1. `ARCHITECTURE.md`（全局架构主文档）
2. `apps/web/ARCHITECTURE.md`（前端内部架构）
3. `apps/worker/ARCHITECTURE.md`（Worker 内部架构）
4. `apps/api/src/*`（API 实际实现与边界）
5. `packages/db/prisma/schema.prisma`（数据模型）
6. `.github/workflows/*.yml` + `ops/*.sh`（CI 与门禁）
7. `docs/DEPLOYMENT_CHECKLIST.md` + `DEPLOYMENT.md`（部署运维）
8. `AGENTS.md` + `agents/workflow.md`（AI Agent 执行架构）

---

## 14. 演进建议（下一步）

- 增加“架构决策记录（ADR）”目录，记录关键选型变更（如 ASR provider 策略、存储策略切换）。
- 为关键链路补一张“异常处理图”（上传失败/队列失败/ASR 超时）并绑定告警策略。
- 将本指南中的架构图纳入 CI 校验（比如 markdown lint + mermaid 渲染检查）。

