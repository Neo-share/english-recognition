'use client'

/**
 * 单条任务的转写/评分展示与编辑（访客 guestGetTask / 登录 getTask）。
 * 与父组件分离是为了每个任务独立订阅各自查询。
 * 子模块见同目录：
 *   hooks/use-drag-select   — 手动框选拖动逻辑
 *   hooks/use-guest-save    — 登录后认领任务并调用 saveTask*
 *   guest-save-panel        — 保存按钮区 UI
 */

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { trpc } from '@/lib/trpc/shared'
import {
  type CreateMarkMediaUploadUrlOutput,
  MARK_MEDIA_UPLOAD_CONSTRAINTS,
  ROUTES,
  type TranscriptWord,
  aggregatePhoneticsByWordIndexFromMarks,
} from '@repo/shared'
import { Loader2, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  AUDIO_AUTO_MARK_HALF_WINDOW_SEC,
  AUDIO_LOOKBACK_MARK_SEC,
  GUEST_TASK_POLL_INTERVAL_MS,
  TRY_EXTENSION_SPLIT_GRID_CLASS,
  TRY_EXTENSION_SPLIT_LABEL,
  TRY_PLAYER_MARK_ACTIONS,
  type TryExtensionSplitId,
} from './constants'
import { GuestSavePanel } from './guest-save-panel'
import { useDragSelect } from './hooks/use-drag-select'
import { useGuestSave } from './hooks/use-guest-save'
import { useMarkState } from './hooks/use-mark-state'
import { usePhoneticState } from './hooks/use-phonetic-state'
import {
  type TrySessionScope,
  clearTaskDraft,
  persistTaskDraft,
  restoreTaskDraft,
} from './lib/guest-session-bridge'
import { messageFromUnknown } from './lib/helpers'
import {
  inferMarkMediaMimeType,
  markMediaKindFromMime,
  uploadMarkMediaWithTicket,
} from './lib/mark-media-upload'
import { mergeLegacyWordPhoneticsMapIfMissingIntoMarks } from './lib/phonetics-marks-merge'
import { MarkExtensionPanel } from './mark-extension-panel'
import { PhoneticEditorDialog } from './phonetic-editor-dialog'
import { PhoneticMultiEditorDialog } from './phonetic-multi-editor-dialog'
import { TranscriptArea } from './transcript-area'
import { MarkContextMenu, UnmarkedWordContextMenu } from './transcript-context-menu'
import type { CompletedUploadTaskRow, DockAudioState } from './types'

function ScoreBox({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="font-mono text-2xl font-semibold">{Math.round(value)}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  )
}

/**
 * 单条任务的转写/评分展示。
 * - `taskBinding==='guest'`：订阅 `guestGetTask`（需 `guestSecret`）。
 * - `taskBinding==='owned'`：订阅 `getTask`（登录转写页，任务已属当前用户）。
 */
