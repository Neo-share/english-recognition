import type { TranscriptSegment, TranscriptWord } from './schemas/speech'

/**
 * 语块时间轴上解析「当前落在哪一块」的索引（与试用页播放器 Spec 一致）。
 * - 若 t ∈ [seg.start, seg.end)，返回该块下标。
 * - 若在间隙：返回**左侧相邻**块（满足 seg.end <= t 的最后一块）。
 * - 若 t 早于第一块 start：返回 0。
 * - 若 t 晚于最后一块 end：返回最后一块下标。
 */
export function resolvedSegmentIndexAtTime(segments: TranscriptSegment[], t: number): number {
  if (segments.length === 0) return 0
  const time = Number.isFinite(t) ? Math.max(0, t) : 0
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]
    if (!s) continue
    if (time >= s.start && time < s.end) return i
  }
  let left = -1
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]
    if (!seg) continue
    if (seg.end <= time) left = i
  }
  if (left >= 0) return left
  const first = segments[0]
  if (!first) return 0
  if (time < first.start) return 0
  return segments.length - 1
}

/**
 * 拖动进度条松手后：吸附到「当前时刻」对应规则下的语块起点（Spec §3.2）。
 * - 落在某块 [start,end) 内 → 该块 start。
 * - 落在间隙 → 左侧相邻块 start。
 * - 早于首块 → segments[0].start。
 * - 晚于末块 → segments[last].start。
 */
export function snapTimeToSegmentStartAfterScrub(segments: TranscriptSegment[], t: number): number {
  if (segments.length === 0) return Number.isFinite(t) ? Math.max(0, t) : 0
  const time = Number.isFinite(t) ? Math.max(0, t) : 0
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]
    if (!s) continue
    if (time >= s.start && time < s.end) return s.start
  }
  let left = -1
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]
    if (!seg) continue
    if (seg.end <= time) left = i
  }
  if (left >= 0) {
    const hit = segments[left]
    return hit ? hit.start : time
  }
  const first = segments[0]
  const last = segments[segments.length - 1]
  if (!first || !last) return time
  if (time < first.start) return first.start
  return last.start
}

/** 上一块：跳到索引 i-1 的 start；已在首块则停在首块 start */
export function seekTimeForPrevSegment(
  segments: TranscriptSegment[],
  currentTimeSec: number,
): number {
  if (segments.length === 0) return Math.max(0, currentTimeSec)
  const i = resolvedSegmentIndexAtTime(segments, currentTimeSec)
  const first = segments[0]
  if (!first) return Math.max(0, currentTimeSec)
  if (i <= 0) return first.start
  const prev = segments[i - 1]
  return prev ? prev.start : first.start
}

/** 下一块：跳到 i+1 的 start；已在末块则停在末块 start */
export function seekTimeForNextSegment(
  segments: TranscriptSegment[],
  currentTimeSec: number,
  _audioDurationSec: number,
): number {
  if (segments.length === 0) return Math.max(0, currentTimeSec)
  const i = resolvedSegmentIndexAtTime(segments, currentTimeSec)
  const last = segments[segments.length - 1]
  if (!last) return Math.max(0, currentTimeSec)
  if (i >= segments.length - 1) return last.start
  const next = segments[i + 1]
  return next ? next.start : last.start
}

/** 当前语块代表时刻（整句标记锚点，语块模式）：取块中点 */
export function segmentRepresentativeTimeSec(seg: TranscriptSegment): number {
  const lo = Math.min(seg.start, seg.end)
  const hi = Math.max(seg.start, seg.end)
  return (lo + hi) / 2
}

/**
 * 全局词轴与语块时间区间求交（Spec §2），返回升序词下标。
 * 相交条件：词区间 [w.start, w.end] 与 [rangeLo, rangeHi] 有交（闭包与 findWordIndicesIntersectingTimeRange 一致）。
 */
export function findWordIndicesIntersectingSegmentTimeRange(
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
    if (w.end >= rangeLo && w.start <= rangeHi) out.push(i)
  }
  return out
}
