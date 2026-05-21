import { cn } from '@/lib/cn'
import type { TranscriptMark, TranscriptWord } from '@repo/shared'
import { Fragment, type ReactElement, type MouseEvent as ReactMouseEvent, memo } from 'react'
import { resolveMarkForWordIndex } from './lib/helpers'

export type MarkContextHandler = (e: ReactMouseEvent, markId: string, wordIndex: number) => void

/** 左键点击已标记片段：用于在右侧拓展区切换该标记整块卡片的显示/隐藏 */
export type MarkPrimaryClickHandler = (markId: string) => void

export type UnmarkedWordContextHandler = (e: ReactMouseEvent, wordIndex: number) => void

/**
 * 右键命中「选中区间」时触发：lo/hi 由渲染期从 dragPreview/pendingRange 直接读取并透传，
 * 避免在事件回调里读取 ref/state 带来的 stale-closure 问题。
 */
export type PendingRangeContextHandler = (
  e: ReactMouseEvent,
  wordIndex: number,
  lo: number,
  hi: number,
) => void

/** 词上方显示 IPA；displayIpa 由全局开关与逐词隐藏共同决定 */
function wordWithOptionalIpa(
  ipaRaw: string | undefined,
  wordSpan: ReactElement,
  displayIpa: boolean,
  /** 供框选拖动命中：IPA 层无词节点子属性时，在外壳上复制词下标 */
  wordIndexForHitTest: number,
): ReactElement {
  const ipa = ipaRaw?.trim()
  if (!ipa || !displayIpa) return wordSpan
  return (
    <span
      className="inline-flex max-w-full flex-col items-center break-words leading-none"
      data-transcript-word-index={wordIndexForHitTest}
    >
      <span className="mb-px w-full shrink-0 select-none text-center font-sans text-[10px] leading-none tracking-tight text-muted-foreground">
        {ipa}
      </span>
      {wordSpan}
    </span>
  )
}

function trimIpa(raw: string | undefined): string {
  return raw?.trim() ?? ''
}

export interface TranscriptWordListProps {
  words: TranscriptWord[]
  marks: TranscriptMark[]
  markedIndices: number[]
  wordPhonetics: Record<number, string>
  ipaGlobalVisible: boolean
  ipaHiddenByWord: Record<number, boolean>
  manualMode?: boolean
  dragPreview?: { start: number; end: number } | null
  /** 多词框选待定区间（松手后保持高亮，须在区间内右键确认标记） */
  pendingRange?: { lo: number; hi: number } | null
  onWordMouseDown?: (e: ReactMouseEvent<HTMLSpanElement>, wordIndex: number) => void
  onMarkContextMenu?: MarkContextHandler
  onMarkPrimaryClick?: MarkPrimaryClickHandler
  onUnmarkedWordContextMenu?: UnmarkedWordContextHandler
  /**
   * 右键命中选中区间（dragPreview 或 pendingRange，且 lo < hi）时调用。
   * lo/hi 由渲染期传入，处理器无需再读 ref/state，彻底避免 stale closure。
   */
  onPendingRangeContextMenu?: PendingRangeContextHandler
}

