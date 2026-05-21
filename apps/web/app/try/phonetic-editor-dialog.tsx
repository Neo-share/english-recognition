'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/cn'
import { Keyboard } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AmericanIpaVirtualKeyboard } from './ipa-virtual-keyboard'

const IPA_MAX_LEN = 120

/** 未标记词「添加音标」：美式 IPA 输入，可选虚拟键盘；确认后展示在对应词上方（ruby） */
export function PhoneticEditorDialog({
  open,
  title,
  initialValue,
  onClose,
  onConfirm,
}: {
  open: boolean
  /** 展示当前编辑的词（可选） */
  title?: string
  initialValue: string
  onClose: () => void
  onConfirm: (trimmedIpa: string) => void
}) {
  const [draft, setDraft] = useState(initialValue)
  const [showIpaKeyboard, setShowIpaKeyboard] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setDraft(initialValue)
    setShowIpaKeyboard(false)
    window.requestAnimationFrame(() => inputRef.current?.focus())
  }, [open, initialValue])

  useEffect(() => {
    if (!open) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  /** 在光标处插入 IPA 符号（虚拟键盘回调） */
  const insertAtCursor = useCallback((text: string) => {
    const el = inputRef.current
    setDraft((d) => {
      const start = el ? (el.selectionStart ?? 0) : d.length
      const end = el ? (el.selectionEnd ?? start) : d.length
      const next = d.slice(0, start) + text + d.slice(end)
      if (next.length > IPA_MAX_LEN) return d
      queueMicrotask(() => {
        if (el?.isConnected) {
          const pos = start + text.length
          el.setSelectionRange(pos, pos)
          el.focus()
        }
      })
      return next
    })
  }, [])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <dialog
        open
        aria-labelledby="phonetic-dialog-title"
        className={cn(
          'max-h-[min(90vh,720px)] w-full max-w-lg overflow-y-auto rounded-lg border border-border bg-card p-4 text-card-foreground shadow-lg backdrop:bg-transparent open:flex open:flex-col',
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 id="phonetic-dialog-title" className="text-base font-semibold">
          添加音标（美式 IPA）
        </h2>
        {title ? (
          <p className="mt-1 text-sm text-muted-foreground">
            当前词：<span className="font-medium text-foreground">{title}</span>
          </p>
        ) : null}
        <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
          请输入美式英语国际音标（IPA）。示例：
          <code className="rounded bg-muted px-1">/ˈwɜːrd/</code>、
          <code className="rounded bg-muted px-1">/ˈhɛloʊ/</code>
        </p>
        <div className="mt-3 flex flex-wrap items-center space-x-2 space-y-0">
          <Input
            ref={inputRef}
            value={draft}
            maxLength={IPA_MAX_LEN}
            placeholder="/ˈ…/"
            className="min-w-0 flex-1 font-mono text-sm"
            aria-label="美式音标输入"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                onConfirm(draft.trim())
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 shrink-0"
            aria-expanded={showIpaKeyboard}
            aria-controls="ipa-virtual-keyboard-panel"
            onClick={() => setShowIpaKeyboard((v) => !v)}
          >
            <Keyboard className="mr-1 h-4 w-4" aria-hidden />
            {showIpaKeyboard ? '隐藏键盘' : 'IPA 键盘'}
          </Button>
        </div>
        {showIpaKeyboard ? (
          <div id="ipa-virtual-keyboard-panel" className="mt-3">
            <AmericanIpaVirtualKeyboard onInsert={insertAtCursor} />
          </div>
        ) : null}
        <div className="mt-4 flex flex-row-reverse flex-wrap items-center space-x-2 space-x-reverse space-y-0">
          <Button type="button" variant="primary" size="sm" onClick={() => onConfirm(draft.trim())}>
            确定
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            取消
          </Button>
        </div>
      </dialog>
    </div>
  )
}
