'use client'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import {
  MARK_MEDIA_UPLOAD_CONSTRAINTS,
  type TranscriptMark,
  type TranscriptMarkMediaExample,
  type TranscriptWord,
  isTranscriptMarkMediaRenderableUrl,
  isTranscriptMarkMediaUrlAllowed,
  transcriptPlainTextForMark,
} from '@repo/shared'
import { Copy, Loader2, Trash2, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { messageFromUnknown } from './lib/helpers'

const MARK_FILE_ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime'

/** 单条标记下的示例图/视频：外链 URL、或上传至后端；草稿输入放在子组件内避免在循环中滥用 state */
function MarkMediaExamplesBlock({
  taskId,
  markId,
  seq,
  examples,
  onSetExamples,
  uploadMarkMedia,
}: {
  taskId: string
  markId: string
  seq: number
  examples: TranscriptMarkMediaExample[] | undefined
  onSetExamples: (tid: string, mid: string, next: TranscriptMarkMediaExample[]) => void
  /** 可选：将文件上传至本站存储并返回同源 playback URL */
  uploadMarkMedia?: (file: File) => Promise<{ playbackUrl: string; kind: 'image' | 'video' }>
}) {
  const [draftUrl, setDraftUrl] = useState('')
  const [draftKind, setDraftKind] = useState<'image' | 'video'>('image')
  const [uploadingLocal, setUploadingLocal] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const list = examples ?? []

  const handleAdd = () => {
    const trimmed = draftUrl.trim()
    if (!trimmed) {
      toast.error('请输入图片或视频的链接')
      return
    }
    if (!isTranscriptMarkMediaUrlAllowed(trimmed)) {
      toast.error('仅支持 http:// 或 https:// 开头的链接')
      return
    }
    if (list.length >= 20) {
      toast.error('每条标记最多 20 个示例资源')
      return
    }
    const next = [...list, { kind: draftKind, url: trimmed } as const]
    onSetExamples(taskId, markId, next)
    setDraftUrl('')
    toast.success('已添加')
  }

  const handleRemove = (index: number) => {
    const next = list.filter((_, i) => i !== index)
    onSetExamples(taskId, markId, next)
  }

  const handlePickLocalFile = () => {
    fileInputRef.current?.click()
  }

  const handleLocalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !uploadMarkMedia) return
    if (list.length >= 20) {
      toast.error('每条标记最多 20 个示例资源')
      return
    }
    setUploadingLocal(true)
    try {
      const { playbackUrl, kind } = await uploadMarkMedia(file)
      const next = [...list, { kind, url: playbackUrl }]
      onSetExamples(taskId, markId, next)
      toast.success('已上传')
    } catch (err) {
      toast.error(messageFromUnknown(err, '上传失败'))
    } finally {
      setUploadingLocal(false)
    }
  }

  return (
    <div className="mt-3 border-t border-border pt-3">
      <span className="text-xs text-muted-foreground">示例图片 / 视频（可选）</span>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        粘贴公网 http(s) 链接，或上传文件至本站（单文件不超过{' '}
        {Math.round(MARK_MEDIA_UPLOAD_CONSTRAINTS.maxSizeBytes / 1024 / 1024)} MB）。
      </p>
      {uploadMarkMedia ? (
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept={MARK_FILE_ACCEPT}
            className="sr-only"
            aria-hidden
            onChange={handleLocalFileChange}
          />
          <div className="mt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full sm:w-auto"
              disabled={uploadingLocal}
              onClick={handlePickLocalFile}
            >
              {uploadingLocal ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" aria-hidden />
                  上传中…
                </>
              ) : (
                <>
                  <Upload className="mr-2 h-4 w-4 shrink-0" aria-hidden />
                  上传本地图片或视频
                </>
              )}
            </Button>
          </div>
        </>
      ) : null}
      <div className="mt-2 flex flex-col space-y-2 sm:flex-row sm:items-center sm:space-y-0 sm:space-x-2">
        <label className="sr-only" htmlFor={`mark-media-kind-${markId}`}>
          资源类型
        </label>
        <select
          id={`mark-media-kind-${markId}`}
          className="h-9 rounded-md border border-input bg-background px-2 text-sm shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={draftKind}
          onChange={(e) => setDraftKind(e.target.value === 'video' ? 'video' : 'image')}
        >
          <option value="image">图片</option>
          <option value="video">视频</option>
        </select>
        <input
          type="url"
          inputMode="url"
          placeholder="https://…"
          className="min-h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1.5 text-sm shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={draftUrl}
          aria-label={`标记 ${seq} 的示例资源 URL`}
          onChange={(e) => setDraftUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleAdd()
            }
          }}
        />
        <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={handleAdd}>
          添加链接
        </Button>
      </div>
      {list.length > 0 ? (
        <ul className="mt-3 list-none space-y-3 p-0">
          {list.map((ex, idx) => {
            const safe = isTranscriptMarkMediaRenderableUrl(ex.url)
            return (
              <li
                key={`${ex.kind}-${ex.url}-${idx}`}
                className="overflow-hidden rounded-md border border-border bg-muted/20"
              >
                <div className="flex flex-wrap items-center justify-between border-b border-border bg-muted/40 px-2 py-1.5">
                  <span className="text-xs text-muted-foreground">
                    {ex.kind === 'image' ? '图片' : '视频'} · {idx + 1}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-destructive hover:text-destructive"
                    onClick={() => handleRemove(idx)}
                  >
                    移除
                  </Button>
                </div>
                <div className="p-2">
                  {safe ? (
                    ex.kind === 'image' ? (
                      // eslint-disable-next-line @next/next/no-img-element -- 用户提供的对照示例外链
                      <img
                        src={ex.url}
                        alt=""
                        className="max-h-48 w-full rounded object-contain"
                        loading="lazy"
                      />
                    ) : (
                      // 用户上传或外链的示范片段，不一定提供字幕轨
                      // biome-ignore lint/a11y/useMediaCaption: 标记示例视频来自用户或第三方，无强制字幕
                      <video
                        src={ex.url}
                        className="max-h-56 w-full rounded object-contain"
                        controls
                        preload="metadata"
                      />
                    )
                  ) : (
                    <p className="text-xs text-destructive">链接格式无效，已阻止预览</p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

/** 右侧拓展区：每条标记的卡片（注释、复制、删除等）；可为单条标记在区内整体隐藏 */
export function MarkExtensionPanel({
  marks,
  words,
  taskId,
  focusMarkId,
  annotationFocusMarkId,
  onAnnotationFocusHandled,
  extensionHidden,
  onBeginAnnotation,
  onUpdateMarkAnnotation,
  onSetMarkMediaExamples,
  /** 将示例文件上传到后端；不传则仅支持粘贴外链 */
  uploadMarkMedia,
  onRemoveMark,
}: {
  marks: TranscriptMark[]
  words: TranscriptWord[]
  taskId: string
  /** 非 null 时滚动到对应标记卡片（如自转写区右键「在拓展区定位」） */
  focusMarkId: string | null
  /** 非 null 时在滚动后聚焦该条注释输入框（右键「添加注释」）；须已为 `{ text }` 模板 */
  annotationFocusMarkId: string | null
  onAnnotationFocusHandled: () => void
  extensionHidden?: Record<string, boolean>
  /** 新建标记 annotation 为 null，点此写入模板 `{ text: null }` 并出现输入框 */
  onBeginAnnotation: (taskId: string, markId: string) => void
  onUpdateMarkAnnotation: (taskId: string, markId: string, text: string) => void
  onSetMarkMediaExamples: (
    taskId: string,
    markId: string,
    examples: TranscriptMarkMediaExample[],
  ) => void
  uploadMarkMedia?: (file: File) => Promise<{ playbackUrl: string; kind: 'image' | 'video' }>
  onRemoveMark: (taskId: string, markId: string) => void
}) {
  const cardRefs = useRef<Record<string, HTMLLIElement | null>>({})
  const annotationRefs = useRef<Record<string, HTMLTextAreaElement | null>>({})

  const visibleMarks = useMemo(
    () => marks.filter((m) => !(extensionHidden?.[m.id] === true)),
    [marks, extensionHidden],
  )

  const hiddenCount = marks.length - visibleMarks.length

  useEffect(() => {
    if (!focusMarkId) return
    const el =
      cardRefs.current[focusMarkId] ??
      (typeof document !== 'undefined'
        ? document.getElementById(`mark-extension-${focusMarkId}`)
        : null)
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [focusMarkId])

  useEffect(() => {
    if (!annotationFocusMarkId) return
    const t = window.setTimeout(() => {
      const ta = annotationRefs.current[annotationFocusMarkId]
      ta?.focus()
      onAnnotationFocusHandled()
    }, 0)
    return () => window.clearTimeout(t)
  }, [annotationFocusMarkId, onAnnotationFocusHandled])

  if (marks.length === 0) {
    return (
      <aside
        className="rounded-md border border-dashed bg-muted/30 p-4 text-sm text-muted-foreground"
        aria-label="标记拓展区"
      >
        <p className="font-medium text-foreground">拓展区</p>
        <p className="mt-2 leading-relaxed">
          添加标记后，可在此区域添加注释、示例图片/视频链接或复制文本；新建标记需先点击「添加注释」或「添加示例资源」。在转写中已标记的文字上
          <strong className="font-medium text-foreground">左键</strong>
          可切换右侧是否展示该标记的整块卡片，
          <strong className="font-medium text-foreground">右键</strong>
          可打开菜单。
        </p>
      </aside>
    )
  }

  if (visibleMarks.length === 0) {
    return (
      <aside
        className="rounded-md border border-dashed border-border bg-muted/30 p-4 text-sm text-muted-foreground"
        aria-label="标记拓展区"
      >
        <p className="font-medium text-foreground">拓展区</p>
        <p className="mt-2 leading-relaxed">
          当前共有 {marks.length} 条标记，均在右侧隐藏。请
          <strong className="font-medium text-foreground">左键</strong>
          点击转写中对应下划线标记，可重新在拓展区显示该标记的完整卡片。
        </p>
      </aside>
    )
  }

  return (
    <aside className="space-y-3" aria-label="标记拓展区">
      <div className="flex flex-wrap items-center justify-between space-x-2">
        <p className="text-sm font-medium text-foreground">拓展区 · 标记与注释</p>
        <span className="text-xs text-muted-foreground">
          显示 {visibleMarks.length}/{marks.length} 条
          {hiddenCount > 0 ? `（${hiddenCount} 条已隐藏）` : null}
        </span>
      </div>
      <ul className="list-none space-y-3 p-0">
        {visibleMarks.map((mark) => {
          const seq = marks.findIndex((m) => m.id === mark.id) + 1
          return (
            <li
              key={mark.id}
              id={`mark-extension-${mark.id}`}
              ref={(el) => {
                cardRefs.current[mark.id] = el
              }}
              className="rounded-md border border-border bg-card p-3 text-sm shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between space-x-2 space-y-0">
                <span className="min-w-0 text-sm font-medium text-foreground">标记 {seq}</span>
                <div className="flex shrink-0 items-center space-x-1 space-y-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 shrink-0 border-0 p-0 text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground"
                    aria-label="复制该标记对应的转写文本"
                    title="复制文本"
                    onClick={() => {
                      const plain = transcriptPlainTextForMark(words, mark)
                      void navigator.clipboard.writeText(plain).then(
                        () => {
                          toast.success('已复制该标记文本')
                        },
                        () => {
                          toast.error('复制失败')
                        },
                      )
                    }}
                  >
                    <Copy className="h-4 w-4" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 shrink-0 border-0 p-0 text-muted-foreground shadow-none hover:bg-transparent hover:text-destructive"
                    aria-label="删除该标记"
                    title="删除"
                    onClick={() => onRemoveMark(taskId, mark.id)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
              </div>
              {mark.annotation == null ? (
                <div className="mt-3 flex flex-wrap items-center space-x-2 space-y-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onBeginAnnotation(taskId, mark.id)}
                  >
                    添加注释
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onBeginAnnotation(taskId, mark.id)}
                  >
                    添加示例资源
                  </Button>
                </div>
              ) : (
                <>
                  <label className="mt-3 block">
                    <span className="text-xs text-muted-foreground">注释（可选）</span>
                    <textarea
                      ref={(el) => {
                        annotationRefs.current[mark.id] = el
                      }}
                      className={cn(
                        'mt-1 min-h-[64px] w-full resize-y rounded-md border border-input bg-background px-2 py-1.5 text-sm leading-relaxed shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      )}
                      value={mark.annotation.text ?? ''}
                      placeholder=""
                      aria-label={`标记 ${seq} 的注释`}
                      onChange={(e) => onUpdateMarkAnnotation(taskId, mark.id, e.target.value)}
                    />
                  </label>
                  <MarkMediaExamplesBlock
                    taskId={taskId}
                    markId={mark.id}
                    seq={seq}
                    examples={mark.annotation.examples}
                    onSetExamples={onSetMarkMediaExamples}
                    uploadMarkMedia={uploadMarkMedia}
                  />
                </>
              )}
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
