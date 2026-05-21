'use client'

/**
 * 通用音频上传+识别组件。
 * 不区分访客/登录用户，调用方通过 adapter prop 注入对应的 API 实现。
 * 子模块见同目录 `types` / `lib`。
 */

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { messageFromUnknown } from '@/lib/error'
import { GUEST_TRY_MAX_BATCH, UPLOAD_CONSTRAINTS } from '@repo/shared'
import type { AudioMimeType } from '@repo/shared'
import { TRPCClientError } from '@trpc/client'
import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { isAllowedMime, sha256HexOfFile, uploadProgressLabel } from './lib'
import type { CompletedTask, UploadProgress, UploadTaskAdapter } from './types'

type FilePreviewRow = { key: string; url: string; name: string }

export interface AudioUploadRecognizerProps {
  /** 注入对应用户场景（访客 / 登录）的 API 适配器 */
  adapter: UploadTaskAdapter
  /** 每完成一个任务（上传+排队识别）时触发，可实时追加结果 */
  onTaskCreated: (task: CompletedTask) => void
  /** 是否已存在识别结果，用于控制按钮禁用和「重新上传」显示 */
  hasResults?: boolean
  /** 触发重新上传时回调（页面侧负责清空 completedTasks / marks 等状态） */
  onReset?: () => void
  /** 点击「在底部播放器中试听」时触发，提供本地 Blob URL 和文件名 */
  onLocalPreview?: (src: string, label: string) => void
  /** 最大批量文件数，默认使用 GUEST_TRY_MAX_BATCH */
  maxBatch?: number
}

