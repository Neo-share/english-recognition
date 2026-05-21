import {
  type SavedPhoneticsSnapshot,
  type TranscribeTask,
  type TranscriptMark,
  type TranscriptWord,
  aggregatePhoneticsByWordIndexFromMarks,
} from '@repo/shared'

/** 试用页 Record<number,*> → 与服务端一致的字符串键快照 */
export function phoneticsStateToSnapshot(input: {
  wordPhonetics: Record<number, string>
  ipaGlobalVisible: boolean
  ipaHiddenByWord: Record<number, boolean>
}): SavedPhoneticsSnapshot {
  const wordPhonetics: Record<string, string> = {}
  for (const [k, v] of Object.entries(input.wordPhonetics)) {
    const trimmed = typeof v === 'string' ? v.trim() : ''
    if (!trimmed) continue
    wordPhonetics[String(Number(k))] = trimmed
  }
  const ipaHiddenByWord: Record<string, boolean> = {}
  for (const [k, v] of Object.entries(input.ipaHiddenByWord)) {
    if (v === true) ipaHiddenByWord[String(Number(k))] = true
  }
  return {
    wordPhonetics,
    ipaGlobalVisible: input.ipaGlobalVisible,
    ipaHiddenByWord,
  }
}

/** 保存音标快照：IPA 从 marks 聚合，显隐状态单独来自试用页 UI state */
export function phoneticsSnapshotFromMarksAndDisplay(
  marks: TranscriptMark[],
  ipaGlobalVisible: boolean,
  ipaHiddenByWord: Record<number, boolean>,
): SavedPhoneticsSnapshot {
  const wordPhonetics = aggregatePhoneticsByWordIndexFromMarks(marks)
  return phoneticsStateToSnapshot({ wordPhonetics, ipaGlobalVisible, ipaHiddenByWord })
}

/** 试用页无正文编辑器时：优先已保存正文 / ASR / 词拼接 */
export function resolveGuestTranscriptPayload(
  taskData: TranscribeTask | undefined,
  words: TranscriptWord[],
): { transcriptText: string; transcriptWords: TranscriptWord[] } {
  const transcriptWords = words
  const saved = taskData?.savedTranscriptText?.trim()
  const asr = taskData?.transcript?.trim()
  const joined = transcriptWords.map((w) => w.word).join(' ')
  const transcriptText = saved || asr || joined
  return { transcriptText, transcriptWords }
}
