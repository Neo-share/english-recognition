import type { TranscriptSegment, TranscriptWord } from '@repo/shared'

type WhisperWord = { word?: string; start?: number; end?: number }
type WhisperSegment = {
  start?: number
  end?: number
  text?: string
  words?: WhisperWord[] | null
}

function parseWordsInSegment(seg: WhisperSegment, s0: number): TranscriptWord[] | undefined {
  if (!Array.isArray(seg.words) || seg.words.length === 0) return undefined
  const out: TranscriptWord[] = []
  for (const w of seg.words) {
    const raw = typeof w.word === 'string' ? w.word : ''
    const word = raw.trim()
    if (!word) continue
    const ws = typeof w.start === 'number' && Number.isFinite(w.start) ? w.start : s0
    let we = typeof w.end === 'number' && Number.isFinite(w.end) ? w.end : ws + 0.05
    if (we <= ws) we = ws + 0.01
    out.push({ word, start: ws, end: we })
  }
  return out.length > 0 ? out : undefined
}

/**
 * 从 whisper-asr-webservice 的 `output=json` 体解析语块级时间轴（与 {@link buildTranscriptWordsFromWhisperJson} 同源 segments）。
 */
export function buildTranscriptSegmentsFromWhisperJson(data: unknown): TranscriptSegment[] {
  if (!data || typeof data !== 'object') return []
  const segments = (data as { segments?: WhisperSegment[] }).segments
  if (!Array.isArray(segments)) return []

  const out: TranscriptSegment[] = []
  for (const seg of segments) {
    const s0 = typeof seg.start === 'number' && Number.isFinite(seg.start) ? seg.start : 0
    const s1 =
      typeof seg.end === 'number' && Number.isFinite(seg.end) && seg.end >= s0 ? seg.end : s0 + 0.1
    const text = (seg.text ?? '').trim()
    const words = parseWordsInSegment(seg, s0)
    if (!text && !words?.length) continue
    out.push({
      start: s0,
      end: s1,
      text: text || (words?.map((w) => w.word).join(' ') ?? ''),
      ...(words ? { words } : {}),
    })
  }
  return out
}

/**
 * 从 whisper-asr-webservice 的 `output=json` 体解析词级时间轴。
 * 优先用 segments[].words；否则按段内文本空格切词并在段起止时间内线性插值。
 */
export function buildTranscriptWordsFromWhisperJson(data: unknown): TranscriptWord[] {
  if (!data || typeof data !== 'object') return []
  const segments = (data as { segments?: WhisperSegment[] }).segments
  if (!Array.isArray(segments)) return []

  const out: TranscriptWord[] = []
  for (const seg of segments) {
    const s0 = typeof seg.start === 'number' && Number.isFinite(seg.start) ? seg.start : 0
    const s1 =
      typeof seg.end === 'number' && Number.isFinite(seg.end) && seg.end >= s0 ? seg.end : s0 + 0.1

    if (Array.isArray(seg.words) && seg.words.length > 0) {
      for (const w of seg.words as WhisperWord[]) {
        const raw = typeof w.word === 'string' ? w.word : ''
        const word = raw.trim()
        if (!word) continue
        const ws = typeof w.start === 'number' && Number.isFinite(w.start) ? w.start : s0
        let we = typeof w.end === 'number' && Number.isFinite(w.end) ? w.end : ws + 0.05
        if (we <= ws) we = ws + 0.01
        out.push({ word, start: ws, end: we })
      }
      continue
    }

    const text = (seg.text ?? '').trim()
    if (!text) continue
    const parts = text.split(/\s+/).filter(Boolean)
    if (parts.length === 0) continue
    const dur = Math.max(s1 - s0, 0.02)
    const step = dur / parts.length
    for (let i = 0; i < parts.length; i++) {
      const w = parts[i]
      if (w === undefined) continue
      const start = s0 + i * step
      const end = s0 + (i + 1) * step
      out.push({ word: w, start, end })
    }
  }
  return out
}
