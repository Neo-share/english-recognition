import type { TranscriptMark, TranscriptWord } from '@repo/shared'
import {
  aggregatePhoneticsByWordIndexFromMarks,
  hydrateTranscriptMarksArray,
  transcriptMarkTimeRangeFromWordIndices,
} from '@repo/shared'

function mergeOneWordIpaIntoMarks(
  marks: TranscriptMark[],
  idx: number,
  ipa: string,
  words: TranscriptWord[],
): TranscriptMark[] {
  const containing = marks.filter((m) => m.wordIndices.includes(idx))
  if (containing.length > 0) {
    const preferred =
      containing.find((m) => m.wordIndices.length === 1 && m.wordIndices[0] === idx) ??
      [...containing].sort((a, b) => b.updatedAt - a.updatedAt)[0]
    if (!preferred) return marks
    const now = Date.now()
    return marks.map((m) =>
      m.id === preferred.id
        ? {
            ...m,
            phonetics: { ...(m.phonetics ?? {}), [String(idx)]: ipa },
            updatedAt: now,
            metadata: { ...m.metadata, phoneticBundle: true as const },
          }
        : m,
    )
  }
  const tr = transcriptMarkTimeRangeFromWordIndices(words, [idx])
  if (!tr) return marks
  const now = Date.now()
  return [
    ...marks,
    {
      id: crypto.randomUUID(),
      wordIndices: [idx],
      source: 'manual_range' as const,
      startSec: tr.startSec,
      endSec: tr.endSec,
      phonetics: { [String(idx)]: ipa },
      annotation: null,
      createdAt: now,
      updatedAt: now,
      metadata: { phoneticBundle: true },
    },
  ]
}

/**
 * 将旧版 `savedPhonetics.wordPhonetics` 或 session 草稿里的 `wordPhonetics` 合并进 marks：
 * 仅当当前 marks 聚合尚无该词 IPA 时写入，避免覆盖已从 `savedMarks` JSON 恢复的音标。
 */
export function mergeLegacyWordPhoneticsMapIfMissingIntoMarks(
  marks: TranscriptMark[],
  wordMap: Record<string, string> | Record<number, string>,
  words: TranscriptWord[],
): TranscriptMark[] {
  let next = [...marks]
  let agg = aggregatePhoneticsByWordIndexFromMarks(next)
  for (const [k, raw] of Object.entries(wordMap)) {
    const idx = Number.parseInt(String(k), 10)
    if (!Number.isFinite(idx) || idx < 0 || idx >= words.length) continue
    const ipa = typeof raw === 'string' ? raw.trim() : ''
    if (!ipa) continue
    if (agg[idx]) continue
    next = mergeOneWordIpaIntoMarks(next, idx, ipa, words)
    agg = aggregatePhoneticsByWordIndexFromMarks(next)
  }
  return hydrateTranscriptMarksArray(words, next)
}
