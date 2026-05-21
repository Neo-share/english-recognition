'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type RecordingStatus = 'idle' | 'recording' | 'stopped' | 'error'

export interface RecordedAudio {
  blob: Blob
  mimeType: string
  sizeBytes: number
  durationMs: number
}

/**
 * 浏览器麦克风录音 hook，基于 MediaRecorder。
 * - 自动选择浏览器支持的 audio/webm 或回退 mime
 * - 提供 start/stop/reset，以及最终 Blob
 */
export function useAudioRecorder() {
  const [status, setStatus] = useState<RecordingStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<RecordedAudio | null>(null)
  const [elapsedMs, setElapsedMs] = useState(0)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const startTimeRef = useRef<number>(0)
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const start = useCallback(async () => {
    setError(null)
    setResult(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const pickMimeType = () => {
        const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
        for (const t of candidates) {
          if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) {
            return t
          }
        }
        return ''
      }
      const mimeType = pickMimeType()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      recorderRef.current = recorder
      chunksRef.current = []
      startTimeRef.current = Date.now()

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        setResult({
          blob,
          mimeType: blob.type || 'audio/webm',
          sizeBytes: blob.size,
          durationMs: Date.now() - startTimeRef.current,
        })
      }

      recorder.start()
      setStatus('recording')
      tickRef.current = setInterval(() => {
        setElapsedMs(Date.now() - startTimeRef.current)
      }, 100)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start recording')
      setStatus('error')
    }
  }, [])

  const stop = useCallback(() => {
    recorderRef.current?.stop()
    for (const t of streamRef.current?.getTracks() ?? []) {
      t.stop()
    }
    streamRef.current = null
    if (tickRef.current) clearInterval(tickRef.current)
    tickRef.current = null
    setStatus('stopped')
  }, [])

  const reset = useCallback(() => {
    setResult(null)
    setElapsedMs(0)
    setStatus('idle')
  }, [])

  useEffect(() => {
    return () => {
      for (const t of streamRef.current?.getTracks() ?? []) {
        t.stop()
      }
      if (tickRef.current) clearInterval(tickRef.current)
    }
  }, [])

  return { status, error, result, elapsedMs, start, stop, reset }
}