export function AudioUploadRecognizer({
  adapter,
  onTaskCreated,
  hasResults = false,
  onReset,
  onLocalPreview,
  maxBatch,
}: AudioUploadRecognizerProps) {
  const [files, setFiles] = useState<File[]>([])
  const [filePreviews, setFilePreviews] = useState<FilePreviewRow[]>([])
  const [fileInputKey, setFileInputKey] = useState(0)
  /** Whisper ASR：请求上游 word_timestamps（词时间更准，整段转写可能变差）；默认关闭 */
  const [useWhisperWordTimestamps, setUseWhisperWordTimestamps] = useState(false)
  const [uploadState, setUploadState] = useState<'idle' | 'uploading' | 'error'>('idle')
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null)

  const effectiveMaxBatch = maxBatch ?? GUEST_TRY_MAX_BATCH

  useEffect(() => {
    if (files.length === 0) {
      setFilePreviews([])
      return
    }
    const entries: FilePreviewRow[] = files.map((f) => ({
      key: `${f.name}-${f.size}-${f.lastModified}`,
      url: URL.createObjectURL(f),
      name: f.name || 'audio',
    }))
    setFilePreviews(entries)
    return () => {
      for (const e of entries) URL.revokeObjectURL(e.url)
    }
  }, [files])

  const handleSubmit = async () => {
    if (files.length === 0) return

    for (const file of files) {
      const mimeTypeRaw = file.type || ''
      if (!mimeTypeRaw || !isAllowedMime(mimeTypeRaw)) {
        toast.error(`「${file.name}」格式不支持`, {
          description: '请使用 webm、mp3、wav、m4a 等常见音频格式。',
        })
        return
      }
      if (file.size > UPLOAD_CONSTRAINTS.maxSizeBytes) {
        toast.error(`「${file.name}」超过大小上限`, {
          description: `单文件不超过 ${Math.round(UPLOAD_CONSTRAINTS.maxSizeBytes / 1024 / 1024)} MB。`,
        })
        return
      }
    }

    setUploadState('uploading')
    setUploadProgress(null)
    const total = files.length
    let dedupInfoToastShown = false

    try {
      setUploadProgress({ phase: 'fingerprint', current: 0, total })
      const hashes = await Promise.all(files.map((f) => sha256HexOfFile(f)))

      const dedupRes = await adapter.resolveDedup(
        hashes.map((contentSha256) => ({
          contentSha256,
          language: 'en-US' as const,
          useWhisperWordTimestamps,
        })),
      )

      type MissRow = { file: File; hash: string }
      const misses: MissRow[] = []

      for (let i = 0; i < files.length; i++) {
        setUploadProgress({ phase: 'fingerprint', current: i + 1, total })
        const file = files[i]
        const r = dedupRes[i]
        if (!file || !r) throw new Error('去重结果数量与文件不一致')
        const hash = hashes[i]
        if (hash === undefined) throw new Error('指纹数量与文件不一致')

        if (r.kind === 'succeeded') {
          adapter.prefillTaskCache?.(r.taskId, r.authToken, r.cachedTask)
          const t: CompletedTask = {
            taskId: r.taskId,
            authToken: r.authToken,
            fileName: file.name || 'audio',
          }
          onTaskCreated(t)
          if (!dedupInfoToastShown) {
            toast.info('检测到相同音频，已直接展示历史识别结果', { id: 'upload-dedup-hit' })
            dedupInfoToastShown = true
          }
          continue
        }
        if (r.kind === 'inflight') {
          const t: CompletedTask = {
            taskId: r.taskId,
            authToken: r.authToken,
            fileName: file.name || 'audio',
          }
          onTaskCreated(t)
          if (!dedupInfoToastShown) {
            toast.info('检测到相同音频，已关联进行中的识别任务', { id: 'upload-dedup-inflight' })
            dedupInfoToastShown = true
          }
          continue
        }
        misses.push({ file, hash })
      }

      if (misses.length > 0) {
        const tickets = await adapter.createUploadUrlBatch(
          misses.map((m) => ({
            mimeType: (m.file.type || '') as AudioMimeType,
            sizeBytes: m.file.size,
          })),
        )

        for (let j = 0; j < misses.length; j++) {
          const ticket = tickets[j]
          const miss = misses[j]
          if (!ticket || !miss) throw new Error('上传票据数量与文件不一致')
          const { file, hash } = miss
          setUploadProgress({ phase: 'upload', current: j + 1, total: misses.length })

          const mimeType = (file.type || '') as AudioMimeType
          const form = new FormData()
          form.append('file', file, file.name || 'audio')

          const res = await fetch(ticket.uploadUrl, {
            method: 'POST',
            headers: {
              'x-object-key': ticket.objectKey,
              'x-content-type': mimeType,
            },
            body: form,
          })
          if (!res.ok) throw new Error(`「${file.name}」上传失败: ${res.status}`)

          const result = await adapter.createTask({
            audioObjectKey: ticket.objectKey,
            language: 'en-US',
            mimeType,
            sizeBytes: file.size,
            contentSha256: hash,
            useWhisperWordTimestamps,
          })
          if (result.reused && result.cachedTask) {
            adapter.prefillTaskCache?.(result.taskId, result.authToken, result.cachedTask)
          }
          const t: CompletedTask = {
            taskId: result.taskId,
            authToken: result.authToken,
            fileName: file.name || 'audio',
          }
          onTaskCreated(t)
        }
      }

      setUploadState('idle')
      setUploadProgress(null)
    } catch (err) {
      toast.error(messageFromUnknown(err, '处理失败'), {
        id: 'upload-submit',
        description:
          err instanceof TRPCClientError && err.data?.code
            ? `错误代码：${String(err.data.code)}`
            : undefined,
      })
      setUploadState('error')
      setUploadProgress(null)
    }
  }

  const handleReset = () => {
    setFiles([])
    setFileInputKey((k) => k + 1)
    setUploadState('idle')
    setUploadProgress(null)
    setUseWhisperWordTimestamps(true)
    onReset?.()
  }

  return (
    <>
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Whisper 词级时间戳</CardTitle>
        </CardHeader>
        <CardContent>
          <label className="flex cursor-pointer items-start">
            <input
              type="checkbox"
              className="mt-1 mr-3 h-4 w-4 shrink-0 rounded border-input"
              checked={useWhisperWordTimestamps}
              onChange={(e) => setUseWhisperWordTimestamps(e.target.checked)}
            />
            <span className="text-sm leading-relaxed text-foreground">
              开启上游 <code className="rounded bg-muted px-1 py-0.5 text-xs">word_timestamps</code>
              ：词与音频对齐更细，但同一段音频的整段转写有时不如关闭时完整。
            </span>
          </label>
        </CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>选择音频文件</CardTitle>
        </CardHeader>
        <CardContent>
          <input
            key={fileInputKey}
            type="file"
            multiple
            accept={UPLOAD_CONSTRAINTS.allowedMimeTypes.join(',')}
            className="block w-full text-sm text-muted-foreground file:mr-4 file:rounded-md file:border-0 file:bg-secondary file:px-4 file:py-2 file:text-sm file:font-medium file:text-secondary-foreground"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? [])
              if (list.length > effectiveMaxBatch) {
                toast.error('一次选择的文件过多', {
                  description: `最多同时选择 ${effectiveMaxBatch} 个文件。`,
                })
                e.target.value = ''
                setFiles([])
                return
              }
              setFiles(list)
            }}
          />
          {files.length > 0 && (
            <ul className="mt-3 list-none space-y-2 p-0 text-xs text-muted-foreground">
              {files.map((f) => (
                <li key={`${f.name}-${f.size}-${f.lastModified}`}>
                  {f.name} · {(f.size / 1024).toFixed(1)} KB
                  {f.type ? ` · ${f.type}` : ''}
                </li>
              ))}
            </ul>
          )}
          {filePreviews.length > 0 && onLocalPreview && (
            <div className="mt-4 border-t pt-4">
              <p className="mb-3 text-sm font-medium text-foreground">本地试听</p>
              <ul className="list-none space-y-4 p-0">
                {filePreviews.map((row) => (
                  <li key={row.key}>
                    <p className="mb-2 text-xs text-muted-foreground">{row.name}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onLocalPreview(row.url, row.name)}
                    >
                      在底部播放器中试听
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {uploadState === 'uploading' && (
            <output
              className="mt-4 flex items-center space-x-2 rounded-md border border-dashed bg-muted/40 px-3 py-3 text-sm text-muted-foreground"
              aria-live="polite"
            >
              <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden />
              <span>{uploadProgressLabel(uploadProgress)}</span>
            </output>
          )}
          <div className="mt-4">
            <Button
              onClick={handleSubmit}
              disabled={files.length === 0 || uploadState === 'uploading' || hasResults}
            >
              {uploadState === 'uploading' ? uploadProgressLabel(uploadProgress) : '上传并开始识别'}
            </Button>
            {hasResults && (
              <Button variant="outline" className="ml-3" type="button" onClick={handleReset}>
                重新上传
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </>
  )
}
