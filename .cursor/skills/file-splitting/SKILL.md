---
name: file-splitting
description: 指导在 apps/web 中对复杂页面进行文件拆分，将 page.tsx 中的类型、常量、纯工具函数、子组件按约定目录结构抽离到同级子模块。适用于 page.tsx 超过 200 行、组件逻辑混杂、或需要复用部分子模块的场景。触发词：文件拆分、page 太大、拆组件、拆子模块。
---

# `apps/web` 页面文件拆分规范

## 目标

将臃肿的 `page.tsx` 拆分为职责单一、易维护的子模块，保持同目录 co-location（不跨目录复用时不上移）。

## 拆分触发条件

| 情形 | 行动 |
|------|------|
| `page.tsx` > 200 行 | 考虑拆分 |
| 单个函数/组件逻辑复杂且可独立测试 | 必须拆 |
| 多处使用同一类型/常量 | 必须拆 |
| 子组件渲染逻辑 > 80 行 | 独立 `.tsx` |

## 标准目录结构

```
app/<route>/
├── page.tsx              # 入口：仅保留状态管理、事件处理、顶层 JSX 骨架
├── types.ts              # 局部 TypeScript 类型（仅页面内使用）
├── constants.ts          # 魔法值常量（轮询间隔、步长等纯数字/字符串）
├── lib/
│   └── helpers.ts        # 纯工具函数（无 React，可单独测试）
├── <feature-component>.tsx   # 独立子组件（如 guest-task-result.tsx）
└── <ui-component>.tsx        # UI 组件（如 audio-with-seek-controls.tsx）
```

> 参考：`apps/web/app/try/`（完整实例）。

## 各层职责

### `page.tsx` — 编排层
- 持有所有跨子组件共享的 `useState`
- 定义事件处理函数（`handleXxx`）并向下传 props
- 仅负责顶层 JSX 骨架（`<Card>`、`<section>` 布局）
- **禁止**在此内联大段业务逻辑或 100+ 行子组件
- 文件头用 JSDoc 注释说明子模块引用：
  ```ts
  /**
   * 功能描述
   * 子模块见同目录 `constants` / `types` / `lib` / `<component>`。
   */
  ```

### `types.ts` — 类型层
- 只放页面内部专属类型（不跨页面复用的）
- 跨全局复用的类型放 `@repo/shared`，勿重复定义
- 每个类型加 JSDoc 解释用途

### `constants.ts` — 常量层
- 纯数字/字符串/布尔魔法值（如轮询间隔、步长、时间窗）
- 每个常量加行内注释说明单位和含义
- **不放** 从 `@repo/shared` 导入的常量（直接在使用处导入）

### `lib/helpers.ts` — 工具函数层
- **纯函数**（无副作用、无 React 依赖、无状态）
- 可接受 `@repo/shared` 类型，但不依赖 React hooks
- 适合单元测试，复杂逻辑需加算法注释
- 多个工具函数可按语义分为多个文件（`lib/audio.ts`、`lib/upload.ts`）

### `<component>.tsx` — 子组件层
- 用 kebab-case 命名（`guest-task-result.tsx`、`audio-with-seek-controls.tsx`）
- 组件名用 PascalCase 导出（`export function GuestTaskResult`）
- props 接口定义在同文件顶部（小组件）或单独 `types.ts`（大组件）
- 回调 props 用 `onXxx` 命名约定（`onOpenDockAudio`、`onRemoveMark`）

## 导入规则

```ts
// ✅ 正确：同目录子模块用相对路径
import { MARK_TIME_WINDOW_SEC } from './constants'
import { GuestTaskResult } from './guest-task-result'
import { findWordIndicesInTimeWindow } from './lib/helpers'
import type { DockAudioState } from './types'

// ✅ 正确：共享包用 @repo/shared
import type { TranscriptMark } from '@repo/shared'
import { ROUTES, UPLOAD_CONSTRAINTS } from '@repo/shared'

// ❌ 禁止：跨页面路由直接引用另一个 route 的内部子模块
import { SomeHelper } from '../other-route/lib/helpers'
```

## 何时不拆

- 组件/函数只有 10-30 行且仅被 `page.tsx` 单次使用 → 留在 `page.tsx`
- 工具函数已在 `@repo/shared` 中有对应实现 → 直接导入，不重复写

## 拆分流程

```
拆分任务追踪：
- [ ] 1. 识别所有类型 → 移至 types.ts
- [ ] 2. 识别所有常量 → 移至 constants.ts
- [ ] 3. 识别纯工具函数 → 移至 lib/helpers.ts
- [ ] 4. 识别独立子组件（> 80 行或有独立职责）→ 各自独立 .tsx
- [ ] 5. page.tsx 只剩编排层，验证无 TypeScript 报错
- [ ] 6. 确认所有 import 路径正确
```

## 完整示例索引

`apps/web/app/try/` 是本规范的参考实现：

| 文件 | 职责 |
|------|------|
| `page.tsx` | 状态管理 + 事件处理 + 顶层 JSX |
| `types.ts` | `CompletedGuestTask`、`DockAudioState`、`FilePreviewRow` |
| `constants.ts` | `AUDIO_SEEK_STEP_SEC`、`MARK_TIME_WINDOW_SEC`、`GUEST_TASK_POLL_INTERVAL_MS` |
| `lib/helpers.ts` | `isAllowedMime`、`sha256HexOfFile`、`findWordIndicesInTimeWindow` 等纯函数 |
| `guest-task-result.tsx` | 单个任务识别结果展示（含轮询、transcript、marks） |
| `audio-with-seek-controls.tsx` | 带快进/快退/标记的音频播放控件 |
| `transcript-render.tsx` | 转写文本渲染（词级高亮 + 手动框选标记） |
