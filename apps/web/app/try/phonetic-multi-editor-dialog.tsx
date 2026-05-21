'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/cn'
import type { TranscriptWord } from '@repo/shared'
import { Keyboard } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AmericanIpaVirtualKeyboard } from './ipa-virtual-keyboard'

const IPA_MAX_LEN = 120

/**
 * 多词逐词录入 IPA（与单条标记 `phonetics` 对齐）；每词独立输入框 + 可选共享虚拟键盘插入到「当前聚焦」输入框。
 */
export function PhoneticMultiEditorDialog({
  open,
  indices,
  words,
  initialByIndex,
  onClose,
  onConfirm,
}: {
  open: boolean
  /** 升序、连续或离散均可；通常为框选 lo..hi */
  indices: number[]
  words: TranscriptWord[]
  initialByIndex: Record<number, string>
  onClose: () => void
  /** 仅包含有内容的键；空串表示清除该词 IPA */
  onConfirm: (ipaByIndex: Record<number, string>) => void
}) {
  const [draft, setDraft] = useState<Record<number, string>>({})
  const [showIpaKeyboard, setShowIpaKeyboard] = useState(false)
  const focusIndexRef = useRef<number | null>(null)
  const inputRefs = useRef<Partial<Record<number, HTMLInputElement | null>>>({})

  useEffect(() => {
    if (!open) return
    const next: Record<number, string> = {}
    for (const i of indices) next[i] = (initialByIndex[i] ?? '').trim()
    setDraft(next)
    setShowIpaKeyboard(false)
    focusIndexRef.current = indices[0] ?? null
    window.requestAnimationFrame(() => {
      const fi = indices[0]
      if (fi !== undefined) inputRefs.current[fi]?.focus()
    })
  }, [open, indices, initialByIndex])

  useEffect(() => {
    if (!open) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const insertAtCursor = useCallback((text: string) => {
    const fi = focusIndexRef.current
    if (fi === null) return
    const el = inputRefs.current[fi]
    setDraft((d) => {
      const cur = d[fi] ?? ''
      const start = el ? (el.selectionStart ?? cur.length) : cur.length
      const end = el ? (el.selectionEnd ?? start) : start
      const nextStr = cur.slice(0, start) + text + cur.slice(end)
      if (nextStr.length > IPA_MAX_LEN) return d
      queueMicrotask(() => {
        if (el?.isConnected) {
          const pos = start + text.length
          el.setSelectionRange(pos, pos)
          el.focus()
        }
      })
      return { ...d, [fi]: nextStr }
    })
  }, [])

  if (!open || indices.length === 0) return null

  const handleConfirm = () => {
    const out: Record<number, string> = {}
    for (const i of indices) {
      const t = (draft[i] ?? '').trim()
      if (t) out[i] = t
      else out[i] = ''
    }
    onConfirm(out)
  }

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
        aria-labelledby="phonetic-multi-title"
        className={cn(
          'max-h-[min(90vh,720px)] w-full max-w-lg overflow-y-auto rounded-lg border border-border bg-card p-4 text-card-foreground shadow-lg backdrop:bg-transparent open:flex open:flex-col',
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 id="phonetic-multi-title" className="text-base font-semibold">
          添加音标（多词 · 美式 IPA）
        </h2>
        <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
          请为每个词分别输入 IPA；留空并确定将清除该词音标（若该条仅为音标包则可能删除整条标记）。
        </p>
        <ul className="mt-3 list-none space-y-3 p-0">
          {indices.map((idx) => {
            const w = words[idx]?.word?.trim() ?? `词 #${idx}`
            return (
              <li key={idx} className="rounded-md border border-border bg-muted/20 p-2">
                <label
                  className="block text-xs font-medium text-muted-foreground"
                  htmlFor={`ipa-${idx}`}
                >
                  {w}
                </label>
                <Input
                  id={`ipa-${idx}`}
                  ref={(el) => {
                    inputRefs.current[idx] = el
                  }}
                  value={draft[idx] ?? ''}
                  maxLength={IPA_MAX_LEN}
                  placeholder="/ˈ…/"
                  className="mt-1 font-mono text-sm"
                  aria-label={`词 ${idx} 的音标`}
                  onFocus={() => {
                    focusIndexRef.current = idx
                  }}
                  onChange={(e) => {
                    const v = e.target.value
                    setDraft((d) => ({ ...d, [idx]: v }))
                  }}
                />
              </li>
            )
          })}
        </ul>
        <div className="mt-3 flex flex-wrap items-center space-x-2 space-y-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 shrink-0"
            aria-expanded={showIpaKeyboard}
            onClick={() => setShowIpaKeyboard((v) => !v)}
          >
            <Keyboard className="mr-1 h-4 w-4" aria-hidden />
            {showIpaKeyboard ? '隐藏键盘' : 'IPA 键盘'}
          </Button>
        </div>
        {showIpaKeyboard ? (
          <div className="mt-3">
            <AmericanIpaVirtualKeyboard onInsert={insertAtCursor} />
          </div>
        ) : null}
        <div className="mt-4 flex flex-row-reverse flex-wrap items-center space-x-2 space-x-reverse space-y-0">
          <Button type="button" variant="primary" size="sm" onClick={handleConfirm}>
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
