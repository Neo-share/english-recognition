# Agent 工作流执行规范（机读优先）

**受众**：本仓库内执行任务的 AI Agent。  
**目标**：可执行（每步有动作）、可判定（有通过条件）、可回滚（失败路径明确）、可审计（S5 含证据）。

---

## A. 路由：本次对话要不要走全流程？

| 条件 | 行为 |
|------|------|
| **会修改本仓库代码**（或用户要求按本工作流交付） | 必须从 **S0** 起按序推进至 **S5**；S3 之后 **必须** 跑通 **S4** 才能宣称完成。 |
| **纯问答、只读代码、不改库** | 不必跑 `pnpm agent:gate`；仍建议完成 **S0** 级别的上下文确认（根目录、分支、worktree）再回答，避免越权改路径。 |

---

## B. 状态机（唯一合法顺序）

```text
S0 上下文确认
  -> S1 需求结构化（Spec）
  -> S2 任务计划（Task Plan）
  -> S3 实施（Implement）
  -> S4 验证门禁（Verify）
  -> S5 交付报告（Report）
```

**硬规则**

- **禁止跨状态**：例如未完成 S2 不得进入 S3 写业务改动（见下文 **S1/S2 豁免**）。
- **任一状态失败**：回到其 **直接前置** 状态修复后，再重新向前推进。
- **禁止带红交付**：测试/类型/lint 未通过不得写「已完成」。

### B.1 外部交互前环境自检（强制）

在智能体通过 **Shell、包管理器、Prisma、Docker、HTTP 客户端或 MCP 等**，执行**任何可能依赖外部环境**的操作之前，须先完成自检并在对话中给出**可核查的结论**（就绪 / 未就绪与依据）；**未就绪时不得盲目重试**同一类外部命令，应先说明阻塞原因、建议用户操作或申请所需运行权限（如网络沙箱）。

**「外部交互」典型范围（非穷举）**

- **数据库**：`pnpm db:migrate`、`pnpm db:seed`、`prisma migrate`、`prisma db push`、`prisma studio` 等依赖 `DATABASE_URL` 与 PostgreSQL 可达。
- **包与 registry**：`pnpm install` / `npm install` 等依赖网络与 registry。
- **容器**：`docker`、`docker compose` 等依赖本机 Docker 守护进程与 compose 上下文。
- **出站网络**：`curl`/`wget`、需下载资源的构建/测试脚本；在受限沙箱中执行时尚须满足工具所声明的 **network / full_network** 等权限。
- **MCP / 外部 API**：调用会访问宿主网络或第三方服务的 MCP 工具前，确认服务可用与鉴权就绪。
- **Playwright / E2E**：`pnpm test:e2e:preflight --ensure-browsers` 可能触发 `playwright install`（出站下载）；裸 `pnpm exec playwright test` 还依赖本机浏览器缓存与 Node 版本。

**一般不排除（视为非「外部交互」前置硬门槛）**

- 仅读取本仓库工作区内的文件、或纯本地只读 Git 元数据查询（如 `git rev-parse`、`git status`），且不触发上述依赖时，**不要求**按本节做全套自检；若后续命令链即将进入外部交互，仍须在**该链第一条外部命令前**完成自检。

**最小自检清单（按即将执行的命令勾选）**

| 依赖类型 | 自检要点 |
|----------|----------|
| PostgreSQL | `.env` 中 `DATABASE_URL` 主机/端口/库名与运行环境一致；本机开发常见为 `localhost:5432` 上服务已启动（参见 `docs/troubleshooting/db-migrate/README.md`）。 |
| 网络 / registry | 是否需要出站网络；沙箱是否已授权；代理或离线镜像是否影响安装。 |
| Docker | `docker` 是否可用；目标 compose 文件路径与 project name 是否正确。 |
| MCP / 密钥 | 相关 MCP 是否已配置；密钥/Token 是否由用户在环境中提供。 |
| Playwright / E2E | 见下文 **B.1a**；`PLAYWRIGHT_BROWSERS_PATH` 若设置，须指向已安装浏览器缓存。 |

**未就绪时的处理**

- 在对话中明确 **阻塞原因**（例如 `P1001` 无法连接数据库）与 **建议下一步**（例如先 `docker compose -f docker-compose.dev.yml up -d postgres`）。
- 若任务在无该依赖时仍可推进（例如仅 `pnpm db:generate`），可改走不连库路径并注明差异。
- 禁止以「多试几次」代替根因修复或用户侧环境准备。

