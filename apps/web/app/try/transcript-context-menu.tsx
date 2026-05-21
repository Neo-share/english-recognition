'use client'

import { type TranscriptMark, type TranscriptWord, transcriptPlainTextForMark } from '@repo/shared'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'

type MarkMenuState = {
  x: number
  y: number
  markId: string
  wordIndex: number
}

/** 未标记词右键：普通为「标记此词」；多词框选（拖动中或松手后待定）为「标记选中」 */
export type UnmarkedWordMenuState =
  | { x: number; y: number; wordIndex: number; mode: 'single' }
  | { x: number; y: number; wordIndex: number; mode: 'selection'; lo: number; hi: number }

function useContextMenuClose(
  menuOpen: boolean,
  menuRef: RefObject<HTMLDivElement | null>,
  onClose: () => void,
) {
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (ev: MouseEvent | PointerEvent) => {
      const t = ev.target as Node | null
      if (t && menuRef.current?.contains(t)) return
      onClose()
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen, menuRef, onClose])
}

function useMenuPosition(
  menu: { x: number; y: number } | null,
  menuSize: { width: number; height: number },
) {
  return useMemo(() => {
    if (!menu) return { left: 0, top: 0 }
    const pad = 8
    let left = menu.x
    let top = menu.y
    if (typeof window !== 'undefined') {
      left = Math.min(left, window.innerWidth - menuSize.width - pad)
      top = Math.min(top, window.innerHeight - menuSize.height - pad)
      left = Math.max(pad, left)
      top = Math.max(pad, top)
    }
    return { left, top }
  }, [menu, menuSize.height, menuSize.width])
}

export function MarkContextMenu({
  menu,
  words,
  marks,
  onClose,
  onScrollToMarkInExtension,
  onFocusMarkAnnotation,
  onRemoveMark,
  ipaGlobalVisible,
  wordPhonetics,
  ipaHiddenByWord,
  onToggleIpaHiddenForWord,
}: {
  menu: MarkMenuState | null
  words: TranscriptWord[]
  marks: TranscriptMark[]
  onClose: () => void
  onScrollToMarkInExtension: (markId: string) => void
  /** 展开拓展区、定位卡片并聚焦该条注释输入框（新建标记注释默认为空） */
  onFocusMarkAnnotation: (markId: string) => void
  onRemoveMark: (markId: string) => void
  ipaGlobalVisible: boolean
  wordPhonetics: Record<number, string>
  ipaHiddenByWord: Record<number, boolean>
  onToggleIpaHiddenForWord: (wordIndex: number) => void
}) {
  const menuRef = useRef<HTMLDivElement | null>(null)
  useContextMenuClose(Boolean(menu), menuRef, onClose)
  const position = useMenuPosition(menu, { width: 240, height: 280 })

  if (!menu || typeof document === 'undefined') return null
  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="标记拓展菜单"
      className="fixed z-[100] min-w-[12rem] rounded-md border border-border bg-card p-1 text-sm text-card-foreground shadow-lg"
      style={{
        left: position.left,
        top: position.top,
      }}
    >
      <button
        type="button"
        role="menuitem"
        className="flex w-full cursor-default items-center rounded-sm px-2 py-2 text-left outline-none hover:bg-muted"
        onClick={() => {
          onScrollToMarkInExtension(menu.markId)
          onClose()
        }}
      >
        在拓展区定位
      </button>
      <button
        type="button"
        role="menuitem"
        className="flex w-full cursor-default items-center rounded-sm px-2 py-2 text-left outline-none hover:bg-muted"
        onClick={() => {
          onFocusMarkAnnotation(menu.markId)
          onClose()
        }}
      >
        添加注释
      </button>
      <button
        type="button"
        role="menuitem"
        className="flex w-full cursor-default items-center rounded-sm px-2 py-2 text-left outline-none hover:bg-muted"
        onClick={() => {
          const mark = marks.find((m) => m.id === menu.markId)
          if (!mark) {
            onClose()
            return
          }
          const plain = transcriptPlainTextForMark(words, mark)
          void navigator.clipboard.writeText(plain).then(
            () => {
              toast.success('已复制该标记文本')
            },
            () => {
              toast.error('复制失败')
            },
          )
          onClose()
        }}
      >
        复制标记文本
      </button>
      <button
        type="button"
        role="menuitem"
        className="flex w-full cursor-default items-center rounded-sm px-2 py-2 text-left text-destructive outline-none hover:bg-muted"
        onClick={() => {
          onRemoveMark(menu.markId)
          onClose()
        }}
      >
        删除标记
      </button>
      {ipaGlobalVisible && wordPhonetics[menu.wordIndex]?.trim() ? (
        <>
          <div className="my-1 h-px bg-border" aria-hidden />
          <button
            type="button"
            role="menuitem"
            className="flex w-full cursor-default items-center rounded-sm px-2 py-2 text-left outline-none hover:bg-muted"
            onClick={() => {
              onToggleIpaHiddenForWord(menu.wordIndex)
              onClose()
            }}
          >
            {ipaHiddenByWord[menu.wordIndex] === true ? '显示此词音标' : '隐藏此词音标'}
          </button>
        </>
      ) : null}
    </div>,
    document.body,
  )
}

