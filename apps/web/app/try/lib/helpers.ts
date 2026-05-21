import type { TranscriptMark, TranscriptWord } from '@repo/shared'
import { TRPCClientError } from '@trpc/client'

/**
 * 一词对应一条标记：若多条标记包含同一词，取 updatedAt 最新的一条（与其他 segment 边界逻辑一致）。
 */
export function resolveMarkForWordIndex(
  marks: TranscriptMark[],
  wordIndex: number,
): TranscriptMark | null {
  let best: TranscriptMark | null = null
  for (const m of marks) {
    if (!m.wordIndices.includes(wordIndex)) continue
    if (!best || m.updatedAt > best.updatedAt) best = m
  }
  return best
}

/** tRPC / 普通 Error 统一成可读文案，便于 toast */
export function messageFromUnknown(err: unknown, fallback: string): string {
  if (err instanceof TRPCClientError) {
    return err.message || fallback
  }
  if (err instanceof Error) return err.message
  return fallback
}

/** 句末标点（含常见收尾引号前的字面量） */
const SENTENCE_END_CHARS = new Set(['.', '!', '?', '。', '！', '？'])

function stripTrailingWrappers(text: string): string {
  return text
    .trimEnd()
    .replace(/["'\")\]]+$/g, '')
    .trimEnd()
}

/** 词 token 是否像句子结尾（依赖 ASR 是否在最后一个词上带句号等） */
export function wordLooksLikeSentenceEnd(wordText: string): boolean {
  const core = stripTrailingWrappers(wordText)
  if (!core.length) return false
  const lastChar = core.at(-1)
  return lastChar !== undefined && SENTENCE_END_CHARS.has(lastChar)
}

/**
 * 用当前播放时间落到的时间轴区间定位「锚点词」；若落在间隙则取时间轴上最近的词。
 */
export function findAnchorWordIndexForTime(
  words: Pick<TranscriptWord, 'start' | 'end'>[],
  timeSec: number,
): number | null {
  if (!words.length || !Number.isFinite(timeSec)) return null
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (!w) continue
    if (timeSec >= w.start && timeSec <= w.end) return i
  }
  let best = 0
  let bestDist = Number.POSITIVE_INFINITY
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (!w) continue
    const mid = (w.start + w.end) / 2
    const d = Math.abs(timeSec - mid)
    if (d < bestDist) {
      bestDist = d
      best = i
    }
  }
  return best
}

/**
 * 自动标记：以锚点词所在句为一块（句界依据词末句末标点；全文无任何句末标点时退化为整段转写）。
 * 与「当前时间±固定秒数」时间窗无关。
 */
export function findWordIndicesForSentenceContainingIndex(
  words: TranscriptWord[],
  anchorIdx: number,
): number[] {
  const n = words.length
  if (n === 0 || anchorIdx < 0 || anchorIdx >= n) return []

  const hasAnySentenceEnd = words.some((w) => wordLooksLikeSentenceEnd(w.word))

  let lo = 0
  for (let j = anchorIdx; j > 0; j--) {
    if (hasAnySentenceEnd && wordLooksLikeSentenceEnd(words[j - 1]?.word ?? '')) {
      lo = j
      break
    }
  }

  let hi = n - 1
  if (hasAnySentenceEnd) {
    for (let k = anchorIdx; k < n; k++) {
      if (wordLooksLikeSentenceEnd(words[k]?.word ?? '')) {
        hi = k
        break
      }
    }
  }

  const out: number[] = []
  for (let i = lo; i <= hi; i++) out.push(i)
  return out
}

/**
 * 时间轴区间 [rangeLo, rangeHi]（秒）与词 [start,end] 求交，返回相交词下标（按索引升序）。
 */
export function findWordIndicesIntersectingTimeRange(
  words: Pick<TranscriptWord, 'start' | 'end'>[],
  rangeLo: number,
  rangeHi: number,
): number[] {
  if (!words.length || !Number.isFinite(rangeLo) || !Number.isFinite(rangeHi) || rangeLo > rangeHi)
    return []
  const out: number[] = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (!w) continue
    const { start, end } = w
    if (end >= rangeLo && start <= rangeHi) out.push(i)
  }
  return out
}

/**
 * 以 `centerSec` 为中心、向前后各 `halfWindowSec` 的**绝对时间轴**区间与词轴求交（秒；与 `HTMLAudioElement.currentTime` 及词 `start`/`end` 同坐标系）。
 * 播放时刻落在长静音且窗宽较小时可能无相交词。
 */
export function findWordIndicesInTimeWindow(
  words: Pick<TranscriptWord, 'start' | 'end'>[],
  centerSec: number,
  halfWindowSec: number,
): number[] {
  if (!words.length || !Number.isFinite(centerSec) || halfWindowSec <= 0) return []
  return findWordIndicesIntersectingTimeRange(
    words,
    centerSec - halfWindowSec,
    centerSec + halfWindowSec,
  )
}

/**
 * 先按时刻锚定词（静音处取最近词），再以**该词**的 [start,end] 向前后各扩半窗求交。
 * 试用页「范围标记」已改用 {@link findWordIndicesInTimeWindow} 以严格对齐音频时间轴；此函数可保留作他用。
 */
export function findWordIndicesHalfWindowAroundAnchorTime(
  words: TranscriptWord[],
  timeSec: number,
  halfWindowSec: number,
): number[] {
  if (!words.length || !Number.isFinite(timeSec) || halfWindowSec <= 0) return []
  const anchor = findAnchorWordIndexForTime(words, timeSec)
  if (anchor === null) return []
  const w = words[anchor]
  if (!w) return []
  const rangeLo = w.start - halfWindowSec
  const rangeHi = w.end + halfWindowSec
  return findWordIndicesIntersectingTimeRange(words, rangeLo, rangeHi)
}

/**
 * 「向前标记」：以点击瞬间为区间**右端点**（`endSec`），向**过去**取
 * [endSec − lookbackSec, endSec]（秒）与词轴求交。
 */
export function findWordIndicesInLookbackBeforeEnd(
  words: Pick<TranscriptWord, 'start' | 'end'>[],
  endSec: number,
  lookbackSec: number,
): number[] {
  if (!words.length || lookbackSec <= 0) return []
  const end = Number.isFinite(endSec) ? Math.max(0, endSec) : Number.NaN
  if (!Number.isFinite(end)) return []

  const rangeLo = Math.max(0, end - lookbackSec)
  let rangeHi = end
  if (rangeHi <= rangeLo) {
    rangeHi = rangeLo + 1e-4
  } else if (rangeHi - rangeLo < 1e-6) {
    rangeHi = rangeLo + 1e-4
  }

  return findWordIndicesIntersectingTimeRange(words, rangeLo, rangeHi)
}
