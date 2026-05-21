'use client'

import {
  type TranscriptMark,
  type TranscriptMarkMediaExample,
  type TranscriptSegment,
  type TranscriptWord,
  findWordIndicesIntersectingSegmentTimeRange,
  hydrateTranscriptMarksArray,
  newMarkOverlapsExisting,
  normalizeTranscriptMarkAnnotationJson,
  normalizeTranscriptMarkWordIndices,
  transcriptMarkTimeRangeFromWordIndices,
  wordIndexSetsEqual,
} from '@repo/shared'
import { useCallback, useMemo, useState } from 'react'
import { AUDIO_AUTO_MARK_HALF_WINDOW_SEC, AUDIO_LOOKBACK_MARK_SEC } from '../constants'
import {
  findAnchorWordIndexForTime,
  findWordIndicesForSentenceContainingIndex,
  findWordIndicesInLookbackBeforeEnd,
  findWordIndicesInTimeWindow,
} from '../lib/helpers'

export type AddMarkAtTimeResult = 'added' | 'no_words' | 'no_match' | 'overlap'

/** 草稿/本地持久化可能仍是旧 shape，按共享规则归一化 annotation */
function withAnnotationDefault(m: TranscriptMark): TranscriptMark {
  const raw = m as TranscriptMark & { annotation?: unknown }
  return {
    ...m,
    annotation: normalizeTranscriptMarkAnnotationJson(raw.annotation),
  }
}

function buildMark(
  wordIndices: number[],
  words: TranscriptWord[],
  source: TranscriptMark['source'],
  extra?: Pick<TranscriptMark, 'timeWindow' | 'phonetics' | 'metadata'>,
): TranscriptMark | null {
  const norm = normalizeTranscriptMarkWordIndices(wordIndices)
  if (norm.length === 0) return null
  const tr = transcriptMarkTimeRangeFromWordIndices(words, norm)
  if (!tr) return null
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    wordIndices: norm,
    source,
    startSec: tr.startSec,
    endSec: tr.endSec,
    annotation: null,
    createdAt: now,
    updatedAt: now,
    ...extra,
  }
}

/**
 * 维护单个任务的标记状态：
 * - 播放器「整句标记」（auto_sentence）
 * - 播放器「范围标记」以音频时间轴秒 anchorSec 为中心 ± 半窗（time_window）
 * - 播放器「向前标记」
 * - 语块模式：语块标记 / 上一语块标记（auto_segment）
 * - 手动框选标记（manual_range）
 * - 删除标记
 *
 * `words` 在任务词轴加载后传入，用于为缺省时间的旧数据补全 startSec/endSec。
 */