export function UnmarkedWordContextMenu({
  menu,
  onClose,
  onMarkWord,
  onMarkSelection,
  onEditPhonetic,
  onCancelSelection,
  ipaGlobalVisible,
  wordPhonetics,
  ipaHiddenByWord,
  onToggleIpaHiddenForWord,
}: {
  menu: UnmarkedWordMenuState | null
  onClose: () => void
  /** 只标记当前词 */
  onMarkWord: (wordIndex: number) => void
  /** 标记左键按下到当前/松手时整个框选区间（lo..hi） */
  onMarkSelection: (lo: number, hi: number) => void
  /** 打开音标编辑；框选时传入 `selection` 以编辑 lo..hi 整段 */
  onEditPhonetic: (wordIndex: number, selection?: { lo: number; hi: number }) => void
  /** 多词框选时放弃高亮/结束拖动 */
  onCancelSelection: () => void
  ipaGlobalVisible: boolean
  wordPhonetics: Record<number, string>
  ipaHiddenByWord: Record<number, boolean>
  onToggleIpaHiddenForWord: (wordIndex: number) => void
}) {
  const menuRef = useRef<HTMLDivElement | null>(null)
  useContextMenuClose(Boolean(menu), menuRef, onClose)
  const isSelection = menu?.mode === 'selection'
  const position = useMenuPosition(menu, { width: 220, height: isSelection ? 320 : 220 })

  if (!menu || typeof document === 'undefined') return null
  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={isSelection ? '多词框选菜单' : '未标记词菜单'}
      className="fixed z-[100] min-w-[12rem] rounded-md border border-border bg-card p-1 text-sm text-card-foreground shadow-lg"
      style={{
        left: position.left,
        top: position.top,
      }}
    >
      {isSelection ? (
        <button
          type="button"
          role="menuitem"
          className="flex w-full cursor-default items-center rounded-sm px-2 py-2 text-left outline-none hover:bg-muted"
          onClick={() => {
            onMarkSelection(menu.lo, menu.hi)
            onClose()
          }}
        >
          标记选中
        </button>
      ) : (
        <button
          type="button"
          role="menuitem"
          className="flex w-full cursor-default items-center rounded-sm px-2 py-2 text-left outline-none hover:bg-muted"
          onClick={() => {
            onMarkWord(menu.wordIndex)
            onClose()
          }}
        >
          标记此词
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        className="flex w-full cursor-default items-center rounded-sm px-2 py-2 text-left outline-none hover:bg-muted"
        onClick={() => {
          if (menu.mode === 'selection') {
            onEditPhonetic(menu.wordIndex, { lo: menu.lo, hi: menu.hi })
          } else {
            onEditPhonetic(menu.wordIndex)
          }
          onClose()
        }}
      >
        添加音标
      </button>
      {ipaGlobalVisible && wordPhonetics[menu.wordIndex]?.trim() ? (
        <button
          type="button"
          role="menuitem"
          className="flex w-full cursor-default items-center rounded-sm px-2 py-2 text-left outline-none hover:bg-muted"
          onClick={() => {
            onToggleIpaHiddenForWord(menu.wordIndex)
            onClose()
          }}
        >
          {ipaHiddenByWord[menu.wordIndex] === true ? '显示此词音标' : '隐藏此词音标'}
        </button>
      ) : null}
      {isSelection ? (
        <>
          <div className="my-1 h-px bg-border" aria-hidden />
          <button
            type="button"
            role="menuitem"
            className="flex w-full cursor-default items-center rounded-sm px-2 py-2 text-left outline-none hover:bg-muted"
            onClick={() => {
              onCancelSelection()
              onClose()
            }}
          >
            取消选中
          </button>
        </>
      ) : null}
    </div>,
    document.body,
  )
}
