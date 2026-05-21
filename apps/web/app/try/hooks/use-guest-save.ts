'use client'

import { trpc } from '@/lib/trpc/shared'
import type {
  SavedPhoneticsSnapshot,
  TranscribeTask,
  TranscriptMark,
  TranscriptWord,
} from '@repo/shared'
import { useSession } from 'next-auth/react'
import { useCallback } from 'react'
import { toast } from 'sonner'
import {
  phoneticsSnapshotFromMarksAndDisplay,
  resolveGuestTranscriptPayload,
} from '../lib/guest-save-helpers'

/**
 * 试用页云端保存：仅登录用户可写入服务端。
 * 匿名任务首次保存前会先 claimGuestTask 绑定到当前账号，再调用 saveTask*。
 * `taskBinding === 'owned'`：任务已属当前账号（登录转写页），直接 saveTask*，不写 guest 缓存。
 */
export function useGuestSave({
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
}: {
  taskBinding: 'guest' | 'owned'
  taskId: string
  guestSecret: string | undefined
  taskData: TranscribeTask | undefined | null
  transcriptWordsForMarks: TranscriptWord[] | null | undefined
  marks: TranscriptMark[]
  ipaGlobalVisible: boolean
  ipaHiddenByWord: Record<number, boolean>
  replaceMarks: (marks: TranscriptMark[], words?: TranscriptWord[] | null) => void
  hydrateFromSnapshot: (snapshot: SavedPhoneticsSnapshot) => void
}) {
  const { data: session } = useSession()
  const utils = trpc.useUtils()
  const isLoggedIn = Boolean(session?.user)
  const sessionUserId = session?.user?.id

  const syncLocalFromSavedTask = useCallback(
    (data: TranscribeTask) => {
      if (Array.isArray(data.savedMarks))
        replaceMarks(
          data.savedMarks,
          data.savedTranscriptWords ?? data.transcriptWords ?? undefined,
        )
      if (data.savedPhonetics) hydrateFromSnapshot(data.savedPhonetics)
    },
    [replaceMarks, hydrateFromSnapshot],
  )

  const patchCachesAfterWrite = useCallback(
    (data: TranscribeTask) => {
      if (taskBinding === 'owned') {
        // 与 tRPC 推断的 getTask 输出在可选字段上略有不一致
        utils.speech.getTask.setData({ id: taskId }, data as never)
      } else if (guestSecret) {
        utils.speech.guestGetTask.setData({ id: taskId, guestSecret }, data as never)
        void utils.speech.getTask.invalidate({ id: taskId })
      }
    },
    [guestSecret, taskBinding, taskId, utils.speech.guestGetTask, utils.speech.getTask],
  )

  const claimGuestTask = trpc.speech.claimGuestTask.useMutation({
    onError: (e) => toast.error(e.message),
  })

  const saveArtifacts = trpc.speech.saveTaskArtifacts.useMutation({
    onSuccess: (data) => {
      patchCachesAfterWrite(data)
      syncLocalFromSavedTask(data)
      toast.success('已保存标记、注释、转写与音标')
    },
    onError: (e) => toast.error(e.message),
  })

  const saveMarks = trpc.speech.saveTaskMarks.useMutation({
    onSuccess: (data) => {
      patchCachesAfterWrite(data)
      syncLocalFromSavedTask(data)
      toast.success('已保存标记与注释')
    },
    onError: (e) => toast.error(e.message),
  })

  const saveTranscript = trpc.speech.saveTaskTranscript.useMutation({
    onSuccess: (data) => {
      patchCachesAfterWrite(data)
      syncLocalFromSavedTask(data)
      toast.success('已保存转写')
    },
    onError: (e) => toast.error(e.message),
  })

  const savePhonetics = trpc.speech.saveTaskPhonetics.useMutation({
    onSuccess: (data) => {
      patchCachesAfterWrite(data)
      syncLocalFromSavedTask(data)
      toast.success('已保存音标')
    },
    onError: (e) => toast.error(e.message),
  })

  const persistPending =
    claimGuestTask.isPending ||
    saveArtifacts.isPending ||
    saveMarks.isPending ||
    saveTranscript.isPending ||
    savePhonetics.isPending

  /** 任务已成功且有词轴：保存按钮可点击（未登录时点击由面板弹出登录提示） */
  const taskReadyForSave =
    taskData?.status === 'succeeded' && (transcriptWordsForMarks?.length ?? 0) > 0

  const saveButtonsDisabled = !taskReadyForSave || persistPending

  const ensureClaimed = useCallback(async (): Promise<boolean> => {
    if (!sessionUserId) {
      toast.error('请先登录后再保存')
      return false
    }
    if (taskBinding === 'owned') {
      return true
    }
    if (taskData?.userId === sessionUserId) return true
    if (taskData?.userId != null && taskData.userId !== sessionUserId) {
      toast.error('该任务已绑定其他账号')
      return false
    }
    if (!guestSecret) {
      toast.error('缺少访客密钥，无法认领任务')
      return false
    }
    try {
      const data = await claimGuestTask.mutateAsync({ id: taskId, guestSecret })
      utils.speech.guestGetTask.setData({ id: taskId, guestSecret }, data)
      return true
    } catch {
      return false
    }
  }, [
    guestSecret,
    sessionUserId,
    taskData?.userId,
    taskId,
    claimGuestTask,
    taskBinding,
    utils.speech.guestGetTask,
  ])

  const runGuestSaveAll = useCallback(async () => {
    if (!taskReadyForSave || !transcriptWordsForMarks?.length) return
    if (!(await ensureClaimed())) return
    const { transcriptText, transcriptWords } = resolveGuestTranscriptPayload(
      taskData ?? undefined,
      transcriptWordsForMarks,
    )
    saveArtifacts.mutate({
      id: taskId,
      marks,
      transcriptText,
      transcriptWords,
      phonetics: phoneticsSnapshotFromMarksAndDisplay(marks, ipaGlobalVisible, ipaHiddenByWord),
    })
  }, [
    taskReadyForSave,
    ensureClaimed,
    marks,
    ipaGlobalVisible,
    ipaHiddenByWord,
    saveArtifacts,
    taskData,
    taskId,
    transcriptWordsForMarks,
  ])

  const runGuestSaveMarks = useCallback(async () => {
    if (!taskReadyForSave || !transcriptWordsForMarks?.length) return
    if (!(await ensureClaimed())) return
    const { transcriptText, transcriptWords } = resolveGuestTranscriptPayload(
      taskData ?? undefined,
      transcriptWordsForMarks,
    )
    saveMarks.mutate({
      id: taskId,
      marks,
      transcriptText,
      transcriptWords,
    })
  }, [taskReadyForSave, ensureClaimed, marks, saveMarks, taskData, taskId, transcriptWordsForMarks])

  const runGuestSaveTranscript = useCallback(async () => {
    if (!taskReadyForSave || !transcriptWordsForMarks?.length) return
    if (!(await ensureClaimed())) return
    const { transcriptText, transcriptWords } = resolveGuestTranscriptPayload(
      taskData ?? undefined,
      transcriptWordsForMarks,
    )
    saveTranscript.mutate({ id: taskId, transcriptText, transcriptWords })
  }, [taskReadyForSave, ensureClaimed, saveTranscript, taskData, taskId, transcriptWordsForMarks])

  const runGuestSavePhonetics = useCallback(async () => {
    if (!taskReadyForSave || !transcriptWordsForMarks?.length) return
    if (!(await ensureClaimed())) return
    const { transcriptText, transcriptWords } = resolveGuestTranscriptPayload(
      taskData ?? undefined,
      transcriptWordsForMarks,
    )
    savePhonetics.mutate({
      id: taskId,
      phonetics: phoneticsSnapshotFromMarksAndDisplay(marks, ipaGlobalVisible, ipaHiddenByWord),
      transcriptText,
      transcriptWords,
    })
  }, [
    taskReadyForSave,
    ensureClaimed,
    marks,
    ipaGlobalVisible,
    ipaHiddenByWord,
    savePhonetics,
    taskData,
    taskId,
    transcriptWordsForMarks,
  ])

  return {
    isLoggedIn,
    saveButtonsDisabled,
    runGuestSaveAll,
    runGuestSaveMarks,
    runGuestSaveTranscript,
    runGuestSavePhonetics,
  }
}
