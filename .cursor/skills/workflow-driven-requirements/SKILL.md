---
name: workflow-driven-requirements
description: 强制按本仓库 agents/workflow.md 的 S0–S5 状态机执行需求（先上下文与 Spec、再任务计划、再实现、再门禁、再交付报告），禁止未确认即跨阶段写代码。在用户说「按工作流」「走 workflow」「S0–S5」「严格流程」「agent 工作流」「需求按规范执行」或 @ 本 skill 时启用。
---

# 需求按工作流执行（S0–S5）

## 何时启用

用户在以下任一情况提需求时，**必须先完整阅读本 Skill**，再按阶段执行（不可直接跳到改代码，除非用户给出 workflow.md 允许的显式豁免，见文末）：

- 明确要 **按工作流 / workflow / S0–S5 / 状态机** 做需求；
- 要求 **Spec → 计划 → 实现 → 验证 → 报告** 全套；
- 提到 **agents/workflow**、**agent-orchestration**、**门禁** 与需求一并交付；
- 使用 `@workflow-driven-requirements` 或等价方式绑定本 Skill。

## 权威文档（按顺序读）

1. 仓库根目录 `AGENTS.md`（总入口与强制约束摘要）
2. `agents/README.md`（选读路径与索引）
3. **`agents/workflow.md`**（主状态机：唯一执行顺序与禁止事项）
4. `agents/engineering-rules.md`（工程硬约束）
5. **进入 S2 起**：`agents/agent-orchestration.tasks.yaml`，再按其 `task_catalog` 读 `agents/tasks/*.tasks.yaml`
6. 验证与命令细节：`agents/commands-checklist.md`

> `docs/visual-work-flow/*` 等仅作背景；**不替代** `workflow.md`（与 AGENTS 优先级一致）。

## 状态机（必须遵守）

来自 `workflow.md`，**禁止跨状态跳转**（例如未完成 S2 不得进入 S3）：

```text
S0 上下文确认 → S1 需求结构化（Spec）→ S2 任务计划 → S3 实施 → S4 验证门禁 → S5 交付报告
```

## 各阶段最小产出（对话中显式写出）

### S0 上下文确认

- 用命令或已知信息确认：`git rev-parse --show-toplevel`、`git branch --show-current`；判断是否 worktree（见 `.cursor/rules/worktree.mdc`），写明 **可改目录边界**。
- 输出 **`S0 需求上下文包`**：原始需求、澄清结论（如有）、约束边界、`root / branch / scope / 任务类型`。

### S1 需求结构化（Spec）

- 输出技术 **Spec**：功能目标、**验收标准**、影响层（shared / db / api / worker / web）、风险与边界、是否多 Agent。
- **暂停**：等待用户确认 Spec，或用户声明「Spec 已确认 / 按此 Spec 执行」（与 `workflow.md` S1 通过条件一致）。

### S2 任务计划

- 仅在 S1 通过后进入。
- 读取 **`agents/agent-orchestration.tasks.yaml`** 与子域 **`agents/tasks/*.tasks.yaml`**；拆分任务、执行模式（单 Agent / 多 Agent）、每步 **verify** 与回滚思路。
- **暂停**：等待用户确认任务拆分与执行模式（除非用户已一次性授权「S1+S2 均按你草案执行」且未引入新歧义）。

### S3 实施执行

- 仅在 S2 通过后进入；遵守 `workflow.md` 实施约束（tRPC、schema 位置、service 分层等）。
- **外部交互前**：在运行任何依赖网络、数据库、Docker、出站请求或 MCP 外部服务的命令之前，须先按 `workflow.md` **`B.1`** 完成环境自检并给出结论；未就绪时说明阻塞与建议，不得盲目重试。
- **E2E / Playwright 前**：须遵守 `workflow.md` **`B.1a`**（裸 `playwright test` 前须 `pnpm test:e2e:preflight --ensure-browsers`；优先 `pnpm test:e2e*` / `pnpm gate:*`）。
- 复杂任务优先 **先补失败用例再实现**（见 `workflow.md`「复杂任务」分支）。

### S4 验证门禁

- 在运行 `pnpm agent:gate` / `pnpm agent:s4:mechanical-loop` 等可能触发 **B.1** 所列依赖的命令前，先完成 **`B.1` 环境自检**（若适用）。
- 在运行 **`pnpm test:e2e*`**、**`pnpm gate:pr`**、**`pnpm gate:release`**、**`pnpm gate:nightly`** 或裸 **`pnpm exec playwright test`** 前，须遵守 **`B.1a`**（见 `workflow.md`）。
- 至少运行：`pnpm agent:gate`（等价 `typecheck && lint && test:run`，以仓库当前脚本为准）。
- 按改动范围补充：`pnpm agent:scope:<scope>`（见 `agents/workflow.md` **D. 命令速查** 与 orchestration）。
- **禁止**在门禁未通过时宣称完成。

### S5 交付报告

- 改动摘要、影响范围、**验证证据**（命令与结果）、风险与后续建议；多 Agent 场景附加交接说明（格式见 `docs/visual-work-flow/MULTI_AGENT_WORKFLOW.md` 附录，按需查阅）。

## 与「小改动 / 修 Bug」路径的关系

`agents/README.md` 的 **路径 B（修 Bug / 小改动）** 可略读 workflow，但**本 Skill 一旦启用**，一律走 **路径 A + 全状态机**，不得以「改动小」为由跳过 S1/S2；若用户只想快速修一行，应请用户 **关闭本 Skill** 或明确 **豁免**（见下）。

## 显式豁免（仅在用户说清楚时允许）

- **`workflow.md` 已写**：S1 可在用户「明确要求直接执行」时跳过细化 Spec 的反复——但仍建议输出**极简 Spec 要点**再动手，避免歧义。
- 用户声明 **`【免审核】`** 时的收尾规则以 `workflow.md` **H**、**F.5** 为准。
- 用户明确 **「仅执行 S0+S3+S4+S5，跳过 S1/S2」** 时，须在回复中记录 **豁免原因与风险**，否则仍默认全阶段。

## 同会话细化需求（Follow-up）

本 Skill 启用后，**同一会话**内对进行中/已交付需求的补充（如「再加 Tooltip」）默认走 `workflow.md` **G.1** 最低路径：

- **必须**：极简 S1（2～5 条验收要点）+ 有落库时的 **I.0** + **S4**（`agent:gate` 或 `agent:s4:mechanical-loop`）
- **可省略**：S0 全量重做、S2 完整拆分（verify 写在 S1 即可）
- **不得**以「改动小 / 延续上一轮」跳过 S1、I.0 或 S4
- 用户说 **「补工作流」**：对已落库的 follow-up 补 **S1 补录 + I.0 + S4 + S5**
- 仅当用户**明确豁免**（如「免 S4」）时方可跳过对应阶段，并须在对话中记录范围

## 与 `pm-to-implementation` Skill 的关系

- **`pm-to-implementation`**：偏「产品话术 → 技术落点拆解」。
- **本 Skill**：偏「流程与门禁、可审计交付」。
- 两者可同时启用：先用本 Skill 锁阶段与验证，再用 pm skill 补全实现清单。
