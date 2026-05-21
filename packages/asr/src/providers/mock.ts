import type { TranscriptSegment, TranscriptWord } from '@repo/shared'
import type { AsrProvider, AsrTranscribeInput, AsrTranscribeResult } from '../provider'

/** Mock：按词均分一段虚拟时长，便于试用页「标记」联调（无真实 Whisper 时） */
function mockTranscriptWords(transcript: string): TranscriptWord[] {
  const parts = transcript.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return []
  const estDuration = Math.max(parts.length * 0.35, 2)
  const step = estDuration / parts.length
  return parts.map((word, i) => ({
    word,
    start: i * step,
    end: (i + 1) * step,
  }))
}

/** Mock：将伪词轴切成 1～2 个语块，供底部播放器「语块歌词」联调 */
function mockTranscriptSegments(words: TranscriptWord[]): TranscriptSegment[] {
  if (words.length === 0) return []
  if (words.length === 1) {
    const w = words[0]
    if (!w) return []
    return [{ start: w.start, end: w.end, text: w.word }]
  }
  const mid = Math.ceil(words.length / 2)
  const a = words.slice(0, mid)
  const b = words.slice(mid)
  const seg = (chunk: TranscriptWord[]): TranscriptSegment | null => {
    if (chunk.length === 0) return null
    const first = chunk[0]
    const last = chunk[chunk.length - 1]
    if (!first || !last) return null
    return {
      start: first.start,
      end: last.end,
      text: chunk.map((x) => x.word).join(' '),
      words: chunk,
    }
  }
  const sa = seg(a)
  const sb = seg(b)
  if (!sa) return []
  if (b.length > 0 && sb) return [sa, sb]
  return [sa]
}

/**
 * MockAsrProvider — 离线可用的占位实现，CI 与前端联调默认使用。
 * 如提供了 referenceText，则以其作为 transcript，并围绕该文本生成一组伪分数，
 * 便于前端 UI 调试评分展示。
 */
export class MockAsrProvider implements AsrProvider {
  readonly name = 'mock'

  async transcribe(input: AsrTranscribeInput): Promise<AsrTranscribeResult> {
    await new Promise((r) => setTimeout(r, 300))

    const transcript =
      input.referenceText?.trim() ||
      'Hello, this is a mocked transcription for English speaking practice.'

    const seed = input.audio.length % 20
    const base = 75 + seed
    const clamp = (v: number) => Math.max(50, Math.min(100, Math.round(v)))

    const transcriptWords = mockTranscriptWords(transcript)
    const transcriptSegments = mockTranscriptSegments(transcriptWords)

    return {
      transcript,
      transcriptWords,
      transcriptSegments,
      score: {
        accuracy: clamp(base + 2),
        fluency: clamp(base - 3),
        pronunciation: clamp(base + 1),
      },
      raw: { provider: 'mock', audioBytes: input.audio.length },
    }
  }
}