export function GuestTaskResult({
  taskId,
  guestSecret,
  fileName,
  manualMarkMode,
  onOpenDockAudio,
  taskBinding,
  sessionScope,
}: CompletedUploadTaskRow & {
  manualMarkMode: boolean
  onOpenDockAudio: (payload: DockAudioState) => void
  taskBinding: 'guest' | 'owned'
  sessionScope: TrySessionScope
}) {
  const queryFailToasted = useRef(false)
  const taskFailedToasted = useRef(false)

  const utils = trpc.useUtils()
  const createMarkMediaOwned = trpc.speech.createMarkMediaUploadUrl.useMutation()
  const createMarkMediaGuest = trpc.speech.guestCreateMarkMediaUploadUrl.useMutation()
  const pollInterval = (q: { state: { data?: { status?: string } } }) => {
    const s = q.state.data?.status
    return s === 'succeeded' || s === 'failed' ? false : GUEST_TASK_POLL_INTERVAL_MS
  }

  const guestTaskQuery = trpc.speech.guestGetTask.useQuery(
    { id: taskId, guestSecret: guestSecret ?? '' },
    {
      enabled: taskBinding === 'guest' && !!taskId && !!guestSecret,
      refetchInterval: pollInterval,
    },
  )
  const ownedTaskQuery = trpc.speech.getTask.useQuery(
    { id: taskId },
    { enabled: taskBinding === 'owned' && !!taskId, refetchInterval: pollInterval },
  )
  const taskQuery = taskBinding === 'owned' ? ownedTaskQuery : guestTaskQuery
  const taskData = taskQuery.data
  const transcriptWordsForMarks = taskData?.transcriptWords as TranscriptWord[] | null | undefined

  const restoredDraft = restoreTaskDraft(sessionScope, taskId)

  const {
    marks,
    markedWordIndices,
    addManualMarkRange,
    addMarkForSentenceAtTime,
    addMarkForHalfWindowAtTime,
    addMarkLookbackBeforeClickTime,
    addMarkForCurrentSegmentAtTime,
    addMarkForPreviousSegmentAtTime,
    addOrUpdatePhoneticsMark,
    openMarkAnnotationTemplate,
    updateMarkAnnotation,
    setMarkMediaExamples,
    removeMark,
    replaceMarks,
    clearMarks,
  } = useMarkState(restoredDraft?.marks, transcriptWordsForMarks ?? null)

  const marksHydratedForTaskIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (marksHydratedForTaskIdRef.current === taskId) return
    if (!taskData?.transcriptWords?.length || taskData.status !== 'succeeded') return
    marksHydratedForTaskIdRef.current = taskId
    const words = taskData.transcriptWords
    const fromDraft = restoredDraft?.marks ?? []
    const fromServer = taskData.savedMarks ?? []
    let merged = fromDraft.length > 0 ? fromDraft : fromServer
    merged = mergeLegacyWordPhoneticsMapIfMissingIntoMarks(
      merged,
      taskData.savedPhonetics?.wordPhonetics ?? {},
      words,
    )
    const legacyDraftWp = restoredDraft?.wordPhonetics
    if (legacyDraftWp && typeof legacyDraftWp === 'object') {
      merged = mergeLegacyWordPhoneticsMapIfMissingIntoMarks(
        merged,
        legacyDraftWp as Record<string, string>,
        words,
      )
    }
    replaceMarks(merged, words)
  }, [
    taskId,
    taskData?.status,
    taskData?.transcriptWords,
    taskData?.savedMarks,
    taskData?.savedPhonetics?.wordPhonetics,
    restoredDraft?.marks,
    restoredDraft?.wordPhonetics,
    replaceMarks,
  ])

  const {
    ipaGlobalVisible,
    ipaHiddenByWord,
    toggleIpaHiddenForWord,
    hideAllIpa,
    showAllIpa,
    hydrateFromSnapshot,
  } = usePhoneticState(
    restoredDraft
      ? {
          ipaGlobalVisible: restoredDraft.ipaGlobalVisible,
          ipaHiddenByWord: restoredDraft.ipaHiddenByWord,
        }
      : undefined,
  )

  const wordPhonetics = useMemo(() => aggregatePhoneticsByWordIndexFromMarks(marks), [marks])
  const hasStoredIpa = useMemo(
    () => Object.values(wordPhonetics).some((s) => Boolean(s?.trim())),
    [wordPhonetics],
  )

  const retranscribeGuest = trpc.speech.guestRetranscribeTask.useMutation({
    onSuccess: (data) => {
      if (!guestSecret) return
      utils.speech.guestGetTask.setData({ id: taskId, guestSecret }, data)
      void utils.speech.getTask.invalidate({ id: taskId })
      clearTaskDraft(sessionScope, taskId)
      replaceMarks([])
      hydrateFromSnapshot({
        wordPhonetics: {},
        ipaGlobalVisible: true,
        ipaHiddenByWord: {},
      })
      toast.success('已重新排队识别，正在刷新…')
    },
    onError: (e) => toast.error(e.message),
  })

  const retranscribeOwned = trpc.speech.retranscribeTask.useMutation({
    onSuccess: (data) => {
      utils.speech.getTask.setData({ id: taskId }, data)
      clearTaskDraft(sessionScope, taskId)
      replaceMarks([])
      hydrateFromSnapshot({
        wordPhonetics: {},
        ipaGlobalVisible: true,
        ipaHiddenByWord: {},
      })
      toast.success('已重新排队识别，正在刷新…')
    },
    onError: (e) => toast.error(e.message),
  })

  const [confirmKind, setConfirmKind] = useState<'retranscribe' | 'clearMarks' | null>(null)

  const requestRetranscribe = useCallback(() => {
    setConfirmKind('retranscribe')
  }, [])

  const executeRetranscribe = useCallback(() => {
    setConfirmKind(null)
    if (taskBinding === 'owned') {
      retranscribeOwned.mutate({ id: taskId })
      return
    }
    if (!guestSecret) return
    retranscribeGuest.mutate({ id: taskId, guestSecret })
  }, [guestSecret, retranscribeGuest, retranscribeOwned, taskBinding, taskId])

  useEffect(() => {
    persistTaskDraft(sessionScope, taskId, {
      marks,
      ipaGlobalVisible,
      ipaHiddenByWord,
    })
  }, [taskId, marks, ipaGlobalVisible, ipaHiddenByWord, sessionScope])

  const {
    isLoggedIn,
    saveButtonsDisabled,
    runGuestSaveAll,
    runGuestSaveMarks,
    runGuestSaveTranscript,
    runGuestSavePhonetics,
  } = useGuestSave({
    taskBinding,
    taskId,
    guestSecret,
    taskData,
    transcriptWordsForMarks,
    marks,
    ipaGlobalVisible,
    ipaHiddenByWord,
    replaceMarks,
    hydrateFromSnapshot,
  })

  const transcriptRef = useRef<HTMLDivElement>(null)
  const transcriptWordCount = transcriptWordsForMarks?.length ?? 0

  const {
    manualDragPreview,
    pendingManualRange,
    unmarkedWordMenu,
    handleTranscriptWordMouseDown,
    handleTranscriptContainerMouseDown,
    handleTranscriptContainerContextMenu,
    openUnmarkedWordMenu,
    handlePendingRangeContextMenu,
    closeUnmarkedWordMenu,
    markSingleWordFromMenu,
    markSelectionFromMenu,
    cancelUnmarkedSelection,
  } = useDragSelect({
    transcriptRef,
    marks,
    manualMarkMode,
    addManualMarkRange: (lo, hi) => {
      const w = taskData?.transcriptWords
      const r = addManualMarkRange(lo, hi, w)
      if (r === 'overlap') toast.error('与已有标记在词上重叠')
    },
    transcriptWordCount,
  })

  /** 右键菜单：屏幕坐标 + 标记 id + 被点击的词下标（用于该词音标显隐） */
  const [markContextMenu, setMarkContextMenu] = useState<{
    x: number
    y: number
    markId: string
    wordIndex: number
  } | null>(null)
  /** 驱动右侧拓展区滚动定位到对应标记卡片 */
  const [extensionFocusMarkId, setExtensionFocusMarkId] = useState<string | null>(null)
  /** 定位后聚焦该条注释输入框（与 extensionFocusMarkId 可同时设置） */
  const [annotationFocusMarkId, setAnnotationFocusMarkId] = useState<string | null>(null)
  const handleAnnotationFocusHandled = useCallback(() => setAnnotationFocusMarkId(null), [])
  /** 大屏下右侧拓展区是否收起（仅左侧转写全宽） */
  const [extensionCollapsed, setExtensionCollapsed] = useState(false)
  /** 拓展区宽度缩放：fr 比例，默认 7:3 */
  const [extensionSplit, setExtensionSplit] = useState<TryExtensionSplitId>('7-3')
  /** 某 markId 为 true 时在拓展区隐藏该标记的整块拓展卡片（转写区左键切换） */
  const [extensionHiddenByMark, setExtensionHiddenByMark] = useState<Record<string, boolean>>({})
  /** 打开音标输入框时的词下标区间（单词时 lo===hi） */
  const [phoneticEditRange, setPhoneticEditRange] = useState<{ lo: number; hi: number } | null>(
    null,
  )

  const openPhoneticEdit = useCallback(
    (wordIndex: number, selection?: { lo: number; hi: number }) => {
      if (selection) {
        setPhoneticEditRange({
          lo: Math.min(selection.lo, selection.hi),
          hi: Math.max(selection.lo, selection.hi),
        })
      } else {
        setPhoneticEditRange({ lo: wordIndex, hi: wordIndex })
      }
    },
    [],
  )

  const phoneticMultiIndices = useMemo(() => {
    if (!phoneticEditRange || phoneticEditRange.lo === phoneticEditRange.hi) return []
    const { lo, hi } = phoneticEditRange
    const a: number[] = []
    for (let i = lo; i <= hi; i++) a.push(i)
    return a
  }, [phoneticEditRange])

  const phoneticMultiInitialByIndex = useMemo(() => {
    const out: Record<number, string> = {}
    for (const i of phoneticMultiIndices) out[i] = wordPhonetics[i] ?? ''
    return out
  }, [phoneticMultiIndices, wordPhonetics])

  const closeMarkMenu = useCallback(() => setMarkContextMenu(null), [])

  const requestClearAllMarks = useCallback(() => {
    if (marks.length === 0) return
    setConfirmKind('clearMarks')
  }, [marks.length])

  const executeClearAllMarks = useCallback(() => {
    setConfirmKind(null)
    cancelUnmarkedSelection()
    closeUnmarkedWordMenu()
    clearMarks()
    setMarkContextMenu(null)
    setExtensionFocusMarkId(null)
    setAnnotationFocusMarkId(null)
    setExtensionHiddenByMark({})
    setPhoneticEditRange(null)
    toast.success('已清空标记')
  }, [cancelUnmarkedSelection, clearMarks, closeUnmarkedWordMenu])

  const uploadMarkMediaForTask = useCallback(
    async (file: File) => {
      const mime = inferMarkMediaMimeType(file)
      if (!mime) {
        throw new Error(
          '无法识别文件类型，请选择 jpg、png、webp、gif、mp4、webm 或 mov（部分浏览器对相册文件可能不报 MIME，可换用「文件」选图）',
        )
      }
      if (file.size > MARK_MEDIA_UPLOAD_CONSTRAINTS.maxSizeBytes) {
        throw new Error(
          `单文件不超过 ${Math.round(MARK_MEDIA_UPLOAD_CONSTRAINTS.maxSizeBytes / 1024 / 1024)} MB`,
        )
      }
      let ticket: CreateMarkMediaUploadUrlOutput
      if (taskBinding === 'owned') {
        ticket = await createMarkMediaOwned.mutateAsync({
          taskId,
          mimeType: mime,
          sizeBytes: file.size,
        })
      } else {
        const gs = guestSecret
        if (!gs) {
          throw new Error('缺少访客凭证，请刷新页面后重试')
        }
        ticket = await createMarkMediaGuest.mutateAsync({
          taskId,
          guestSecret: gs,
          mimeType: mime,
          sizeBytes: file.size,
        })
      }
      await uploadMarkMediaWithTicket(file, mime, ticket)
      return {
        playbackUrl: ticket.playbackUrl,
        kind: markMediaKindFromMime(mime),
      }
    },
    [createMarkMediaGuest, createMarkMediaOwned, guestSecret, taskBinding, taskId],
  )

  const toggleMarkExtensionPanelForMark = useCallback((markId: string) => {
    setExtensionHiddenByMark((prev) => ({
      ...prev,
      [markId]: !(prev[markId] === true),
    }))
  }, [])

  const openMarkContextMenu = useCallback(
    (e: React.MouseEvent, markId: string, wordIndex: number) => {
      setMarkContextMenu({ x: e.clientX, y: e.clientY, markId, wordIndex })
    },
    [],
  )

  const isConverting =
    !taskQuery.isError &&
    (!taskData || taskData.status === 'pending' || taskData.status === 'processing')

  useEffect(() => {
    if (!taskQuery.isError || queryFailToasted.current) return
    queryFailToasted.current = true
    toast.error(messageFromUnknown(taskQuery.error, '加载识别结果失败'), {
      id: `${sessionScope}-task-query-${taskId}`,
      description: fileName,
    })
  }, [sessionScope, taskQuery.isError, taskQuery.error, taskId, fileName])

  useEffect(() => {
    if (taskData?.status !== 'failed' || taskFailedToasted.current) return
    taskFailedToasted.current = true
    toast.error(taskData.errorMessage || '识别失败', {
      id: `${sessionScope}-task-failed-${taskId}`,
      description: fileName,
    })
  }, [sessionScope, taskData?.status, taskData?.errorMessage, taskId, fileName])

  const audioUrl = taskData?.audioUrl

  const toastMarkOverlap = useCallback(() => {
    toast.error('与已有标记在词上重叠')
  }, [])

  const handleMarkSentenceAtTime = useCallback(
    (timeSec: number) => {
      const result = addMarkForSentenceAtTime(taskData?.transcriptWords, timeSec)
      if (result === 'no_words') {
        toast.error('暂无词级时间轴，请待识别完成或确认 ASR 为 Whisper/Mock')
      }
      if (result === 'no_match') {
        toast.error('无法根据当前播放位置选中转写中的一句')
      }
      if (result === 'overlap') toastMarkOverlap()
    },
    [addMarkForSentenceAtTime, taskData?.transcriptWords, toastMarkOverlap],
  )

  const handleMarkWindowAtTime = useCallback(
    (timeSec: number) => {
      const result = addMarkForHalfWindowAtTime(taskData?.transcriptWords, timeSec)
      if (result === 'no_words') {
        toast.error('暂无词级时间轴，请待识别完成或确认 ASR 为 Whisper/Mock')
      }
      if (result === 'no_match') {
        toast.error(`范围标记：±${AUDIO_AUTO_MARK_HALF_WINDOW_SEC}s 内未覆盖任何词`)
      }
      if (result === 'overlap') toastMarkOverlap()
    },
    [addMarkForHalfWindowAtTime, taskData?.transcriptWords, toastMarkOverlap],
  )

  const handleMarkLookbackAtTime = useCallback(
    (timeSec: number) => {
      const result = addMarkLookbackBeforeClickTime(taskData?.transcriptWords, timeSec)
      if (result === 'no_words') {
        toast.error('暂无词级时间轴，请待识别完成或确认 ASR 为 Whisper/Mock')
      }
      if (result === 'no_match') {
        toast.error(`点击时刻往前 ${AUDIO_LOOKBACK_MARK_SEC}s 内未覆盖任何词`)
      }
      if (result === 'overlap') toastMarkOverlap()
    },
    [addMarkLookbackBeforeClickTime, taskData?.transcriptWords, toastMarkOverlap],
  )

  const handleMarkCurrentSegmentAtTime = useCallback(
    (timeSec: number) => {
      const result = addMarkForCurrentSegmentAtTime(
        taskData?.transcriptWords,
        taskData?.transcriptSegments ?? null,
        timeSec,
      )
      if (result === 'no_words') {
        toast.error('需要词级与语块数据')
      }
      if (result === 'no_match') {
        toast.error('当前位置无法得到语块内可标记的词')
      }
      if (result === 'overlap') toastMarkOverlap()
    },
    [
      addMarkForCurrentSegmentAtTime,
      taskData?.transcriptSegments,
      taskData?.transcriptWords,
      toastMarkOverlap,
    ],
  )

  const handleMarkPreviousSegmentAtTime = useCallback(
    (timeSec: number) => {
      const result = addMarkForPreviousSegmentAtTime(
        taskData?.transcriptWords,
        taskData?.transcriptSegments ?? null,
        timeSec,
      )
      if (result === 'no_words') {
        toast.error('需要词级与语块数据')
      }
      if (result === 'no_match') {
        toast.error('上一语块内无相交词')
      }
      if (result === 'overlap') toastMarkOverlap()
    },
    [
      addMarkForPreviousSegmentAtTime,
      taskData?.transcriptSegments,
      taskData?.transcriptWords,
      toastMarkOverlap,
    ],
  )

  const segmentMarkDockReady =
    Boolean(taskData?.transcriptSegments?.length) && Boolean(taskData?.transcriptWords?.length)

  return (
    <div className="mt-4 rounded-lg border p-4 first:mt-0">
      <p className="mb-3 text-sm font-medium">{fileName}</p>
      {audioUrl ? (
        <div className="mb-3">
          <p className="mb-2 text-xs text-muted-foreground">上传的音频</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onOpenDockAudio({
                src: audioUrl,
                label: fileName,
                transcriptSegments: taskData?.transcriptSegments ?? null,
                transcriptWords: taskData?.transcriptWords ?? null,
                transcriptPlainFallback: taskData?.transcript ?? null,
                ...(TRY_PLAYER_MARK_ACTIONS.sentence
                  ? { onMarkSentenceAtTime: handleMarkSentenceAtTime }
                  : {}),
                ...(TRY_PLAYER_MARK_ACTIONS.current
                  ? { onMarkWindowAtTime: handleMarkWindowAtTime }
                  : {}),
                ...(TRY_PLAYER_MARK_ACTIONS.lookback
                  ? { onMarkLookbackAtTime: handleMarkLookbackAtTime }
                  : {}),
                ...(segmentMarkDockReady
                  ? {
                      onMarkCurrentSegmentAtTime: handleMarkCurrentSegmentAtTime,
                      onMarkPreviousSegmentAtTime: handleMarkPreviousSegmentAtTime,
                    }
                  : {}),
              })
            }
          >
            在底部播放器中打开
          </Button>
        </div>
      ) : null}
      {isConverting && (
        <div className="mb-3 flex items-center space-x-2 rounded-md border border-dashed bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
          <span>正在识别与转换音频，请稍候…</span>
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between">
        <p className="text-sm text-muted-foreground">
          状态：{' '}
          <span
            className={cn(
              'font-medium',
              taskData?.status === 'succeeded' && 'text-emerald-600',
              taskData?.status === 'failed' && 'text-destructive',
            )}
          >
            {taskData?.status ?? '加载中…'}
          </span>
        </p>
        {taskData?.status === 'succeeded' || taskData?.status === 'failed' ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2 sm:mt-0"
            disabled={retranscribeGuest.isPending || retranscribeOwned.isPending}
            onClick={requestRetranscribe}
          >
            {retranscribeGuest.isPending || retranscribeOwned.isPending ? '处理中…' : '重新识别'}
          </Button>
        ) : null}
      </div>
      {taskData?.transcriptWords && taskData.transcriptWords.length > 0 ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between border-b border-border pb-2">
            <p className="text-xs font-medium text-muted-foreground">转写 / 拓展区</p>
            <div className="flex flex-wrap items-center space-x-2 space-y-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                aria-expanded={!extensionCollapsed}
                onClick={() => setExtensionCollapsed((v) => !v)}
              >
                {extensionCollapsed ? '展开拓展区' : '收起拓展区'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                disabled={marks.length === 0}
                title={marks.length === 0 ? '当前无标记' : '清空本任务全部标记'}
                onClick={requestClearAllMarks}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5 sm:mr-1.5" aria-hidden />
                清空标记
              </Button>
              {hasStoredIpa ? (
                <>
                  <span className="hidden text-xs text-muted-foreground sm:inline" aria-hidden>
                    音标
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8"
                    disabled={!ipaGlobalVisible}
                    title="隐藏所有词的音标栏"
                    onClick={hideAllIpa}
                  >
                    全部隐藏
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8"
                    disabled={ipaGlobalVisible}
                    title="显示所有已录入音标，并清除逐词隐藏"
                    onClick={showAllIpa}
                  >
                    全部显示
                  </Button>
                </>
              ) : null}
              {!extensionCollapsed ? (
                <>
                  <span className="hidden text-xs text-muted-foreground sm:inline" aria-hidden>
                    宽度
                  </span>
                  {(['8-2', '7-3', '6-4'] as const satisfies readonly TryExtensionSplitId[]).map(
                    (id) => (
                      <Button
                        key={id}
                        type="button"
                        variant={extensionSplit === id ? 'primary' : 'outline'}
                        size="sm"
                        className="h-8 min-w-0 px-2 sm:px-3"
                        title={TRY_EXTENSION_SPLIT_LABEL[id]}
                        onClick={() => setExtensionSplit(id)}
                      >
                        <span className="hidden sm:inline">{TRY_EXTENSION_SPLIT_LABEL[id]}</span>
                        <span className="sm:hidden">
                          {id === '8-2' ? '窄' : id === '7-3' ? '7:3' : '宽'}
                        </span>
                      </Button>
                    ),
                  )}
                </>
              ) : null}
            </div>
          </div>
          <div
            className={cn(
              'grid grid-cols-1 items-start gap-4',
              extensionCollapsed
                ? 'lg:grid-cols-1'
                : TRY_EXTENSION_SPLIT_GRID_CLASS[extensionSplit],
            )}
          >
            {manualMarkMode ? (
              <TranscriptArea
                mode="edit"
                containerRef={transcriptRef}
                words={taskData.transcriptWords}
                marks={marks}
                markedIndices={markedWordIndices}
                wordPhonetics={wordPhonetics}
                ipaGlobalVisible={ipaGlobalVisible}
                ipaHiddenByWord={ipaHiddenByWord}
                onMarkContextMenu={marks.length > 0 ? openMarkContextMenu : undefined}
                onMarkPrimaryClick={marks.length > 0 ? toggleMarkExtensionPanelForMark : undefined}
                dragPreview={manualDragPreview}
                pendingRange={pendingManualRange}
                onWordMouseDown={handleTranscriptWordMouseDown}
                onContainerMouseDown={handleTranscriptContainerMouseDown}
                onUnmarkedWordContextMenu={openUnmarkedWordMenu}
                onPendingRangeContextMenu={handlePendingRangeContextMenu}
                onContainerContextMenu={handleTranscriptContainerContextMenu}
              />
            ) : (
              <TranscriptArea
                mode="view"
                containerRef={transcriptRef}
                words={taskData.transcriptWords}
                marks={marks}
                markedIndices={markedWordIndices}
                wordPhonetics={wordPhonetics}
                ipaGlobalVisible={ipaGlobalVisible}
                ipaHiddenByWord={ipaHiddenByWord}
                onMarkContextMenu={marks.length > 0 ? openMarkContextMenu : undefined}
                onMarkPrimaryClick={marks.length > 0 ? toggleMarkExtensionPanelForMark : undefined}
              />
            )}
            {!extensionCollapsed &&
            transcriptWordsForMarks &&
            transcriptWordsForMarks.length > 0 ? (
              <div className="min-w-0">
                <MarkExtensionPanel
                  marks={marks}
                  words={transcriptWordsForMarks}
                  taskId={taskId}
                  focusMarkId={extensionFocusMarkId}
                  annotationFocusMarkId={annotationFocusMarkId}
                  onAnnotationFocusHandled={handleAnnotationFocusHandled}
                  extensionHidden={extensionHiddenByMark}
                  onBeginAnnotation={(_, markId) => openMarkAnnotationTemplate(markId)}
                  onUpdateMarkAnnotation={(_, markId, text) => updateMarkAnnotation(markId, text)}
                  onSetMarkMediaExamples={(_, markId, examples) =>
                    setMarkMediaExamples(markId, examples)
                  }
                  uploadMarkMedia={uploadMarkMediaForTask}
                  onRemoveMark={(_, markId) => removeMark(markId)}
                />
              </div>
            ) : null}
          </div>
          {extensionCollapsed && transcriptWordsForMarks && transcriptWordsForMarks.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              拓展区已收起；需要查看右侧标记拓展卡片时请点击「展开拓展区」。转写中已标记处仍可左键切换或右键打开菜单。
            </p>
          ) : null}
        </div>
      ) : taskData?.transcript ? (
        <div className="rounded-md bg-muted p-3 text-sm leading-relaxed whitespace-pre-wrap break-words">
          {taskData.transcript}
        </div>
      ) : null}
      {transcriptWordsForMarks && transcriptWordsForMarks.length > 0 ? (
        <>
          <MarkContextMenu
            menu={markContextMenu}
            words={transcriptWordsForMarks}
            marks={marks}
            onClose={closeMarkMenu}
            onScrollToMarkInExtension={(markId) => {
              setExtensionHiddenByMark((prev) => ({ ...prev, [markId]: false }))
              setExtensionFocusMarkId(null)
              setAnnotationFocusMarkId(null)
              window.setTimeout(() => setExtensionFocusMarkId(markId), 0)
            }}
            onFocusMarkAnnotation={(markId) => {
              openMarkAnnotationTemplate(markId)
              setExtensionHiddenByMark((prev) => ({ ...prev, [markId]: false }))
              setExtensionFocusMarkId(null)
              setAnnotationFocusMarkId(null)
              window.setTimeout(() => {
                setExtensionFocusMarkId(markId)
                setAnnotationFocusMarkId(markId)
              }, 0)
            }}
            onRemoveMark={removeMark}
            ipaGlobalVisible={ipaGlobalVisible}
            wordPhonetics={wordPhonetics}
            ipaHiddenByWord={ipaHiddenByWord}
            onToggleIpaHiddenForWord={toggleIpaHiddenForWord}
          />
          <UnmarkedWordContextMenu
            menu={unmarkedWordMenu}
            onClose={closeUnmarkedWordMenu}
            onMarkWord={markSingleWordFromMenu}
            onMarkSelection={markSelectionFromMenu}
            onEditPhonetic={openPhoneticEdit}
            onCancelSelection={() => {
              cancelUnmarkedSelection()
              closeUnmarkedWordMenu()
            }}
            ipaGlobalVisible={ipaGlobalVisible}
            wordPhonetics={wordPhonetics}
            ipaHiddenByWord={ipaHiddenByWord}
            onToggleIpaHiddenForWord={toggleIpaHiddenForWord}
          />
        </>
      ) : null}
      {transcriptWordsForMarks && transcriptWordsForMarks.length > 0 && phoneticEditRange ? (
        phoneticEditRange.lo === phoneticEditRange.hi ? (
          <PhoneticEditorDialog
            open
            title={transcriptWordsForMarks[phoneticEditRange.lo]?.word?.trim() || undefined}
            initialValue={wordPhonetics[phoneticEditRange.lo] ?? ''}
            onClose={() => setPhoneticEditRange(null)}
            onConfirm={(trimmed) => {
              const lo = phoneticEditRange.lo
              setPhoneticEditRange(null)
              const w = transcriptWordsForMarks
              const r = addOrUpdatePhoneticsMark(w, [lo], { [lo]: trimmed })
              if (r === 'overlap') {
                toast.error('与已有标记在词上重叠')
                return
              }
              if (trimmed) toast.success('音标已录入')
              else toast('已清除该词音标')
            }}
          />
        ) : (
          <PhoneticMultiEditorDialog
            open={phoneticMultiIndices.length > 0}
            indices={phoneticMultiIndices}
            words={transcriptWordsForMarks}
            initialByIndex={phoneticMultiInitialByIndex}
            onClose={() => setPhoneticEditRange(null)}
            onConfirm={(ipaByIndex) => {
              const w = transcriptWordsForMarks
              const idxs = phoneticMultiIndices
              setPhoneticEditRange(null)
              const r = addOrUpdatePhoneticsMark(w, idxs, ipaByIndex)
              if (r === 'overlap') {
                toast.error('与已有标记在词上重叠')
                return
              }
              const any = Object.values(ipaByIndex).some((t) => t.trim())
              if (any) toast.success('音标已更新')
              else toast('已按词清除音标')
            }}
          />
        )
      ) : null}
      {confirmKind ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) setConfirmKind(null)
          }}
          title={confirmKind === 'retranscribe' ? '重新识别' : '清空标记'}
          description={
            confirmKind === 'retranscribe' ? (
              <p>
                将清除当前识别结果及已保存的标记、转写修订与音标，并重新排队识别。此操作不可撤销，是否继续？
              </p>
            ) : (
              <p>
                确定清空本任务的全部标记？访客草稿会立即写入会话；已登录用户需再点「保存」才会同步到服务器。
              </p>
            )
          }
          confirmLabel={confirmKind === 'retranscribe' ? '继续重新识别' : '清空'}
          cancelLabel="取消"
          confirmVariant="destructive"
          confirmPending={
            confirmKind === 'retranscribe' &&
            (retranscribeGuest.isPending || retranscribeOwned.isPending)
          }
          onConfirm={() => {
            if (confirmKind === 'retranscribe') executeRetranscribe()
            else executeClearAllMarks()
          }}
        />
      ) : null}
      {taskData?.score && (
        <div className="mt-4 grid grid-cols-3 text-center">
          <ScoreBox label="准确度" value={taskData.score.accuracy} />
          <ScoreBox label="流利度" value={taskData.score.fluency} />
          <ScoreBox label="发音" value={taskData.score.pronunciation} />
        </div>
      )}
      {taskData?.errorMessage && (
        <p className="mt-3 text-sm text-destructive">{taskData.errorMessage}</p>
      )}
      {taskData?.status === 'succeeded' &&
      transcriptWordsForMarks &&
      transcriptWordsForMarks.length > 0 ? (
        <GuestSavePanel
          disabled={saveButtonsDisabled}
          isLoggedIn={isLoggedIn}
          authReturnPath={sessionScope === 'transcribe' ? ROUTES.transcribe : ROUTES.try}
          panelVariant={taskBinding === 'owned' ? 'owned-account' : 'guest-trial'}
          onSaveAll={runGuestSaveAll}
          onSaveMarks={runGuestSaveMarks}
          onSaveTranscript={runGuestSaveTranscript}
          onSavePhonetics={runGuestSavePhonetics}
        />
      ) : null}
    </div>
  )
}
