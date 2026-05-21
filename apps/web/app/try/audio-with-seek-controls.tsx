'use client'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { messageFromUnknown } from '@/lib/error'
import type { TranscriptSegment, TranscriptWord } from '@repo/shared'
import {
  resolvedSegmentIndexAtTime,
  seekTimeForNextSegment,
  seekTimeForPrevSegment,
  segmentRepresentativeTimeSec,
  snapTimeToSegmentStartAfterScrub,
} from '@repo/shared'
import { Bookmark, Crosshair, Pause, Play, Undo2 } from 'lucide-react'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  AUDIO_AUTO_MARK_HALF_WINDOW_SEC,
  AUDIO_LOOKBACK_MARK_SEC,
  AUDIO_SEEK_STEP_SEC,
} from './constants'
import { segmentTextAtTime } from './lib/playback-segment'

export type PlaybackLyricsMode = 'segment' | 'words'

function formatAudioTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const s = Math.floor(sec % 60)
  const m = Math.floor(sec / 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

function formatPlaybackRejectReason(err: unknown): string {
  if (err instanceof DOMException) {
    const msg = err.message?.trim()
    return msg ? `${err.name}: ${msg}` : err.name
  }
  return messageFromUnknown(err, typeof err === 'string' ? err : '未知错误')
}

function formatMediaElementError(el: HTMLAudioElement): string {
  const me = el.error
  if (!me) return 'MediaError: （无详情）'
  const codeLabel =
    me.code === MediaError.MEDIA_ERR_ABORTED
      ? 'MEDIA_ERR_ABORTED'
      : me.code === MediaError.MEDIA_ERR_NETWORK
        ? 'MEDIA_ERR_NETWORK'
        : me.code === MediaError.MEDIA_ERR_DECODE
          ? 'MEDIA_ERR_DECODE'
          : me.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
            ? 'MEDIA_ERR_SRC_NOT_SUPPORTED'
            : `code=${String(me.code)}`
  const msg = typeof me.message === 'string' ? me.message.trim() : ''
  return msg ? `${codeLabel}: ${msg}` : codeLabel
}

export function AudioWithSeekControls({
  src,
  audioClassName,
  onMarkSentenceAtTime,
  onMarkWindowAtTime,
  onMarkLookbackAtTime,
  onMarkCurrentSegmentAtTime,
  onMarkPreviousSegmentAtTime,
  playbackLyricsMode = 'words',
  onPlaybackLyricsModeChange,
  transcriptSegments,
  transcriptWords,
  transcriptPlainFallback,
}: {
  src: string
  audioClassName?: string
  onMarkSentenceAtTime?: (timeSec: number) => void
  onMarkWindowAtTime?: (timeSec: number) => void
  onMarkLookbackAtTime?: (timeSec: number) => void
  /** 语块模式：标记当前语块（词 ∩ 语块时间） */
  onMarkCurrentSegmentAtTime?: (timeSec: number) => void
  /** 语块模式：标记上一语块 */
  onMarkPreviousSegmentAtTime?: (timeSec: number) => void
  playbackLyricsMode?: PlaybackLyricsMode
  onPlaybackLyricsModeChange?: (mode: PlaybackLyricsMode) => void
  transcriptSegments?: TranscriptSegment[] | null
  transcriptWords?: TranscriptWord[] | null
  transcriptPlainFallback?: string | null
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const lastAudioErrorToastRef = useRef<{ at: number; text: string } | null>(null)
  const [playing, setPlaying] = useState(false)
  const [times, setTimes] = useState({ cur: 0, dur: 0 })

  const toastAudioFailure = useCallback((title: string, description: string) => {
    const prev = lastAudioErrorToastRef.current
    const now = Date.now()
    if (prev && prev.text === description && now - prev.at < 500) return
    lastAudioErrorToastRef.current = { at: now, text: description }
    toast.error(title, { description })
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: `src` 变化必须重绑 `<audio>` 事件；依赖数组需包含 src
  useLayoutEffect(() => {
    const el = audioRef.current
    if (!el) return
    lastAudioErrorToastRef.current = null
    setPlaying(false)
    const sync = () => {
      setTimes({
        cur: el.currentTime,
        dur: Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0,
      })
    }
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onEnded = () => {
      setPlaying(false)
      setTimes({ cur: 0, dur: Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0 })
    }
    const onAudioError = () => {
      toastAudioFailure('音频加载失败', formatMediaElementError(el))
    }
    el.addEventListener('timeupdate', sync)
    el.addEventListener('loadedmetadata', sync)
    el.addEventListener('durationchange', sync)
    el.addEventListener('play', onPlay)
    el.addEventListener('pause', onPause)
    el.addEventListener('ended', onEnded)
    el.addEventListener('error', onAudioError)
    sync()
    return () => {
      el.removeEventListener('timeupdate', sync)
      el.removeEventListener('loadedmetadata', sync)
      el.removeEventListener('durationchange', sync)
      el.removeEventListener('play', onPlay)
      el.removeEventListener('pause', onPause)
      el.removeEventListener('ended', onEnded)
      el.removeEventListener('error', onAudioError)
    }
  }, [src, toastAudioFailure])

  const seekBy = (deltaSec: number) => {
    const el = audioRef.current
    if (!el) return
    const dur = el.duration
    let next = el.currentTime + deltaSec
    if (Number.isFinite(dur) && dur > 0) {
      next = Math.min(Math.max(0, next), dur)
    } else {
      next = Math.max(0, next)
    }
    el.currentTime = next
    setTimes((t) => ({
      cur: el.currentTime,
      dur: Number.isFinite(el.duration) && el.duration > 0 ? el.duration : t.dur,
    }))
  }

  const applyCurrentTime = (next: number) => {
    const el = audioRef.current
    if (!el) return
    el.currentTime = next
    setTimes((t) => ({
      cur: el.currentTime,
      dur: Number.isFinite(el.duration) && el.duration > 0 ? el.duration : t.dur,
    }))
  }

  const togglePlay = () => {
    const el = audioRef.current
    if (!el) return
    if (el.paused) {
      const p = el.play()
      if (p !== undefined) {
        void p.catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return
          const playPart = formatPlaybackRejectReason(err)
          const mediaPart = el.error ? formatMediaElementError(el) : ''
          const description =
            [playPart, mediaPart].filter(Boolean).join(' · ') || messageFromUnknown(err, '未知错误')
          toastAudioFailure('无法开始播放', description)
        })
      }
    } else {
      el.pause()
    }
  }

  const emitMarkAtClickInstant = (fn: ((t: number) => void) | undefined): void => {
    const el = audioRef.current
    if (!el || !fn) return
    const raw = el.currentTime
    if (!Number.isFinite(raw)) {
      toastAudioFailure('播放位置无效', `currentTime=${String(raw)}`)
      return
    }
    fn(Math.max(0, raw))
  }

  const dur = times.dur
  const cur = times.cur

  const showModeToggle =
    Boolean(transcriptWords && transcriptWords.length > 0) &&
    Boolean(
      (transcriptSegments && transcriptSegments.length > 0) ||
        (transcriptPlainFallback && transcriptPlainFallback.trim().length > 0),
    )

  const showLyricsPanel = Boolean(
    (transcriptSegments && transcriptSegments.length > 0) ||
      (transcriptWords && transcriptWords.length > 0) ||
      (transcriptPlainFallback && transcriptPlainFallback.trim().length > 0),
  )

  const effectiveLyricsMode: PlaybackLyricsMode = showModeToggle ? playbackLyricsMode : 'segment'

  const segmentNav =
    effectiveLyricsMode === 'segment' && transcriptSegments && transcriptSegments.length > 0

  const seekPrevBlock = () => {
    if (!transcriptSegments?.length) return
    const el = audioRef.current
    if (!el) return
    const nextT = seekTimeForPrevSegment(transcriptSegments, el.currentTime)
    applyCurrentTime(nextT)
  }

  const seekNextBlock = () => {
    if (!transcriptSegments?.length) return
    const el = audioRef.current
    if (!el) return
    const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0
    const nextT = seekTimeForNextSegment(transcriptSegments, el.currentTime, d)
    applyCurrentTime(nextT)
  }

  const maybeSnapScrubToSegment = () => {
    if (!segmentNav || !transcriptSegments) return
    const el = audioRef.current
    if (!el) return
    const snapped = snapTimeToSegmentStartAfterScrub(transcriptSegments, el.currentTime)
    if (Math.abs(snapped - el.currentTime) > 1e-4) {
      el.currentTime = snapped
    }
    setTimes((t) => ({
      cur: el.currentTime,
      dur: Number.isFinite(el.duration) && el.duration > 0 ? el.duration : t.dur,
    }))
  }

  const emitSentenceMarkAtTime = () => {
    const el = audioRef.current
    if (!el || !onMarkSentenceAtTime) return
    let t = Math.max(0, el.currentTime)
    if (!Number.isFinite(t)) {
      toastAudioFailure('播放位置无效', `currentTime=${String(el.currentTime)}`)
      return
    }
    if (segmentNav && transcriptSegments) {
      const idx = resolvedSegmentIndexAtTime(transcriptSegments, t)
      const seg = transcriptSegments[idx]
      if (seg) t = segmentRepresentativeTimeSec(seg)
    }
    onMarkSentenceAtTime(t)
  }

  const showWordModeMarkTools = Boolean(
    effectiveLyricsMode === 'words' &&
      (onMarkSentenceAtTime || onMarkWindowAtTime || onMarkLookbackAtTime),
  )

  const showSegmentModeMarkTools = Boolean(
    segmentNav &&
      (onMarkSentenceAtTime || onMarkCurrentSegmentAtTime || onMarkPreviousSegmentAtTime),
  )

  const segmentLine = useMemo(() => {
    if (transcriptSegments && transcriptSegments.length > 0) {
      return segmentTextAtTime(transcriptSegments, cur)
    }
    const fb = transcriptPlainFallback?.trim()
    return fb && fb.length > 0 ? fb : null
  }, [cur, transcriptPlainFallback, transcriptSegments])

  return (
    <div className={cn('max-w-full', audioClassName)}>
      {/* biome-ignore lint/a11y/useMediaCaption: 试听/任务预览播放器，无随附 WebVTT */}
      <audio ref={audioRef} className="hidden" preload="auto" playsInline src={src} />
      <div className="flex flex-wrap items-center justify-center space-x-2">
        {segmentNav ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={seekPrevBlock}
            aria-label="上一块：跳到上一语块起点"
            title="上一语块起点"
          >
            上一块
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => seekBy(-AUDIO_SEEK_STEP_SEC)}
            aria-label={`快退 ${AUDIO_SEEK_STEP_SEC} 秒`}
            title={`当前位置回退 ${AUDIO_SEEK_STEP_SEC} 秒`}
          >
            快退
          </Button>
        )}
        <Button
          type="button"
          variant="primary"
          size="md"
          className="h-10 w-10 shrink-0 rounded-full p-0"
          onClick={togglePlay}
          aria-label={playing ? '暂停' : '播放'}
        >
          {playing ? (
            <Pause className="h-5 w-5" aria-hidden />
          ) : (
            <Play className="ml-0.5 h-5 w-5" aria-hidden />
          )}
        </Button>
        {segmentNav ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={seekNextBlock}
            aria-label="下一块：跳到下一语块起点"
            title="下一语块起点"
          >
            下一块
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => seekBy(AUDIO_SEEK_STEP_SEC)}
            aria-label={`快进 ${AUDIO_SEEK_STEP_SEC} 秒`}
            title={`当前位置前进 ${AUDIO_SEEK_STEP_SEC} 秒`}
          >
            快进
          </Button>
        )}
        {showWordModeMarkTools ? (
          <>
            {onMarkLookbackAtTime ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => emitMarkAtClickInstant(onMarkLookbackAtTime)}
                aria-label={`向前标记：点击瞬间往前 ${AUDIO_LOOKBACK_MARK_SEC} 秒内与词轴相交的词`}
                title={`时间区间 [点击瞬间 − ${AUDIO_LOOKBACK_MARK_SEC}s, 点击瞬间]（向过去）与转写词级时间轴求交`}
              >
                <Undo2 className="mr-1 h-3.5 w-3.5" aria-hidden />
                向前标记
              </Button>
            ) : null}
            {onMarkSentenceAtTime ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => emitMarkAtClickInstant(onMarkSentenceAtTime)}
                aria-label="整句标记：以音频当前时刻所在句（按转写标点分句）"
                title="锚点为音频时间轴当前秒，与词级时间对齐；按句界整段标为一块"
              >
                <Bookmark className="mr-1 h-3.5 w-3.5" aria-hidden />
                整句标记
              </Button>
            ) : null}
            {onMarkWindowAtTime ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => emitMarkAtClickInstant(onMarkWindowAtTime)}
                aria-label={`范围标记：以音频当前时刻为中心 ± ${AUDIO_AUTO_MARK_HALF_WINDOW_SEC} 秒（时间轴）与词相交`}
                title={`绝对时间窗 [当前时刻 − ${AUDIO_AUTO_MARK_HALF_WINDOW_SEC}s, 当前时刻 + ${AUDIO_AUTO_MARK_HALF_WINDOW_SEC}s] 与词 start/end 求交`}
              >
                <Crosshair className="mr-1 h-3.5 w-3.5" aria-hidden />
                范围标记
              </Button>
            ) : null}
          </>
        ) : null}
        {showSegmentModeMarkTools ? (
          <>
            {onMarkPreviousSegmentAtTime ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => emitMarkAtClickInstant(onMarkPreviousSegmentAtTime)}
                aria-label="上一语块标记"
              >
                上一语块标记
              </Button>
            ) : null}
            {onMarkCurrentSegmentAtTime ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => emitMarkAtClickInstant(onMarkCurrentSegmentAtTime)}
                aria-label="语块标记：标记当前播放时刻所在语块"
              >
                语块标记
              </Button>
            ) : null}
            {onMarkSentenceAtTime ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={emitSentenceMarkAtTime}
                aria-label="整句标记：语块模式下以当前语块代表时刻锚定一句"
                title="当前语块中点时刻用于分句锚点"
              >
                <Bookmark className="mr-1 h-3.5 w-3.5" aria-hidden />
                整句标记
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
      {showModeToggle && onPlaybackLyricsModeChange ? (
        <div className="mt-3 flex justify-center">
          <fieldset className="m-0 inline-flex rounded-md border border-border bg-muted/40 p-0.5">
            <legend className="sr-only">转写展示模式</legend>
            <button
              type="button"
              className={cn(
                'rounded px-3 py-1.5 text-xs font-medium transition-colors',
                playbackLyricsMode === 'words'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => onPlaybackLyricsModeChange('words')}
            >
              词级
            </button>
            <button
              type="button"
              className={cn(
                'rounded px-3 py-1.5 text-xs font-medium transition-colors',
                playbackLyricsMode === 'segment'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => onPlaybackLyricsModeChange('segment')}
            >
              语块
            </button>
          </fieldset>
        </div>
      ) : null}
      <div className="mt-2 flex max-w-full items-center space-x-2 text-xs text-muted-foreground">
        <span className="shrink-0 tabular-nums">{formatAudioTime(cur)}</span>
        <input
          type="range"
          className="h-2 min-w-0 flex-1 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
          min={0}
          max={dur > 0 ? dur : 0}
          step={0.01}
          value={dur > 0 ? Math.min(cur, dur) : 0}
          disabled={dur <= 0}
          aria-label="播放进度"
          onChange={(e) => {
            const el = audioRef.current
            if (!el) return
            const v = Number(e.target.value)
            el.currentTime = v
            setTimes({ cur: v, dur: dur > 0 ? dur : el.duration || 0 })
          }}
          onPointerUp={segmentNav ? maybeSnapScrubToSegment : undefined}
        />
        <span className="shrink-0 tabular-nums">{formatAudioTime(dur)}</span>
      </div>
      {showLyricsPanel ? (
        <div className="mt-3 min-h-[3rem] text-center">
          {effectiveLyricsMode === 'segment' ? (
            <p
              className="text-balance px-1 text-lg font-semibold leading-snug tracking-tight text-foreground sm:text-xl"
              aria-live="polite"
            >
              {segmentLine ?? (
                <span className="font-normal text-muted-foreground">暂无语块内容</span>
              )}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">词级时间轴请查看上方转写区</p>
          )}
        </div>
      ) : null}
    </div>
  )
}