export function useMarkState(
  initialMarks?: TranscriptMark[],
  wordsForHydration?: TranscriptWord[] | null,
) {
  const [marks, setMarks] = useState<TranscriptMark[]>(() =>
    hydrateTranscriptMarksArray(
      wordsForHydration ?? [],
      (initialMarks ?? []).map((m) => withAnnotationDefault(m as TranscriptMark)),
    ),
  )

  const markedWordIndices = useMemo(() => {
    const set = new Set<number>()
    for (const mark of marks) {
      for (const idx of mark.wordIndices) set.add(idx)
    }
    return [...set].sort((a, b) => a - b)
  }, [marks])

  const addManualMarkRange = useCallback(
    (fromIdx: number, toIdx: number, words: TranscriptWord[] | null | undefined) => {
      if (!words?.length) return 'no_words' as const
      const lo = Math.min(fromIdx, toIdx)
      const hi = Math.max(fromIdx, toIdx)
      const wordIndices: number[] = []
      for (let k = lo; k <= hi; k++) wordIndices.push(k)
      if (newMarkOverlapsExisting(marks, wordIndices)) return 'overlap' as const
      const mark = buildMark(wordIndices, words, 'manual_range')
      if (!mark) return 'no_match' as const
      setMarks((prev) => [...prev, mark])
      return 'added' as const
    },
    [marks],
  )

  const addMarkForSentenceAtTime = useCallback(
    (words: TranscriptWord[] | null | undefined, timeSec: number): AddMarkAtTimeResult => {
      if (!words?.length) return 'no_words'
      const anchor = findAnchorWordIndexForTime(words, timeSec)
      if (anchor === null) return 'no_match'
      const raw = findWordIndicesForSentenceContainingIndex(words, anchor)
      const wordIndices = normalizeTranscriptMarkWordIndices(raw)
      if (wordIndices.length === 0) return 'no_match'
      if (newMarkOverlapsExisting(marks, wordIndices)) return 'overlap'
      const mark = buildMark(wordIndices, words, 'auto_sentence')
      if (!mark) return 'no_match'
      setMarks((prev) => [...prev, mark])
      return 'added'
    },
    [marks],
  )

  const addMarkForHalfWindowAtTime = useCallback(
    (words: TranscriptWord[] | null | undefined, timeSec: number): AddMarkAtTimeResult => {
      if (!words?.length) return 'no_words'
      const half = AUDIO_AUTO_MARK_HALF_WINDOW_SEC
      const raw = findWordIndicesInTimeWindow(words, timeSec, half)
      const wordIndices = normalizeTranscriptMarkWordIndices(raw)
      if (wordIndices.length === 0) return 'no_match'
      if (newMarkOverlapsExisting(marks, wordIndices)) return 'overlap'
      const mark = buildMark(wordIndices, words, 'time_window', {
        timeWindow: { centerSec: timeSec, halfWindowSec: half },
      })
      if (!mark) return 'no_match'
      setMarks((prev) => [...prev, mark])
      return 'added'
    },
    [marks],
  )

  const addMarkLookbackBeforeClickTime = useCallback(
    (words: TranscriptWord[] | null | undefined, timeSec: number): AddMarkAtTimeResult => {
      if (!words?.length) return 'no_words'
      if (!Number.isFinite(timeSec)) return 'no_words'
      const look = AUDIO_LOOKBACK_MARK_SEC
      const raw = findWordIndicesInLookbackBeforeEnd(words, timeSec, look)
      const wordIndices = normalizeTranscriptMarkWordIndices(raw)
      if (wordIndices.length === 0) return 'no_match'
      if (newMarkOverlapsExisting(marks, wordIndices)) return 'overlap'
      const mark = buildMark(wordIndices, words, 'time_window', {
        timeWindow: {
          centerSec: timeSec,
          halfWindowSec: look,
          backwardOnly: true,
        },
      })
      if (!mark) return 'no_match'
      setMarks((prev) => [...prev, mark])
      return 'added'
    },
    [marks],
  )

  const addMarkForCurrentSegmentAtTime = useCallback(
    (
      words: TranscriptWord[] | null | undefined,
      segments: TranscriptSegment[] | null | undefined,
      timeSec: number,
    ): AddMarkAtTimeResult => {
      if (!words?.length || !segments?.length) return 'no_words'
      if (!Number.isFinite(timeSec)) return 'no_words'
      const t = Math.max(0, timeSec)
      let seg: TranscriptSegment | null = null
      for (const s of segments) {
        if (!s) continue
        if (t >= s.start && t < s.end) {
          seg = s
          break
        }
      }
      if (!seg) {
        let best: TranscriptSegment | null = null
        for (const s of segments) {
          if (!s) continue
          if (s.start <= t && (!best || s.start > best.start)) best = s
        }
        seg = best
      }
      if (!seg) return 'no_match'
      const raw = findWordIndicesIntersectingSegmentTimeRange(words, seg.start, seg.end)
      const wordIndices = normalizeTranscriptMarkWordIndices(raw)
      if (wordIndices.length === 0) return 'no_match'
      if (newMarkOverlapsExisting(marks, wordIndices)) return 'overlap'
      const mark = buildMark(wordIndices, words, 'auto_segment')
      if (!mark) return 'no_match'
      setMarks((prev) => [...prev, mark])
      return 'added'
    },
    [marks],
  )

  const addMarkForPreviousSegmentAtTime = useCallback(
    (
      words: TranscriptWord[] | null | undefined,
      segments: TranscriptSegment[] | null | undefined,
      timeSec: number,
    ): AddMarkAtTimeResult => {
      if (!words?.length || !segments?.length) return 'no_words'
      if (!Number.isFinite(timeSec)) return 'no_words'
      const t = Math.max(0, timeSec)
      let cur = -1
      for (let i = 0; i < segments.length; i++) {
        const s = segments[i]
        if (!s) continue
        if (t >= s.start && t < s.end) {
          cur = i
          break
        }
      }
      if (cur < 0) {
        let best = -1
        for (let i = 0; i < segments.length; i++) {
          const seg = segments[i]
          if (!seg) continue
          if (seg.end <= t) best = i
        }
        cur = best >= 0 ? best : 0
      }
      if (cur <= 0) return 'no_match'
      const prevIdx = cur - 1
      const seg = segments[prevIdx]
      if (!seg) return 'no_match'
      const raw = findWordIndicesIntersectingSegmentTimeRange(words, seg.start, seg.end)
      const wordIndices = normalizeTranscriptMarkWordIndices(raw)
      if (wordIndices.length === 0) return 'no_match'
      if (newMarkOverlapsExisting(marks, wordIndices)) return 'overlap'
      const mark = buildMark(wordIndices, words, 'auto_segment')
      if (!mark) return 'no_match'
      setMarks((prev) => [...prev, mark])
      return 'added'
    },
    [marks],
  )

  /**
   * 为连续词范围录入/更新音标：写入同一条标记的 `phonetics`（键为词下标字符串）。
   * 与已有标记词范围完全一致时合并更新；否则新建 `manual_range` + `metadata.phoneticBundle`。
   * 空串表示移除该词 IPA；若音标清空且为仅音标包标记则删除整条标记。
   */
  const addOrUpdatePhoneticsMark = useCallback(
    (
      words: TranscriptWord[] | null | undefined,
      indices: number[],
      ipaByIndex: Record<number, string>,
    ): AddMarkAtTimeResult => {
      if (!words?.length) return 'no_words'
      const normIdx = normalizeTranscriptMarkWordIndices(indices)
      if (normIdx.length === 0) return 'no_match'

      const exact = marks.find((m) => wordIndexSetsEqual(m.wordIndices, normIdx))

      const mergeIntoPhonetics = (base: Record<string, string>) => {
        const phonetics = { ...base }
        for (const i of normIdx) {
          const t = (ipaByIndex[i] ?? '').trim()
          if (t) phonetics[String(i)] = t
          else delete phonetics[String(i)]
        }
        return phonetics
      }

      if (exact) {
        setMarks((prev) =>
          prev
            .map((m) => {
              if (m.id !== exact.id) return m
              const phonetics = mergeIntoPhonetics(m.phonetics ?? {})
              const hasPh = Object.keys(phonetics).length > 0
              const bundle =
                Boolean((m.metadata as { phoneticBundle?: boolean } | undefined)?.phoneticBundle) ||
                Boolean(m.phonetics && Object.keys(m.phonetics).length > 0)
              const now = Date.now()
              if (!hasPh && m.annotation == null && !m.timeWindow && bundle) {
                return null
              }
              if (!hasPh) {
                const { phonetics: _p, ...rest } = m
                return { ...rest, updatedAt: now }
              }
              const nextMeta = {
                ...m.metadata,
                phoneticBundle: true as const,
              }
              return { ...m, phonetics, metadata: nextMeta, updatedAt: now }
            })
            .filter((x): x is TranscriptMark => x != null),
        )
        return 'added'
      }

      const hasAnyIpa = normIdx.some((i) => (ipaByIndex[i] ?? '').trim().length > 0)
      if (!hasAnyIpa) return 'no_match'
      if (newMarkOverlapsExisting(marks, normIdx)) return 'overlap'

      const phonetics: Record<string, string> = {}
      for (const i of normIdx) {
        const t = (ipaByIndex[i] ?? '').trim()
        if (t) phonetics[String(i)] = t
      }
      const mark = buildMark(normIdx, words, 'manual_range', {
        phonetics,
        metadata: { phoneticBundle: true },
      })
      if (!mark) return 'no_match'
      setMarks((prev) => [...prev, mark])
      return 'added'
    },
    [marks],
  )

  const openMarkAnnotationTemplate = useCallback((markId: string) => {
    const now = Date.now()
    setMarks((prev) =>
      prev.map((m) =>
        m.id === markId && m.annotation == null
          ? { ...m, annotation: { text: null }, updatedAt: now }
          : m,
      ),
    )
  }, [])

  const updateMarkAnnotation = useCallback((markId: string, text: string) => {
    const now = Date.now()
    setMarks((prev) =>
      prev.map((m) => {
        if (m.id !== markId) return m
        const nextText = text === '' ? null : text
        const prevAnn = m.annotation
        if (prevAnn == null) {
          return { ...m, annotation: { text: nextText }, updatedAt: now }
        }
        return {
          ...m,
          annotation: { ...prevAnn, text: nextText },
          updatedAt: now,
        }
      }),
    )
  }, [])

  const setMarkMediaExamples = useCallback(
    (markId: string, examples: TranscriptMarkMediaExample[]) => {
      const now = Date.now()
      setMarks((prev) =>
        prev.map((m) => {
          if (m.id !== markId) return m
          const prevAnn = m.annotation
          const base =
            prevAnn != null
              ? prevAnn
              : ({ text: null } satisfies NonNullable<TranscriptMark['annotation']>)
          const next: NonNullable<TranscriptMark['annotation']> = {
            ...base,
            examples: examples.length > 0 ? examples : undefined,
          }
          return { ...m, annotation: next, updatedAt: now }
        }),
      )
    },
    [],
  )

  const removeMark = useCallback((markId: string) => {
    setMarks((prev) => prev.filter((mark) => mark.id !== markId))
  }, [])

  const clearMarks = useCallback(() => setMarks([]), [])

  const replaceMarks = useCallback(
    (next: TranscriptMark[], words?: TranscriptWord[] | null) => {
      setMarks(
        hydrateTranscriptMarksArray(
          words ?? wordsForHydration ?? [],
          next.map((m) => withAnnotationDefault(m as TranscriptMark)),
        ),
      )
    },
    [wordsForHydration],
  )

  return {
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
    clearMarks,
    replaceMarks,
  }
}
