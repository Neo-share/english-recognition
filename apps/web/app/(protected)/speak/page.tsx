'use client'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useAudioRecorder } from '@/hooks/useAudioRecorder'
import { cn } from '@/lib/cn'
import { trpc } from '@/lib/trpc/shared'
import {
  type AudioMimeType,
  type SavedPhoneticsSnapshot,
  type TranscribeTask,
  type TranscriptMark,
  type TranscriptWord,
  hydrateTranscriptMarksArray,
} from '@repo/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

const formatDuration = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const emptyPhonetics = (): SavedPhoneticsSnapshot => ({
  wordPhonetics: {},
  ipaGlobalVisible: true,
  ipaHiddenByWord: {},
})

export default function SpeakPage() {
  const { status, error, result, elapsedMs, start, stop, reset } = useAudioRecorder()
  const [useWhisperWordTimestamps, setUseWhisperWordTimestamps] = useState(false)
  const [taskId, setTaskId] = useState<string | null>(null)
  const [uploadState, setUploadState] = useState<'idle' | 'uploading' | 'done' | 'error'>('idle')
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [retranscribeConfirmOpen, setRetranscribeConfirmOpen] = useState(false)

  const [draftText, setDraftText] = useState('')
  const [draftMarks, setDraftMarks] = useState<TranscriptMark[]>([])
  const [draftWords, setDraftWords] = useState<TranscriptWord[] | null>(null)
  const [draftPhonetics, setDraftPhonetics] = useState<SavedPhoneticsSnapshot>(emptyPhonetics)
  const didInitDraft = useRef<string | null>(null)

  const utils = trpc.useUtils()
  const createUploadUrl = trpc.speech.createUploadUrl.useMutation()
  const createTask = trpc.speech.createTask.useMutation()
  const taskQuery = trpc.speech.getTask.useQuery(
    { id: taskId ?? '' },
    {
      enabled: !!taskId,
      refetchInterval: (q) => {
        const s = q.state.data?.status
        return s === 'succeeded' || s === 'failed' ? false : 2000
      },
    },
  )

  const syncDraftFromTask = useCallback((t: TranscribeTask) => {
    setDraftText(t.savedTranscriptText ?? t.transcript ?? '')
    setDraftMarks(
      hydrateTranscriptMarksArray(
        t.savedTranscriptWords ?? t.transcriptWords ?? [],
        t.savedMarks ?? [],
      ),
    )
    setDraftWords(t.savedTranscriptWords ?? t.transcriptWords ?? null)
    setDraftPhonetics(
      t.savedPhonetics
        ? {
            wordPhonetics: { ...t.savedPhonetics.wordPhonetics },
            ipaGlobalVisible: t.savedPhonetics.ipaGlobalVisible,
            ipaHiddenByWord: { ...t.savedPhonetics.ipaHiddenByWord },
          }
        : emptyPhonetics(),
    )
  }, [])

  useEffect(() => {
    if (!taskId) didInitDraft.current = null
  }, [taskId])

  useEffect(() => {
    if (!taskQuery.data || taskQuery.data.status !== 'succeeded') return
    if (didInitDraft.current === taskQuery.data.id) return
    didInitDraft.current = taskQuery.data.id
    syncDraftFromTask(taskQuery.data)
  }, [taskQuery.data, syncDraftFromTask])

  const saveArtifacts = trpc.speech.saveTaskArtifacts.useMutation({
    onSuccess: (data) => {
      syncDraftFromTask(data)
      void utils.speech.getTask.invalidate({ id: data.id })
      toast.success('已保存标记、注释、转写与音标')
    },
    onError: (e) => toast.error(e.message),
  })

  const saveMarksOnly = trpc.speech.saveTaskMarks.useMutation({
    onSuccess: (data) => {
      syncDraftFromTask(data)
      void utils.speech.getTask.invalidate({ id: data.id })
      toast.success('已保存标记与注释')
    },
    onError: (e) => toast.error(e.message),
  })

  const saveTranscriptOnly = trpc.speech.saveTaskTranscript.useMutation({
    onSuccess: (data) => {
      syncDraftFromTask(data)
      void utils.speech.getTask.invalidate({ id: data.id })
      toast.success('已保存转写')
    },
    onError: (e) => toast.error(e.message),
  })

  const savePhoneticsOnly = trpc.speech.saveTaskPhonetics.useMutation({
    onSuccess: (data) => {
      syncDraftFromTask(data)
      void utils.speech.getTask.invalidate({ id: data.id })
      toast.success('已保存音标')
    },
    onError: (e) => toast.error(e.message),
  })

  const retranscribeTask = trpc.speech.retranscribeTask.useMutation({
    onSuccess: (data) => {
      didInitDraft.current = null
      setDraftText('')
      setDraftMarks([])
      setDraftWords(null)
      setDraftPhonetics(emptyPhonetics())
      void utils.speech.getTask.invalidate({ id: data.id })
      toast.success('已重新排队识别，正在刷新…')
    },
    onError: (e) => toast.error(e.message),
  })

  const handleSubmit = async () => {
    if (!result) return
    setUploadError(null)
    setUploadState('uploading')
    try {
      const ticket = await createUploadUrl.mutateAsync({
        mimeType: result.mimeType as AudioMimeType,
        sizeBytes: result.sizeBytes,
      })

      const form = new FormData()
      form.append('file', result.blob, 'speech.webm')
      const res = await fetch(ticket.uploadUrl, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'x-object-key': ticket.objectKey,
          'x-content-type': result.mimeType,
        },
        body: form,
      })
      if (!res.ok) throw new Error(`Upload failed: ${res.status}`)

      const task = await createTask.mutateAsync({
        audioObjectKey: ticket.objectKey,
        language: 'en-US',
        mimeType: result.mimeType as AudioMimeType,
        sizeBytes: result.sizeBytes,
        useWhisperWordTimestamps,
      })
      setTaskId(task.taskId)
      setUploadState('done')
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed')
      setUploadState('error')
    }
  }

  const startNew = () => {
    reset()
    setTaskId(null)
    setUploadState('idle')
    setUploadError(null)
    setUseWhisperWordTimestamps(true)
    setDraftText('')
    setDraftMarks([])
    setDraftWords(null)
    setDraftPhonetics(emptyPhonetics())
    didInitDraft.current = null
  }

  const taskData = taskQuery.data

  const canPersist =
    !!taskId &&
    taskData?.status === 'succeeded' &&
    !saveArtifacts.isPending &&
    !saveMarksOnly.isPending &&
    !saveTranscriptOnly.isPending &&
    !savePhoneticsOnly.isPending

  const wordsForSave =
    draftWords ?? taskData?.savedTranscriptWords ?? taskData?.transcriptWords ?? []

  const runSaveAll = () => {
    if (!taskId || !canPersist) return
    saveArtifacts.mutate({
      id: taskId,
      marks: draftMarks,
      transcriptText: draftText,
      transcriptWords: Array.isArray(wordsForSave) ? wordsForSave : [],
      phonetics: draftPhonetics,
    })
  }

  const runSaveMarks = () => {
    if (!taskId || !canPersist) return
    saveMarksOnly.mutate({
      id: taskId,
      marks: draftMarks,
      transcriptText: draftText,
      transcriptWords: Array.isArray(wordsForSave) ? wordsForSave : [],
    })
  }

  const runSaveTranscript = () => {
    if (!taskId || !canPersist) return
    saveTranscriptOnly.mutate({
      id: taskId,
      transcriptText: draftText,
      transcriptWords: Array.isArray(wordsForSave) ? wordsForSave : [],
    })
  }

  const runSavePhonetics = () => {
    if (!taskId || !canPersist) return
    savePhoneticsOnly.mutate({
      id: taskId,
      phonetics: draftPhonetics,
      transcriptText: draftText,
      transcriptWords: Array.isArray(wordsForSave) ? wordsForSave : [],
    })
  }

  const setWordIpa = (index: number, value: string) => {
    const k = String(index)
    setDraftPhonetics((p) => {
      const nextW = { ...p.wordPhonetics }
      const trimmed = value.trim()
      if (!trimmed) delete nextW[k]
      else nextW[k] = trimmed
      const nextH = { ...p.ipaHiddenByWord }
      if (!trimmed) delete nextH[k]
      return { ...p, wordPhonetics: nextW, ipaHiddenByWord: nextH }
    })
  }

  const toggleWordIpaHidden = (index: number) => {
    const k = String(index)
    setDraftPhonetics((p) => ({
      ...p,
      ipaHiddenByWord: {
        ...p.ipaHiddenByWord,
        [k]: !(p.ipaHiddenByWord[k] === true),
      },
    }))
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Practice speaking</h1>

      <Card>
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
            <span className="text-sm leading-relaxed">
              开启上游
              word_timestamps：词与音频对齐更细，整段转写有时不如关闭时完整。本页「重新识别」仍由后端固定不请求
              word_timestamps（与勾选无关）。
            </span>
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recorder</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center">
            {status === 'recording' ? (
              <Button variant="destructive" onClick={stop} className="mr-3">
                Stop
              </Button>
            ) : (
              <Button onClick={start} disabled={!!result} className="mr-3">
                {result ? 'Re-record' : 'Record'}
              </Button>
            )}
            {result && (
              <Button variant="outline" onClick={reset} className="mr-3">
                Reset
              </Button>
            )}
            <span className="font-mono text-sm text-muted-foreground">
              {formatDuration(status === 'recording' ? elapsedMs : (result?.durationMs ?? 0))}
            </span>
          </div>

          {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

          {result && (
            <div className="mt-4 space-y-2">
              {/* biome-ignore lint/a11y/useMediaCaption: 用户自录练习音频，无独立字幕轨 */}
              <audio
                controls
                src={URL.createObjectURL(result.blob)}
                className="w-full"
                aria-label="Recording playback"
              />
              <p className="text-xs text-muted-foreground">
                {(result.sizeBytes / 1024).toFixed(1)} KB · {result.mimeType}
              </p>
              <Button
                onClick={handleSubmit}
                disabled={uploadState === 'uploading' || uploadState === 'done'}
              >
                {uploadState === 'uploading'
                  ? 'Uploading…'
                  : uploadState === 'done'
                    ? 'Submitted'
                    : 'Submit for recognition'}
              </Button>
              {uploadError && <p className="text-sm text-destructive">{uploadError}</p>}
            </div>
          )}
        </CardContent>
      </Card>

      {taskId && (
        <Card>
          <CardHeader>
            <CardTitle>Recognition result</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3 text-sm text-muted-foreground">
              Status:{' '}
              <span
                className={cn(
                  'font-medium',
                  taskData?.status === 'succeeded' && 'text-emerald-600',
                  taskData?.status === 'failed' && 'text-destructive',
                )}
              >
                {taskData?.status ?? 'loading…'}
              </span>
            </p>
            {taskData?.status === 'succeeded' && (
              <div className="space-y-3">
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    转写（可编辑后保存）
                  </p>
                  <textarea
                    className="min-h-[120px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    aria-label="Transcript editor"
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  展示顺序：若已保存过转写则优先显示保存内容，否则显示 ASR
                  原文。标记与注释（若有）存于「仅保存标记」；本页标记列表可与后续带转写组件对接。
                </p>
                {Array.isArray(wordsForSave) && wordsForSave.length > 0 && (
                  <div className="rounded-md border border-input bg-muted/30 p-3">
                    <p className="mb-2 text-xs font-medium text-muted-foreground">
                      音标（可单独保存）
                    </p>
                    <label className="mb-3 flex cursor-pointer items-center text-sm">
                      <input
                        type="checkbox"
                        className="mr-2"
                        checked={draftPhonetics.ipaGlobalVisible}
                        onChange={(e) => {
                          const on = e.target.checked
                          setDraftPhonetics((p) =>
                            on
                              ? { ...p, ipaGlobalVisible: true, ipaHiddenByWord: {} }
                              : { ...p, ipaGlobalVisible: false },
                          )
                        }}
                      />
                      全局显示音标
                    </label>
                    {wordsForSave.map((w, i) => {
                      const k = String(i)
                      return (
                        <div
                          key={k}
                          className="mb-2 flex flex-wrap items-center border-b border-border/40 pb-2 last:mb-0 last:border-b-0 last:pb-0"
                        >
                          <span className="mr-3 min-w-[5rem] text-sm">{w.word}</span>
                          <Input
                            className="mr-2 max-w-[220px]"
                            placeholder="/…/"
                            value={draftPhonetics.wordPhonetics[k] ?? ''}
                            onChange={(e) => setWordIpa(i, e.target.value)}
                            aria-label={`Word ${i + 1} IPA`}
                          />
                          <label className="flex cursor-pointer items-center text-xs text-muted-foreground">
                            <input
                              type="checkbox"
                              className="mr-1"
                              checked={draftPhonetics.ipaHiddenByWord[k] === true}
                              onChange={() => toggleWordIpaHidden(i)}
                            />
                            本词隐藏
                          </label>
                        </div>
                      )
                    })}
                  </div>
                )}
                <div className="flex flex-wrap items-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mb-2 mr-2"
                    disabled={!canPersist}
                    onClick={runSaveAll}
                  >
                    保存全部
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mb-2 mr-2"
                    disabled={!canPersist}
                    onClick={runSaveMarks}
                  >
                    仅保存标记
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mb-2 mr-2"
                    disabled={!canPersist}
                    onClick={runSaveTranscript}
                  >
                    仅保存转写
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mb-2 mr-2"
                    disabled={!canPersist}
                    onClick={runSavePhonetics}
                  >
                    仅保存音标
                  </Button>
                </div>
              </div>
            )}
            {taskData?.status !== 'succeeded' && taskData?.transcript && (
              <p className="rounded-md bg-muted p-3 text-sm leading-relaxed">
                {taskData.transcript}
              </p>
            )}
            {taskData?.score && (
              <div className="mt-4 grid grid-cols-3 text-center">
                <ScoreBox label="Accuracy" value={taskData.score.accuracy} />
                <ScoreBox label="Fluency" value={taskData.score.fluency} />
                <ScoreBox label="Pronunciation" value={taskData.score.pronunciation} />
              </div>
            )}
            {taskData?.errorMessage && (
              <p className="mt-3 text-sm text-destructive">{taskData.errorMessage}</p>
            )}
            {(taskData?.status === 'succeeded' || taskData?.status === 'failed') && (
              <div className="mt-4 flex flex-wrap items-center">
                <Button
                  type="button"
                  variant="outline"
                  className="mb-2 mr-2"
                  disabled={retranscribeTask.isPending}
                  onClick={() => {
                    if (!taskId) return
                    setRetranscribeConfirmOpen(true)
                  }}
                >
                  {retranscribeTask.isPending ? '处理中…' : '重新识别'}
                </Button>
                <Button variant="outline" className="mb-2" onClick={startNew}>
                  Try another
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
      <ConfirmDialog
        open={retranscribeConfirmOpen}
        onOpenChange={setRetranscribeConfirmOpen}
        title="重新识别"
        description={
          <p>
            将清除当前识别结果及已保存的标记、转写修订与音标，并重新排队识别。此操作不可撤销，是否继续？
          </p>
        }
        confirmLabel="继续重新识别"
        cancelLabel="取消"
        confirmVariant="destructive"
        confirmPending={retranscribeTask.isPending}
        onConfirm={() => {
          if (!taskId) return
          retranscribeTask.mutate({ id: taskId })
        }}
      />
    </div>
  )
}

function ScoreBox({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="font-mono text-2xl font-semibold">{Math.round(value)}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  )
}
