import type { TranscriptSegment, TranscriptWord } from '@repo/shared'

/**
 * 上传流水线完成后写入列表。
 * - 访客试用：`guestSecret` 必填，供 `guestGetTask`。
 * - 登录转写页：省略 `guestSecret`，任务归属当前账号，走 `getTask`。
 */
export type CompletedUploadTaskRow = {
  taskId: string
  fileName: string
  guestSecret?: string
}

/** @deprecated 使用 `CompletedUploadTaskRow`；访客场景仍要求带 `guestSecret` */
export type CompletedGuestTask = CompletedUploadTaskRow & { guestSecret: string }

/** 底部播放器：音源/标题；标记类回调由 `TRY_PLAYER_MARK_ACTIONS` 控制是否传入 */
export type DockAudioState = {
  src: string
  label: string
  /** 与转写任务对齐，供语块/词级模式与降级展示 */
  transcriptSegments?: TranscriptSegment[] | null
  transcriptWords?: TranscriptWord[] | null
  transcriptPlainFallback?: string | null
  onMarkSentenceAtTime?: (timeSec: number) => void
  onMarkWindowAtTime?: (timeSec: number) => void
  /** 向前标记：点击瞬间的音频轴秒数（区间右端点，向过去取 LOOKBACK 秒） */
  onMarkLookbackAtTime?: (timeSec: number) => void
  /** 语块模式：标记当前语块（词 ∩ 语块时间） */
  onMarkCurrentSegmentAtTime?: (timeSec: number) => void
  /** 语块模式：标记上一语块 */
  onMarkPreviousSegmentAtTime?: (timeSec: number) => void
}