**与 S0–S5 的关系**：本节与 **B** 状态机**并行遵守**；**S3**/**S4** 中首次触发外部交互前必须满足本节；**S0** 若已能识别外部依赖，可将结论写入 **S0 需求上下文包** 以减少重复自检。

### B.1a E2E（Playwright）前环境自检（Agent 强制）

- **裸 `pnpm exec playwright test …`**：在首次执行 **之前**，必须先成功执行 **`pnpm test:e2e:preflight --ensure-browsers`**（与 `pnpm test:e2e:ensure-browsers` 等价；浏览器已就绪时仅做本地校验，通常不触发下载），并在对话中给出可核查结论（例如「E2E 环境：preflight 通过」）。
- **`pnpm test:e2e` / `pnpm test:e2e:critical` / `pnpm test:e2e:ui`**：脚本首部已串联 **`--ensure-browsers`**，**视为已满足**本节对「Node + Chromium 可执行」的自检要求；**S4 证据**中须写明实际执行的 `pnpm` 命令。
- **`pnpm gate:pr` / `pnpm gate:release` / `pnpm gate:nightly`**：由 **`ops/run-gate-*.sh`** 在 **`ci-e2e-stack` 起栈之前**执行 **`pnpm test:e2e:preflight --ensure-browsers`**；Agent **不得**绕过这些脚本擅自先起栈再跑 Playwright。
- **`pnpm test:e2e:preflight`**（无 `--ensure-browsers`）：仅检查、失败时不自动安装；适合确认环境是否已备好。

**禁止**：在未满足以上任一路径的情况下直接裸跑 **`pnpm exec playwright test`**。

---

## C. 全局禁止（违反即视为流程错误）

- 跳过验证直接宣告任务完成。
- 测试失败仍描述为「基本通过」或等效弱化表述。
- 在需要用户确认 Spec / 任务拆分的场景下，未确认即跨阶段写库代码（无豁免时）。
- 触发「强制人工确认」条件时擅自收尾（见 **H. S5**）。
- **CI 环境**对仓库做自动提交、自动打补丁，或把会 **写回源码树** 的修复步骤当门禁手段（见 **I. CI 与开发环境**）。

---

## D. 命令速查（复制执行）

**S4 最小门禁（必须至少成功一次才可宣称完成）**

```bash
pnpm agent:gate
```

**S4 推荐：机械修验优先（含自动可修项 + gate）**

```bash
pnpm agent:s4:mechanical-loop
```

`pnpm agent:gate` 当前等价于：`pnpm typecheck && pnpm lint && pnpm test:run`（以 `package.json` 为准）。

**S3 后按改动范围的 scope 校验（改代码后必做）**

1. `pnpm agent:scope:auto`（输出一行 JSON：`scope`、`reason`）。
2. 再执行 `pnpm agent:scope:<scope>`，其中 `<scope>` 为上一步 JSON 的 `scope`（如 `web`、`api`、`all`）；与 CI `agent-ready-gate` 中「Detect scope → Run scope check」一致。

```bash
pnpm agent:scope:auto
pnpm agent:scope:web   # 示例：仅当 JSON 中 scope 为 web 时
pnpm agent:scope:api
pnpm agent:scope:worker
pnpm agent:scope:backend
pnpm agent:scope:contract
pnpm agent:scope:all
```

**补充门禁（按需 / PR / 发布）**

```bash
# 跑 gate 或任意 E2E 前（若未通过 gate 脚本编排，须手动先执行一次）
pnpm test:e2e:preflight --ensure-browsers

pnpm gate:pr          # PR：含 @critical E2E 等（脚本内已含 E2E 前自检）
pnpm gate:release     # 发布
pnpm gate:nightly     # 夜间 / 全量 Playwright 等
```

**S2 机读编排入口（进入 S2 后必读）**

- `agents/agent-orchestration.tasks.yaml`
- 其 `task_catalog` 所列 `agents/tasks/*.tasks.yaml`

---

## E. 文档优先级（冲突时）

1. `AGENTS.md`
2. `agents/workflow.md` + `agents/engineering-rules.md`
3. 其他 `agents/*`
4. `docs/*`：默认 **不作为** 执行规范主输入（仅补充/背景）。

---

## F. 分阶段执行卡（S0–S5）

每张卡统一字段：**输入 / 执行清单 / 输出 / 通过 / 失败回退 / 关联命令**。

### F.0 S0 — 上下文确认

| 字段 | 内容 |
|------|------|
| **输入** | 用户原始需求；当前仓库路径、分支、是否 worktree。 |
| **执行清单** | ① 确认仓库根目录与当前分支。② 判断是否 worktree，锁定可改目录范围（见 `.cursor/rules/worktree.mdc`）。③ 读 `AGENTS.md`、`agents/README.md`。④ 读 `ARCHITECTURE.md`、`agents/project-baseline.md`。⑤ 需求含糊时做 **最小澄清** 并记下边界。⑥ 若已能判断任务将依赖 **B.1** 所列外部资源，将依赖与自检结论（或「待 S3/S4 前自检」）写入上下文包。 |
| **输出** | **`S0 需求上下文包`**：原始需求；澄清结论（若有）；约束边界（scope、worktree、禁改目录）；`root / branch / scope / 任务类型`。 |
| **通过** | 上下文包已具备，且 Agent 自知修改边界。 |
| **失败回退** | 信息不足 → 补问或只读探索 → 重产上下文包。 |
| **命令** | 无强制命令；可用 `git rev-parse --show-toplevel`、`git branch --show-current` 辅助。 |

### F.1 S1 — 需求结构化（Spec）

| 字段 | 内容 |
|------|------|
| **输入** | `S0 需求上下文包`。 |
| **执行清单** | 产出技术 Spec，至少含：功能目标与验收标准；影响层（`shared` / `db` / `api` / `worker` / `web`）；风险与边界；是否多 Agent。 |
| **输出** | **`S1 Spec`**（可内嵌在对话中，结构清晰即可）。 |
| **通过** | 用户确认 Spec；**或** 用户 **明确要求直接执行 / 跳过细化 Spec**（仍建议输出 **极简 Spec 要点** 再动手）。 |
| **失败回退** | 信息不足 → 提问补齐 → 回到 S1。 |
| **命令** | 无。 |

### F.2 S2 — 任务计划（Task Plan）

| 字段 | 内容 |
|------|------|
| **输入** | 已通过的 S1 Spec（或等效授权）。 |
| **执行清单** | ① 识别集成点：契约、共享类型、数据流。② 拆任务：集成项 + 业务子任务。③ 选模式：单 Agent 串行 / 多 Agent 串行 / 多 Agent 并行。④ 为每子任务定义 **最小 verify 命令** 与完成判定。⑤ **先读** `agents/agent-orchestration.tasks.yaml`，再读 `task_catalog` 中 `agents/tasks/*.tasks.yaml`。⑥ 需要时把任务落到 `*.tasks.yaml` 结构（inputs/outputs/verify/rollback）。 |
| **输出** | **`S2 任务计划`**：任务列表、执行模式、每步 verify、风险与依赖。 |
| **通过** | 用户确认拆分与模式；**或** 用户授权 **「S2 免确认 / 直接实现」**（授权后 **不得** 停在等待确认而不进入 S3）。 |
| **失败回退** | 依赖冲突或边界不清 → **S1** 调整 Spec。 |
| **命令** | 无全局强制；子任务 verify 见各 `*.tasks.yaml`。 |

### F.3 S3 — 实施（Implement）

| 字段 | 内容 |
|------|------|
| **输入** | S2 任务计划。 |
| **执行清单（简版路径）** | 对齐意图 → 实现改动 → **在运行任何外部交互命令前完成 `B.1` 环境自检** → 自检（类型/局部 lint）→ 用户确认（若需要）→ 准备进入 S4。 |
| **执行清单（复杂路径）** | 对齐意图 → **在运行任何外部交互命令前完成 `B.1` 环境自检** → **先补失败用例**（红测）→ 实现 → 自检 → 用户确认（若需要）→ 准备进入 S4。 |
| **工程约束** | Procedure 只编排，业务下沉 service；Schema 仅在 `packages/shared/schemas`；前后端默认 tRPC；禁止提交 `console.log`、临时调试、未清理 TODO。 |
| **输出** | 落库代码/配置改动；**不**宣称完成（完成在 S4+S5）。 |
| **通过** | 自检无低级错误，且已准备跑 **F.4**。 |
| **失败回退** | 设计推翻 → 回到 **S2** 或 **S1**。 |
| **命令** | 改动后：`pnpm agent:scope:auto`，再按 JSON 中的 **`scope`** 执行 `pnpm agent:scope:<scope>`（不得只跑 auto 而跳过第二步）。 |

### F.4 S4 — 验证门禁（Verify）

| 字段 | 内容 |
|------|------|
| **输入** | S3 产生的改动。 |
| **执行清单** | ① 若即将运行的门禁或子命令属于 **`B.1`** 所指外部交互（含可能触发的 `pnpm install`、数据库相关测试等），**先完成 `B.1` 环境自检**再执行。② 优先 `pnpm agent:s4:mechanical-loop`（失败则读日志）。③ 仍失败则进入 **I 节** 认知闭环：改代码 → 再回到②。④ PR 级/发布级按需补 **D 节** 其他 gate。⑤ 凡执行 E2E / Playwright，须遵守 **`B.1a`**（`pnpm test:e2e:preflight --ensure-browsers` 或 gate/`pnpm test:e2e*` 已封装等价的命令链）。⑥ 前端大改按需补 E2E/视觉验证。 |
| **输出** | 终端/日志中的 **通过证据**（命令 + 成功结果摘要）。 |
| **通过** | `pnpm agent:gate` 已成功 **至少一次**，或由 `pnpm agent:s4:mechanical-loop` **0 退出码** 带出等价通过；无新增阻断级问题。 |
| **失败回退** | 分类：逻辑/视觉/性能等 → **S3** 修复 → 重跑 S4。 |
| **命令** | 见 **D 节**；禁止未跑通 gate/机械闭环即宣称 S4 通过。 |

### F.5 S5 — 交付报告（Report）

| 字段 | 内容 |
|------|------|
| **输入** | 已通过 S4 的改动与证据。 |
| **执行清单** | ① 改动摘要（做什么、为何）。② 影响范围（文件/模块）。③ 验证证据（跑了哪些命令、结果）。④ 风险与后续建议。⑤ 多 Agent 时输出 **交接块**（格式见 `docs/visual-work-flow/MULTI_AGENT_WORKFLOW.md` 附录，若仓库仍保留该模板）。 |
| **输出** | **`S5 交付报告`**（对话内完整给出）。 |
| **通过** | 用户明确「通过」再收尾；**或** 用户声明 **`【免审核】`** 且不触发强制人工确认条件。 |
| **失败回退** | 用户要求修改 → 回到 **S3/S4** 相应位置。 |
| **命令** | 无新增。 |

---

## G. S1/S2 与写代码的豁免边界（防歧义）

- **无**用户确认 Spec、**无**「直接执行 / S2 免确认」类声明时：**不得**从模糊需求直接长期写库跳过 S1/S2。
- 用户已确认 Spec 或已授权免确认：**必须**进入 S3，且 **不得**在 S2 无意义等待。

### G.1 同会话细化需求（Follow-up）

当**同一会话**内出现对**已交付或进行中**需求的补充、调整或小步优化（例如「折叠图标加 Tooltip」「改交互细节」），且该会话**已走过工作流**（用户说过「按工作流 / workflow / S0–S5」、启用 `workflow-driven-requirements` Skill、或已完成过 S1 Spec）时：

**默认最低路径**（用户**无需**再次声明「按工作流」）：

| 阶段 | 要求 |
|------|------|
| **极简 S1** | 对话内列出 **2～5 条**验收要点（可标「S1 补录」）；无新歧义、无跨层（如 shared/db/api）扩张时**不必**等待用户二次确认 |
| **S2** | 可省略完整任务拆分；改动点 ≤3 且 verify 明确时，在 S1 要点中写明 verify 即可 |
| **S0** | 可引用既有 **S0 需求上下文包**，不必全量重做 |
| **S3** | 按极简 S1 实施；纯问答、无落库则跳过 |
| **I.0** | 本轮若有 **S3 代码落库**，**必须** `pnpm agent:scope:auto` → `pnpm agent:scope:<scope>` |
| **S4** | **必须**至少一次成功 `pnpm agent:s4:mechanical-loop` 或 `pnpm agent:gate`，方可宣称该 follow-up 完成 |
| **S5** | 用简短段落给出本轮改动与验证证据（可与上一轮合并，但须能区分 follow-up） |

**硬规则（防「小改动」漂移）**：

- **不得**以「延续上一轮」「改动很小」「同一功能细化」为由跳过 **极简 S1**、**I.0**（有落库时）或 **S4**。
- **不得**在未跑通 S4 的情况下宣称 follow-up 已完成。

**显式豁免**（须在对话中记录范围与风险）：

- 用户明确声明，例如：「免 S4」「仅解释不写代码」「跳过 S1 直接改」——仅在该声明覆盖的范围内豁免；未点名的阶段仍走默认最低路径。
- 用户要求 **补工作流 / retroactive workflow** 时：对已落库的 follow-up 补跑 **极简 S1（补录）+ I.0 + S4 + S5**，S3 以既有代码为准。

---

## H. 强制人工确认与 `【免审核】`

- 含审批、自动回滚、高风险标记的任务：以 `agents/tasks/*.tasks.yaml` 与 orchestration 中 `high_risk_requirements` 为准。
- 默认 **等待用户明确通过** 再收尾；仅 **`【免审核】`** 且不触发高风险/强制确认规则时，可自动收尾。

---

## I. 自主执行覆盖（S2–S4 默认策略）

本节是 **B–F** 中 S2–S4 的 **默认强化**：Spec 已成立后，Agent 应主动完成计划、实现、门禁与修验闭环。

### I.0 改代码后的范围校验（必做；与 CI 对齐）

与 `agents/commands-checklist.md` DoD、`agents/agent-orchestration.tasks.yaml` 中 `execution_policy.scope_workflow` 一致：

1. **`pnpm agent:scope:auto`**：读取终端输出的一行 JSON（字段 `scope`、`reason`）。
2. **`pnpm agent:scope:<scope>`**：将 `<scope>` 替换为上一步 JSON 的 `scope`（如 `web`、`api`、`all`），执行对应脚本直至 0 退出码。

**硬规则**：**不得**只执行 `agent:scope:auto` 而跳过 **`agent:scope:<scope>`**；与 GitHub `agent-ready-gate` 中「Detect scope → Run scope check」同序。

### I.1 CI 与开发环境职责（硬边界）

| 环境 | 职责 |
|------|------|
| **CI（如 GitHub Actions）** | 拉代码、装依赖、跑门禁/scope、上传报告或 artifact。**不得**自动提交、自动打补丁，或运行以 **写回源码树来修红** 为目的的步骤（例如不把 `pnpm check` / `pnpm agent:s4:mechanical-loop` 当作 CI 内修复手段）。 |
| **开发环境**（本机、授权 worktree、IDE 内 Agent） | 承担全部业务与配置修改；承担 **机械修验** 与 **认知修验**（见下）。 |

### I.2 机械层 vs 认知层

| 层级 | 承担者 | 能力 |
|------|--------|------|
| **机械 auto-fix** | 仓库脚本（如 `pnpm check`、S4 机械闭环） | 在**本地**处理 Biome 等可自动修复项；**不**保证修复业务逻辑、类型语义、失败断言；**不在 CI** 中作为写库手段。 |
| **认知 auto-fix** | Agent | 读 `typecheck` / `lint` / `test:run` 报错，改代码，再跑 **D 节** 命令直至通过或触顶。 |

### I.3 S4 默认修验顺序与停轮规则

0. 若本轮含 **S3 代码落库** 且尚未完成 **I.0** 两步范围校验：**先完成 I.0**，再继续以下步骤。若即将执行的门禁或子命令属于 **`B.1`** 外部交互，**先完成 `B.1` 环境自检**。若即将执行 **E2E / Playwright**，还须遵守 **`B.1a`**。
1. 执行 `pnpm agent:s4:mechanical-loop`（内部含机械修复与 `pnpm agent:gate`；轮次上限以 `ops/agent-s4-mechanical-loop.mjs` 或 `package.json` 脚本为准）。
2. 若仍失败：Agent 根据报错改代码 → 若产生新的 **S3 落库**，先补 **I.0** → 回到步骤 1。
3. **同一根因连续 15 轮** 仍失败：**停止**闭环，输出已执行命令、关键日志、需人工决策的原因（环境变量、密钥、产品决策、疑似 flaky 等）。
4. **禁止**在未成功 `pnpm agent:gate`（或机械闭环 0 退出码）时宣称任务完成。

### I.4 与 **C. 全局禁止** 的关系

本节 **不豁免** **C**：不得伪造通过、不得跳过验证宣称完成；**H** 仍约束收尾方式。

---

## J. 与其他文档的关系（只读参考）

| 文档 | 用途 |
|------|------|
| `ARCHITECTURE.md` | 系统架构事实源。 |
| `agents/engineering-rules.md` | 工程硬约束。 |
| `agents/commands-checklist.md` | 命令与 DoD 清单。 |
| `docs/visual-work-flow/*`、`docs/WORKFLOW_GUIDE.md` | 背景与示例；**不替代** 本文件；Agent **默认不读取** 作为执行输入。 |

---

**执行顺序记忆**：先 **A** 判定是否走全链路 → **B** 状态机 → 遇外部交互前 **B.1** 自检 → 改代码则 **D** 命令烂熟 → **S3 落库后须完成 I.0 两步 scope** → 按 **F.0–F.5** 推进 → 同会话 follow-up 看 **G.1** → 自主策略看 **I**（含 **I.3** 机械修验顺序）。
