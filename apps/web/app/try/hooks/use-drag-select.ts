'use client'

import type { TranscriptMark } from '@repo/shared'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { resolveMarkForWordIndex } from '../lib/helpers'
import type { UnmarkedWordMenuState } from '../transcript-context-menu'

/**
 * 手动框选标记的拖动状态与事件处理器。
 *
 * 行为约定：
 * - 左键拖动松手（单词或多词）→ 保持高亮待定区间，须在区间内右键确认才落标记
 * - Escape 键 → 取消当前拖动或待定区间及右键菜单
 *
 * 词坐标解析用 elementsFromPoint 遍历，兼容词间空格和词上方 IPA 区域。
 */
export function useDragSelect({
  transcriptRef,
  marks,
  manualMarkMode,
  addManualMarkRange,
  transcriptWordCount,
}: {
  transcriptRef: React.RefObject<HTMLDivElement | null>
  marks: TranscriptMark[]
  manualMarkMode: boolean
  addManualMarkRange: (lo: number, hi: number) => void
  transcriptWordCount: number
}) {
  /** 拖动过程中实时维护起止词下标，不触发 re-render（与 manualDragPreview 分离） */
  const manualDragRef = useRef<{ start: number; end: number } | null>(null)
  /** 持有当前拖动绑定的 mousemove/mouseup 监听器，便于 abortActiveDrag 时精准清理 */
  const dragSessionRef = useRef<{ move: (ev: MouseEvent) => void; up: () => void } | null>(null)
  const [manualDragPreview, setManualDragPreview] = useState<{ start: number; end: number } | null>(
    null,
  )

  /**
   * pendingManualRange 同时用 state（驱动 TranscriptWordList 高亮渲染）和 ref（供事件回调同步读取）维护。
   *
   * 背景：mouseup 在 window 事件监听里调用 setPendingManualRangeState，React 异步批量渲染；
   * 如果用户紧接着右键，onContextMenu 在新渲染完成前触发，openUnmarkedWordMenu 闭包里的
   * pendingManualRange state 仍是旧值（stale closure）。
   * 通过 ref 同步写入，openUnmarkedWordMenu 从 ref 读取，确保始终拿到最新值。
   */
  const pendingManualRangeRef = useRef<{ lo: number; hi: number } | null>(null)
  const [pendingManualRange, setPendingManualRangeState] = useState<{
    lo: number
    hi: number
  } | null>(null)
  const setPendingManualRange = useCallback((val: { lo: number; hi: number } | null) => {
    pendingManualRangeRef.current = val
    setPendingManualRangeState(val)
  }, [])

  const [unmarkedWordMenu, setUnmarkedWordMenu] = useState<UnmarkedWordMenuState | null>(null)

  /**
   * 依据屏幕坐标定位词下标。
   * 单独 elementFromPoint + closest 会漏掉：① 词间空格；② 词上方 IPA 区域（非词 span 子树）。
   * 因此遍历 elementsFromPoint 并识别 data-transcript-gap-after 属性。
   */
  const wordIndexFromPoint = useCallback(
    (clientX: number, clientY: number): number | null => {
      const root = transcriptRef.current
      if (!root || transcriptWordCount === 0) return null
      const stack = document.elementsFromPoint(clientX, clientY)
      for (const el of stack) {
        if (!(el instanceof Element) || !root.contains(el)) continue
        let cur: Element | null = el
        while (cur && root.contains(cur)) {
          const wi = cur.getAttribute('data-transcript-word-index')
          if (wi !== null) {
            const n = Number.parseInt(wi, 10)
            if (Number.isFinite(n) && n >= 0 && n < transcriptWordCount) return n
          }
          const ga = cur.getAttribute('data-transcript-gap-after')
          if (ga !== null) {
            const after = Number.parseInt(ga, 10)
            if (Number.isFinite(after) && after >= 0 && after + 1 < transcriptWordCount) {
              return after + 1
            }
          }
          cur = cur.parentElement
        }
      }
      return null
    },
    [transcriptRef, transcriptWordCount],
  )

  const abortActiveDrag = useCallback(() => {
    const s = dragSessionRef.current
    if (s) {
      window.removeEventListener('mousemove', s.move)
      window.removeEventListener('mouseup', s.up)
      dragSessionRef.current = null
    }
    manualDragRef.current = null
    setManualDragPreview(null)
  }, [])

  /**
   * 右键未标记词且不在任何选中区间时触发（单词模式）。
   * 选中区间内的右键由 transcript-render 在渲染期路由到 handlePendingRangeContextMenu，
   * 无需在此处读取任何 ref/state，彻底避免 stale closure。
   */
  const openUnmarkedWordMenu = useCallback((e: ReactMouseEvent, wordIndex: number) => {
    setUnmarkedWordMenu({ x: e.clientX, y: e.clientY, wordIndex, mode: 'single' })
  }, [])

  /**
   * 右键命中选中区间（dragPreview 或 pendingRange）时触发。
   * lo/hi 由 transcript-render 渲染期直接读取 dragPreview/pendingRange prop 传入，
   * 处理器本身无需读取任何外部 ref/state，完全消除 stale closure。
   *
   * lo === hi（单词选中）→ mode: 'single'（显示「标记此词」）
   * lo < hi（多词框选）  → mode: 'selection'（显示「标记选中」）
   */
  const handlePendingRangeContextMenu = useCallback(
    (e: ReactMouseEvent, wordIndex: number, lo: number, hi: number) => {
      if (lo === hi) {
        setUnmarkedWordMenu({ x: e.clientX, y: e.clientY, wordIndex, mode: 'single' })
      } else {
        setUnmarkedWordMenu({ x: e.clientX, y: e.clientY, wordIndex, mode: 'selection', lo, hi })
      }
    },
    [],
  )

  /** 右键菜单「标记此词」 */
  const markSingleWordFromMenu = useCallback(
    (wordIndex: number) => {
      abortActiveDrag()
      setPendingManualRange(null)
      addManualMarkRange(wordIndex, wordIndex)
    },
    [abortActiveDrag, addManualMarkRange, setPendingManualRange],
  )

  /** 右键菜单「标记选中」（多词框选落库） */
  const markSelectionFromMenu = useCallback(
    (lo: number, hi: number) => {
      abortActiveDrag()
      setPendingManualRange(null)
      addManualMarkRange(lo, hi)
    },
    [abortActiveDrag, addManualMarkRange, setPendingManualRange],
  )

  const cancelUnmarkedSelection = useCallback(() => {
    abortActiveDrag()
    setPendingManualRange(null)
  }, [abortActiveDrag, setPendingManualRange])

  const handleTranscriptWordMouseDown = useCallback(
    (e: ReactMouseEvent<HTMLSpanElement>, wordIndex: number) => {
      if (!manualMarkMode || e.button !== 0) return
      // 已标记词左键用于切换拓展区整条标记卡片的显隐，不发起框选拖动
      if (resolveMarkForWordIndex(marks, wordIndex)) return
      e.preventDefault()
      setPendingManualRange(null)
      manualDragRef.current = { start: wordIndex, end: wordIndex }
      setManualDragPreview({ start: wordIndex, end: wordIndex })

      const move = (ev: MouseEvent) => {
        const idx = wordIndexFromPoint(ev.clientX, ev.clientY)
        if (idx === null || !manualDragRef.current) return
        manualDragRef.current = { ...manualDragRef.current, end: idx }
        setManualDragPreview({ ...manualDragRef.current })
      }
      const up = () => {
        window.removeEventListener('mousemove', move)
        window.removeEventListener('mouseup', up)
        dragSessionRef.current = null
        const d = manualDragRef.current
        manualDragRef.current = null
        setManualDragPreview(null)
        if (d) {
          const lo = Math.min(d.start, d.end)
          const hi = Math.max(d.start, d.end)
          // 单词或多词拖动松手后统一保持高亮待定区间，须在区间内右键确认才落标记
          setPendingManualRange({ lo, hi })
        }
      }
      dragSessionRef.current = { move, up }
      window.addEventListener('mousemove', move)
      window.addEventListener('mouseup', up)
    },
    [manualMarkMode, marks, wordIndexFromPoint, setPendingManualRange],
  )

  /**
   * 容器级左键兜底：
   * - 词级 onMouseDown 已处理（e.preventDefault）时直接跳过，避免重复绑定拖动监听；
   * - 词级未命中（如点在 IPA 行、词间 gap）时，按屏幕坐标反查词下标并发起拖选。
   */
  const handleTranscriptContainerMouseDown = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (!manualMarkMode || e.button !== 0 || e.defaultPrevented) return
      const wordIndex = wordIndexFromPoint(e.clientX, e.clientY)
      if (wordIndex === null) return
      // 已标记词仍保留左键切换卡片语义，不作为拖选起点
      if (resolveMarkForWordIndex(marks, wordIndex)) return

      e.preventDefault()
      setPendingManualRange(null)
      manualDragRef.current = { start: wordIndex, end: wordIndex }
      setManualDragPreview({ start: wordIndex, end: wordIndex })

      const move = (ev: MouseEvent) => {
        const idx = wordIndexFromPoint(ev.clientX, ev.clientY)
        if (idx === null || !manualDragRef.current) return
        manualDragRef.current = { ...manualDragRef.current, end: idx }
        setManualDragPreview({ ...manualDragRef.current })
      }
      const up = () => {
        window.removeEventListener('mousemove', move)
        window.removeEventListener('mouseup', up)
        dragSessionRef.current = null
        const d = manualDragRef.current
        manualDragRef.current = null
        setManualDragPreview(null)
        if (d) {
          const lo = Math.min(d.start, d.end)
          const hi = Math.max(d.start, d.end)
          setPendingManualRange({ lo, hi })
        }
      }

      dragSessionRef.current = { move, up }
      window.addEventListener('mousemove', move)
      window.addEventListener('mouseup', up)
    },
    [manualMarkMode, wordIndexFromPoint, marks, setPendingManualRange],
  )

  useEffect(() => {
    if (!manualMarkMode) setPendingManualRange(null)
  }, [manualMarkMode, setPendingManualRange])

  useEffect(() => {
    if (!pendingManualRange && !manualDragPreview) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        abortActiveDrag()
        setPendingManualRange(null)
        setUnmarkedWordMenu(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pendingManualRange, manualDragPreview, abortActiveDrag, setPendingManualRange])

  const closeUnmarkedWordMenu = useCallback(() => setUnmarkedWordMenu(null), [])

  /**
   * 挂在转写容器 div 上的兜底右键处理器。
   *
   * 解决的问题：mouseup 触发后 React 状态更新是异步的，若用户在重渲染完成前就右键，
   * 词级 onContextMenu 闭包里的 withSelectionMenu 仍是旧值（false），导致菜单不弹出。
   * 此处直接读取 pendingManualRangeRef（同步写入，始终最新），完全绕过 stale render。
   *
   * 优先级最低（bubble 阶段最后触发），已由词级 handler 处理的事件（如 MarkContextMenu）
   * 通过检测 markAt 避免干扰。
   */
  const handleTranscriptContainerContextMenu = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      const pending = pendingManualRangeRef.current
      if (!pending || !manualMarkMode) return

      const wordIndex = wordIndexFromPoint(e.clientX, e.clientY)
      if (wordIndex === null || wordIndex < pending.lo || wordIndex > pending.hi) return

      // 已标记词由词级 onContextMenu 处理（MarkContextMenu），此处不干预
      const markAt = resolveMarkForWordIndex(marks, wordIndex)
      if (markAt) return

      e.preventDefault()
      if (pending.lo === pending.hi) {
        setUnmarkedWordMenu({ x: e.clientX, y: e.clientY, wordIndex, mode: 'single' })
      } else {
        setUnmarkedWordMenu({
          x: e.clientX,
          y: e.clientY,
          wordIndex,
          mode: 'selection',
          lo: pending.lo,
          hi: pending.hi,
        })
      }
    },
    [manualMarkMode, wordIndexFromPoint, marks],
  )

  return {
    manualDragPreview,
    pendingManualRange,
    unmarkedWordMenu,
    abortActiveDrag,
    handleTranscriptWordMouseDown,
    handleTranscriptContainerMouseDown,
    handleTranscriptContainerContextMenu,
    openUnmarkedWordMenu,
    handlePendingRangeContextMenu,
    closeUnmarkedWordMenu,
    markSingleWordFromMenu,
    markSelectionFromMenu,
    cancelUnmarkedSelection,
  }
}
