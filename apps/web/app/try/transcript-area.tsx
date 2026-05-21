'use client'

/**
 * 转写文本展示容器，以 mode 区分两种互斥状态：
 *   view — 只读展示：标记下划线、音标、左键切换拓展卡片、右键标记菜单
 *   edit — 手动标记：在 view 基础上追加拖选高亮、右键选区菜单、十字准心光标
 *
 * 将两种模式独立声明可让 TypeScript 在编译期约束：edit 专属 props
 * （dragPreview / pendingRange / onWordMouseDown 等）不会被误传入 view 模式。
 */

import type { TranscriptMark, TranscriptWord } from '@repo/shared'
import type { MouseEvent as ReactMouseEvent, RefObject } from 'react'
import type {
  MarkContextHandler,
  MarkPrimaryClickHandler,
  PendingRangeContextHandler,
  UnmarkedWordContextHandler,
} from './transcript-render'
import { TranscriptWordList } from './transcript-render'

/** view / edit 共有的基础 props */
type TranscriptAreaBaseProps = {
  /** 供 useDragSelect 内部 wordIndexFromPoint 使用 */
  containerRef?: RefObject<HTMLDivElement | null>
  words: TranscriptWord[]
  marks: TranscriptMark[]
  markedIndices: number[]
  wordPhonetics: Record<number, string>
  ipaGlobalVisible: boolean
  ipaHiddenByWord: Record<number, boolean>
  onMarkContextMenu?: MarkContextHandler
  onMarkPrimaryClick?: MarkPrimaryClickHandler
}

/** 只读展示模式 */
type ViewModeProps = TranscriptAreaBaseProps & { mode: 'view' }

/** 手动标记编辑模式 */
type EditModeProps = TranscriptAreaBaseProps & {
  mode: 'edit'
  dragPreview: { start: number; end: number } | null
  pendingRange: { lo: number; hi: number } | null
  onWordMouseDown: (e: ReactMouseEvent<HTMLSpanElement>, wordIndex: number) => void
  onUnmarkedWordContextMenu?: UnmarkedWordContextHandler
  onPendingRangeContextMenu?: PendingRangeContextHandler
  /**
   * 容器级兜底右键处理器。
   * 读取 pendingManualRangeRef（同步写入，始终最新），
   * 绕过 mouseup → React state 更新的异步时序，避免 stale render 导致菜单不弹出。
   */
  onContainerMouseDown?: (e: ReactMouseEvent<HTMLDivElement>) => void
  onContainerContextMenu?: (e: ReactMouseEvent<HTMLDivElement>) => void
}

export type TranscriptAreaProps = ViewModeProps | EditModeProps

/** 显示模式：保留浏览器原生文字选中，方便用户复制转写内容 */
const VIEW_CONTAINER_CLASS =
  'min-w-0 flex flex-wrap content-start items-end gap-y-2.5 gap-x-0 rounded-md bg-muted p-3 text-sm leading-normal'

/** 编辑模式：禁用原生选中，避免拖选标记时与浏览器选区两套高亮逻辑打架 */
const EDIT_CONTAINER_CLASS =
  'min-w-0 flex flex-wrap content-start items-end gap-y-2.5 gap-x-0 rounded-md bg-muted p-3 text-sm leading-normal select-none'

export function TranscriptArea(props: TranscriptAreaProps) {
  // ---- 只读模式 ----
  if (props.mode === 'view') {
    const {
      containerRef,
      words,
      marks,
      markedIndices,
      wordPhonetics,
      ipaGlobalVisible,
      ipaHiddenByWord,
      onMarkContextMenu,
      onMarkPrimaryClick,
    } = props
    return (
      <div
        ref={containerRef}
        className={VIEW_CONTAINER_CLASS}
        aria-label="转写文本（显示）：已标记处左键切换拓展卡片、右键打开标记菜单"
      >
        <TranscriptWordList
          words={words}
          marks={marks}
          markedIndices={markedIndices}
          wordPhonetics={wordPhonetics}
          ipaGlobalVisible={ipaGlobalVisible}
          ipaHiddenByWord={ipaHiddenByWord}
          manualMode={false}
          onMarkContextMenu={onMarkContextMenu}
          onMarkPrimaryClick={onMarkPrimaryClick}
        />
      </div>
    )
  }

  // ---- 编辑模式（TypeScript 在此处将 props 收窄为 EditModeProps） ----
  const {
    containerRef,
    words,
    marks,
    markedIndices,
    wordPhonetics,
    ipaGlobalVisible,
    ipaHiddenByWord,
    onMarkContextMenu,
    onMarkPrimaryClick,
    dragPreview,
    pendingRange,
    onWordMouseDown,
    onUnmarkedWordContextMenu,
    onPendingRangeContextMenu,
    onContainerMouseDown,
    onContainerContextMenu,
  } = props

  return (
    <div
      ref={containerRef}
      className={EDIT_CONTAINER_CLASS}
      onMouseDown={onContainerMouseDown}
      onContextMenu={onContainerContextMenu}
      aria-label="转写文本（编辑）：未多选时右键可标记此词与添加音标；框选多词后右键可标记选中范围；已标记处左键切换拓展卡片、右键标记菜单"
    >
      <TranscriptWordList
        words={words}
        marks={marks}
        markedIndices={markedIndices}
        wordPhonetics={wordPhonetics}
        ipaGlobalVisible={ipaGlobalVisible}
        ipaHiddenByWord={ipaHiddenByWord}
        manualMode={true}
        dragPreview={dragPreview}
        pendingRange={pendingRange}
        onWordMouseDown={onWordMouseDown}
        onMarkContextMenu={onMarkContextMenu}
        onMarkPrimaryClick={onMarkPrimaryClick}
        onUnmarkedWordContextMenu={onUnmarkedWordContextMenu}
        onPendingRangeContextMenu={onPendingRangeContextMenu}
      />
    </div>
  )
}