function renderWords({
  words,
  marks,
  markedIndices,
  wordPhonetics,
  ipaGlobalVisible,
  ipaHiddenByWord,
  manualMode = false,
  dragPreview = null,
  pendingRange = null,
  onWordMouseDown,
  onMarkContextMenu,
  onMarkPrimaryClick,
  onUnmarkedWordContextMenu,
  onPendingRangeContextMenu,
}: TranscriptWordListProps): ReactElement[] {
  const marked = new Set(markedIndices)
  const dragLo = manualMode && dragPreview ? Math.min(dragPreview.start, dragPreview.end) : null
  const dragHi = manualMode && dragPreview ? Math.max(dragPreview.start, dragPreview.end) : null

  return words.map((w, i) => {
    const markAt = resolveMarkForWordIndex(marks, i)
    const inDragRange = dragLo !== null && dragHi !== null && i >= dragLo && i <= dragHi
    const inPendingHighlight = pendingRange != null && i >= pendingRange.lo && i <= pendingRange.hi
    const isHighlighted = inDragRange || inPendingHighlight

    /**
     * 渲染期直接计算"是否命中选中区间"及对应的 lo/hi，
     * 将其内联到 onContextMenu 闭包里传给处理器。
     * 处理器只需接收值、设置菜单状态，不再依赖任何运行时 ref/state 读取。
     *
     * 注意：单词选中（lo === hi）和多词选中（lo < hi）均纳入，
     * 由 handlePendingRangeContextMenu 根据 lo === hi 决定显示「标记此词」还是「标记选中」。
     */
    const selectionLo = dragLo !== null ? dragLo : pendingRange != null ? pendingRange.lo : null
    const selectionHi = dragHi !== null ? dragHi : pendingRange != null ? pendingRange.hi : null
    // 命中任何待定区间（dragPreview 或 pendingRange，不论单词还是多词）
    const isPendingWord =
      selectionLo !== null && selectionHi !== null && i >= selectionLo && i <= selectionHi

    const ipa = trimIpa(wordPhonetics[i])
    const withMarkMenu = Boolean(onMarkContextMenu && markAt)
    const withPrimary = Boolean(onMarkPrimaryClick && markAt)
    // 命中待定区间的未标记词统一走 onPendingRangeContextMenu（单词/多词由处理器内部区分）
    const withSelectionMenu = Boolean(!markAt && isPendingWord && onPendingRangeContextMenu)
    const withUnmarkedMenu = Boolean(!markAt && !isPendingWord && onUnmarkedWordContextMenu)

    // 相邻词是否也高亮，用于决定圆角方向（使选区视觉连续）
    const prevHighlighted =
      i > 0 &&
      ((dragLo !== null && dragHi !== null && i - 1 >= dragLo && i - 1 <= dragHi) ||
        (pendingRange != null && i - 1 >= pendingRange.lo && i - 1 <= pendingRange.hi))
    const nextHighlighted =
      i < words.length - 1 &&
      ((dragLo !== null && dragHi !== null && i + 1 >= dragLo && i + 1 <= dragHi) ||
        (pendingRange != null && i + 1 >= pendingRange.lo && i + 1 <= pendingRange.hi))
    // gap span（当前词和下一词之间的空格）是否也应高亮
    const gapHighlighted = isHighlighted && nextHighlighted

    const inner = (
      // biome-ignore lint/a11y/useKeyWithClickEvents: 转写区以鼠标拖动框选为主；键盘用户可复制全文
      <span
        data-transcript-word-index={i}
        data-transcript-mark-id={markAt?.id}
        className={cn(
          'inline-block max-w-full break-words leading-normal',
          manualMode && 'select-none',
          // 非高亮词保留全角圆角；高亮词只在选区首尾保留对应方向圆角，中间词无圆角
          manualMode && !isHighlighted && 'rounded-sm',
          manualMode && isHighlighted && !prevHighlighted && !nextHighlighted && 'rounded-sm',
          manualMode && isHighlighted && !prevHighlighted && nextHighlighted && 'rounded-l-sm',
          manualMode && isHighlighted && prevHighlighted && !nextHighlighted && 'rounded-r-sm',
          // prevHighlighted && nextHighlighted → 中间词无圆角
          markAt && withPrimary && 'cursor-pointer',
          markAt && withMarkMenu && !withPrimary && 'cursor-context-menu',
          (withSelectionMenu || withUnmarkedMenu) && 'cursor-context-menu',
          manualMode && !markAt && !withSelectionMenu && !withUnmarkedMenu && 'cursor-crosshair',
          marked.has(i) && 'underline decoration-2 underline-offset-4',
          manualMode && isHighlighted && 'bg-primary/15',
        )}
        onMouseDown={manualMode && onWordMouseDown ? (e) => onWordMouseDown(e, i) : undefined}
        onClick={
          withPrimary && markAt
            ? (e) => {
                e.preventDefault()
                onMarkPrimaryClick?.(markAt.id)
              }
            : undefined
        }
        onContextMenu={
          markAt && onMarkContextMenu
            ? (e) => {
                e.preventDefault()
                onMarkContextMenu?.(e, markAt.id, i)
              }
            : withSelectionMenu
              ? (e) => {
                  e.preventDefault()
                  if (selectionLo === null || selectionHi === null) return
                  onPendingRangeContextMenu?.(e, i, selectionLo, selectionHi)
                }
              : withUnmarkedMenu
                ? (e) => {
                    e.preventDefault()
                    onUnmarkedWordContextMenu?.(e, i)
                  }
                : undefined
        }
      >
        {w.word}
      </span>
    )

    const displayIpa = ipaGlobalVisible && ipa !== '' && ipaHiddenByWord[i] !== true
    const node = wordWithOptionalIpa(wordPhonetics[i], inner, displayIpa, i)
    const cell = <span className="contents">{node}</span>
    // 词间 gap 命中选区时需要携带右键菜单，避免用户点在空格时没有响应
    // selectionLo/Hi 在闭包中被捕获，非空判断在条件里已完成，使用 ! 断言安全
    const gapSelectionLo = selectionLo
    const gapSelectionHi = selectionHi

    const gapSpan =
      i < words.length - 1 ? (
        <span
          aria-hidden
          data-transcript-gap-after={i}
          className={cn(
            'inline-block min-w-[0.3em] shrink-0 whitespace-pre',
            manualMode ? 'select-none' : 'select-text',
            manualMode && gapHighlighted && 'bg-primary/15',
          )}
          onContextMenu={
            gapHighlighted &&
            gapSelectionLo !== null &&
            gapSelectionHi !== null &&
            onPendingRangeContextMenu
              ? (e) => {
                  e.preventDefault()
                  onPendingRangeContextMenu(e, i + 1, gapSelectionLo, gapSelectionHi)
                }
              : undefined
          }
        >
          {' '}
        </span>
      ) : null

    const rowKey = `${String(w.start)}:${String(w.end)}:${w.word}:${String(i)}`

    return (
      <Fragment key={rowKey}>
        {cell}
        {gapSpan}
      </Fragment>
    )
  })
}

/** 单组件渲染普通/手动模式，减少重复逻辑并支持 memo。 */
export const TranscriptWordList = memo(function TranscriptWordList(props: TranscriptWordListProps) {
  return <>{renderWords(props)}</>
})
