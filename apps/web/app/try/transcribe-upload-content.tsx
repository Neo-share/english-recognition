'use client'

/**
 * 上传音频即时识别：访客 `/try` 与登录 `/transcribe` 共用主体。
 * 访客走 guest tRPC；登录走 session + createUploadUrl/createTask/getTask。
 */

import { AudioUploadRecognizer } from '@/components/audio-upload-recognizer'
import type { UploadTaskAdapter } from '@/components/audio-upload-recognizer/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/cn'
import { trpc } from '@/lib/trpc/shared'
import { ROUTES, type TranscribeTask } from '@repo/shared'
import type { AppRouter } from '@repo/trpc'
import type { inferRouterOutputs } from '@trpc/server'
import { Eye, PenLine, X } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AudioWithSeekControls, type PlaybackLyricsMode } from './audio-with-seek-controls'
import { GuestTaskResult } from './guest-task-result'
import {
  type TrySessionScope,
  clearSessionBridge,
  manualMarkStorageKey,
  persistCompletedTasks,
  restoreCompletedTasks,
} from './lib/guest-session-bridge'
import type { CompletedUploadTaskRow, DockAudioState } from './types'

type SpeechGetTaskOutput = inferRouterOutputs<AppRouter>['speech']['getTask']
type SpeechGuestGetTaskOutput = inferRouterOutputs<AppRouter>['speech']['guestGetTask']

/** tRPC Query 缓存要求 `null` 而非 `undefined`，且形状须与 `inferRouterOutputs` 一致 */
function taskPayloadForSpeechQueryCache<T extends SpeechGetTaskOutput | SpeechGuestGetTaskOutput>(
  task: TranscribeTask,
): T {
  return {
    ...task,
    transcriptWords: task.transcriptWords ?? null,
    transcriptSegments: task.transcriptSegments ?? null,
    savedMarks: task.savedMarks ?? null,
    savedTranscriptText: task.savedTranscriptText ?? null,
    savedTranscriptWords: task.savedTranscriptWords ?? null,
    savedPhonetics: task.savedPhonetics ?? null,
  } as T
}

export type TranscribeUploadVariant = 'guest' | 'authed'

