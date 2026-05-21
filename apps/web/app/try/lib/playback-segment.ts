import type { TranscriptSegment } from '@repo/shared'

/**
 * 按语块时间轴取当前秒对应文案：只有当 timeSec >= end 时才显示该语块字幕。
 * @param segments - 语块数组
 * @param timeSec - 当前播放时间（秒）
 */
export function segmentTextAtTime(segments: TranscriptSegment[], timeSec: number): string | null {
  if (segments.length === 0) return null
  const t = Math.max(0, timeSec)

  let best: TranscriptSegment | null = null
  for (const seg of segments) {
    if (t >= seg.end && (!best || seg.start > best.start)) {
      best = seg
    }
  }

  const tx = best?.text.trim() ?? ''
  return tx.length ? tx : null
}
