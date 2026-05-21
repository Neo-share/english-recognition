/** 音频控件：快退/快进步长（秒） */
export const AUDIO_SEEK_STEP_SEC = 5

/**
 * 底部播放器是否展示「向前标记 / 整句标记 / 范围标记」（控件顺序同左列）。
 * 后续可改为读取用户设置、localStorage 等；默认三项均展示。
 */
export type TryPlayerMarkActionsConfig = {
  /** 整句标记 */
  sentence: boolean
  /** 范围标记（原锚点 ± 半窗） */
  current: boolean
  /** 向前标记 */
  lookback: boolean
}

export const TRY_PLAYER_MARK_ACTIONS: TryPlayerMarkActionsConfig = {
  sentence: true,
  current: true,
  lookback: true,
}

/**
 * 音频控件「范围标记」：以当前音频时间轴秒为中心 ± 本值（秒），与词级 `start`/`end`（同一秒轴）求交；
 * 写入 `TranscriptMark.timeWindow.halfWindowSec`。
 */
export const AUDIO_AUTO_MARK_HALF_WINDOW_SEC = 1.0

/**
 * 音频控件「向前标记」：以点击瞬间在音频上的 `currentTime` 为右端点，向时间轴**过去**方向取本值（秒），
 * 即 [该时刻 − 本值, 该时刻] 与词轴求交（与转写词时间同源）。
 */
export const AUDIO_LOOKBACK_MARK_SEC = 2.0

/** guestGetTask 未完成时的轮询间隔（毫秒），与后端异步对齐 */
export const GUEST_TASK_POLL_INTERVAL_MS = 2000

/** 大屏左右分栏：左侧转写 / 右侧拓展区的 fr 比例（默认 7:3） */
export type TryExtensionSplitId = '8-2' | '7-3' | '6-4'

export const TRY_EXTENSION_SPLIT_GRID_CLASS: Record<TryExtensionSplitId, string> = {
  '8-2': 'lg:grid-cols-[8fr_2fr]',
  '7-3': 'lg:grid-cols-[7fr_3fr]',
  '6-4': 'lg:grid-cols-[6fr_4fr]',
}

export const TRY_EXTENSION_SPLIT_LABEL: Record<TryExtensionSplitId, string> = {
  '8-2': '拓展区较窄（8:2）',
  '7-3': '默认（7:3）',
  '6-4': '拓展区较宽（6:4）',
}