export function TranscribeUploadContent({ variant }: { variant: TranscribeUploadVariant }) {
  const sessionScope: TrySessionScope = variant === 'guest' ? 'try' : 'transcribe'
  const [completedTasks, setCompletedTasks] = useState<CompletedUploadTaskRow[]>([])
  const [dockAudio, setDockAudio] = useState<DockAudioState | null>(null)
  const [dockLyricsMode, setDockLyricsMode] = useState<PlaybackLyricsMode>('words')

  const setDockAudioFromUi = useCallback((next: DockAudioState | null) => {
    setDockLyricsMode('words')
    setDockAudio(next)
  }, [])
  const [manualMarkMode, setManualMarkMode] = useState(false)
  const [sessionHydrated, setSessionHydrated] = useState(false)

  /** 底部播放器任意「生成标记」按钮：先进入转写区编辑模式再执行原逻辑 */
  const wrapDockMarkHandler = useCallback((fn: ((timeSec: number) => void) | undefined) => {
    if (!fn) return undefined
    return (timeSec: number) => {
      setManualMarkMode(true)
      fn(timeSec)
    }
  }, [])

  const guestResolveDedupBatch = trpc.speech.guestResolveDedupBatch.useMutation()
  const guestCreateUploadUrlBatch = trpc.speech.guestCreateUploadUrlBatch.useMutation()
  const guestCreateTask = trpc.speech.guestCreateTask.useMutation()
  const createUploadUrl = trpc.speech.createUploadUrl.useMutation()
  const createTaskAuthed = trpc.speech.createTask.useMutation()
  const utils = trpc.useUtils()

  const loggedInAdapter: UploadTaskAdapter = useMemo(
    () => ({
      resolveDedup: async (items) => items.map(() => ({ kind: 'miss' as const })),
      createUploadUrlBatch: (items) =>
        Promise.all(items.map((item) => createUploadUrl.mutateAsync(item))),
      createTask: async (params) => {
        const r = await createTaskAuthed.mutateAsync({
          audioObjectKey: params.audioObjectKey,
          language: params.language,
          mimeType: params.mimeType,
          sizeBytes: params.sizeBytes,
          useWhisperWordTimestamps: params.useWhisperWordTimestamps,
        })
        return { taskId: r.taskId, reused: false }
      },
      prefillTaskCache: (taskId, _authToken, task) => {
        utils.speech.getTask.setData(
          { id: taskId },
          taskPayloadForSpeechQueryCache<SpeechGetTaskOutput>(task as TranscribeTask),
        )
      },
    }),
    [createTaskAuthed, createUploadUrl, utils.speech.getTask],
  )

  const guestAdapter: UploadTaskAdapter = useMemo(
    () => ({
      resolveDedup: async (items) => {
        const res = await guestResolveDedupBatch.mutateAsync({ items })
        return res.map((r) => {
          if (r.kind === 'succeeded') {
            if (!r.guestSecret) throw new Error('guestSecret missing')
            return {
              kind: 'succeeded' as const,
              taskId: r.taskId,
              authToken: r.guestSecret,
              cachedTask: r.task,
            }
          }
          if (r.kind === 'inflight') {
            if (!r.guestSecret) throw new Error('guestSecret missing')
            return { kind: 'inflight' as const, taskId: r.taskId, authToken: r.guestSecret }
          }
          return { kind: 'miss' as const }
        })
      },
      createUploadUrlBatch: (items) => guestCreateUploadUrlBatch.mutateAsync({ items }),
      createTask: async (params) => {
        const r = await guestCreateTask.mutateAsync(params)
        if (!r.guestSecret) throw new Error('guestSecret missing')
        return { taskId: r.taskId, authToken: r.guestSecret, reused: r.reused, cachedTask: r.task }
      },
      prefillTaskCache: (taskId, authToken, task) => {
        if (authToken) {
          utils.speech.guestGetTask.setData(
            { id: taskId, guestSecret: authToken },
            taskPayloadForSpeechQueryCache<SpeechGuestGetTaskOutput>(task as TranscribeTask),
          )
        }
      },
    }),
    [guestCreateTask, guestCreateUploadUrlBatch, guestResolveDedupBatch, utils.speech.guestGetTask],
  )

  const adapter = variant === 'guest' ? guestAdapter : loggedInAdapter

  useEffect(() => {
    const restored = restoreCompletedTasks(sessionScope)
    if (restored?.length) {
      setCompletedTasks(restored)
    }
    try {
      if (sessionStorage.getItem(manualMarkStorageKey(sessionScope)) === '1') {
        setManualMarkMode(true)
      }
    } catch {
      /* */
    }
    setSessionHydrated(true)
  }, [sessionScope])

  useEffect(() => {
    if (!sessionHydrated) return
    persistCompletedTasks(sessionScope, completedTasks)
  }, [completedTasks, sessionHydrated, sessionScope])

  useEffect(() => {
    if (!sessionHydrated) return
    try {
      sessionStorage.setItem(manualMarkStorageKey(sessionScope), manualMarkMode ? '1' : '0')
    } catch {
      /* quota */
    }
  }, [manualMarkMode, sessionHydrated, sessionScope])

  const handleTaskCreated = ({
    taskId,
    authToken,
    fileName,
  }: {
    taskId: string
    authToken?: string
    fileName: string
  }) => {
    if (variant === 'guest') {
      if (!authToken) throw new Error('guestSecret missing')
      setCompletedTasks((prev) => [...prev, { taskId, guestSecret: authToken, fileName }])
      return
    }
    setCompletedTasks((prev) => [...prev, { taskId, fileName }])
  }

  const handleReset = () => {
    clearSessionBridge(sessionScope)
    setCompletedTasks([])
    setDockAudioFromUi(null)
    setManualMarkMode(false)
  }

  const hasResults = completedTasks.length > 0
  const taskBinding = variant === 'guest' ? 'guest' : 'owned'

  return (
    <div
      className={cn(
        'mx-auto px-6 py-10',
        hasResults ? 'max-w-5xl' : 'max-w-2xl',
        dockAudio && 'pb-40',
      )}
    >
      <div className="mb-8 flex flex-wrap items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">上传音频 · 即时识别</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {variant === 'guest'
              ? '无需登录，可选多个文件；上传后在本页查看各文件的转写与评分。'
              : '已登录：可选多个文件，任务归属当前账号；上传后在本页查看转写与评分。'}
          </p>
        </div>
        {variant === 'guest' ? (
          <Link
            href={ROUTES.home}
            className="text-sm text-muted-foreground underline underline-offset-4"
          >
            返回首页
          </Link>
        ) : (
          <Link
            href={ROUTES.dashboard}
            className="text-sm text-muted-foreground underline underline-offset-4"
          >
            练习记录
          </Link>
        )}
      </div>

      <AudioUploadRecognizer
        adapter={adapter}
        onTaskCreated={handleTaskCreated}
        hasResults={hasResults}
        onReset={handleReset}
        onLocalPreview={(src, label) => setDockAudioFromUi({ src, label })}
      />

      {hasResults && (
        <Card>
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>识别结果</CardTitle>
              <Button
                type="button"
                variant={manualMarkMode ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setManualMarkMode((v) => !v)}
                aria-pressed={manualMarkMode}
              >
                {manualMarkMode ? (
                  <>
                    <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    切换为显示模式
                  </>
                ) : (
                  <>
                    <PenLine className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    切换为编辑模式
                  </>
                )}
              </Button>
            </div>
            {manualMarkMode ? (
              <CardDescription>
                <strong>编辑模式</strong>
                ：未标记词<strong>右键</strong>可「标记此词」「添加音标」；左键拖动多词后在高亮区
                <strong>右键</strong>可「标记选中」；已标记词<strong>左键</strong>切换拓展卡片，
                <strong>右键</strong>打开标记菜单。
              </CardDescription>
            ) : (
              <CardDescription>
                <strong>显示模式</strong>
                ：可划选复制文本。已标记词<strong>左键</strong>切换右侧拓展卡片，
                <strong>右键</strong>打开菜单。
              </CardDescription>
            )}
          </CardHeader>
          <CardContent>
            {completedTasks.map((t, idx) => (
              <GuestTaskResult
                key={`${t.taskId}-${idx}`}
                taskId={t.taskId}
                fileName={t.fileName}
                guestSecret={t.guestSecret}
                manualMarkMode={manualMarkMode}
                onOpenDockAudio={setDockAudioFromUi}
                taskBinding={taskBinding}
                sessionScope={sessionScope}
              />
            ))}
          </CardContent>
        </Card>
      )}

      {variant === 'guest' ? (
        <p className="mt-8 text-center text-xs text-muted-foreground">
          需要保存练习记录？{' '}
          <Link href={ROUTES.register} className="underline underline-offset-4">
            注册账号
          </Link>
        </p>
      ) : null}

      {dockAudio ? (
        <section
          className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 shadow-[0_-8px_30px_rgba(0,0,0,0.12)] backdrop-blur supports-[backdrop-filter]:bg-background/85"
          aria-label="音频播放器"
        >
          <div className="mx-auto max-w-5xl px-4 py-3 sm:px-6">
            <div className="mb-2 flex items-center space-x-2">
              <p
                className="min-w-0 flex-1 truncate text-sm font-medium text-foreground"
                title={dockAudio.label}
              >
                {dockAudio.label}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 w-8 shrink-0 p-0"
                onClick={() => setDockAudioFromUi(null)}
                aria-label="关闭底部播放器"
              >
                <X className="h-4 w-4" aria-hidden />
              </Button>
            </div>
            <AudioWithSeekControls
              key={dockAudio.src}
              src={dockAudio.src}
              playbackLyricsMode={dockLyricsMode}
              onPlaybackLyricsModeChange={setDockLyricsMode}
              transcriptSegments={dockAudio.transcriptSegments}
              transcriptWords={dockAudio.transcriptWords}
              transcriptPlainFallback={dockAudio.transcriptPlainFallback}
              onMarkSentenceAtTime={wrapDockMarkHandler(dockAudio.onMarkSentenceAtTime)}
              onMarkWindowAtTime={wrapDockMarkHandler(dockAudio.onMarkWindowAtTime)}
              onMarkLookbackAtTime={wrapDockMarkHandler(dockAudio.onMarkLookbackAtTime)}
              onMarkCurrentSegmentAtTime={wrapDockMarkHandler(dockAudio.onMarkCurrentSegmentAtTime)}
              onMarkPreviousSegmentAtTime={wrapDockMarkHandler(
                dockAudio.onMarkPreviousSegmentAtTime,
              )}
            />
          </div>
        </section>
      ) : null}
    </div>
  )
}
