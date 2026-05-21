import type { AsrProvider, AsrTranscribeInput, AsrTranscribeResult } from '../provider'
import {
  buildTranscriptSegmentsFromWhisperJson,
  buildTranscriptWordsFromWhisperJson,
} from '../whisper-alignment'

export interface WhisperAsrConfig {
  /** whisper-asr-webservice 服务地址，默认 http://localhost:9100 */
  baseUrl?: string
}

/** mimeType 到文件扩展名的映射，用于构造 FormData 文件名 */
const MIME_TO_EXT: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/mp4': 'mp4',
  'audio/x-m4a': 'm4a',
}

function asrUrl(baseUrl: string, lang: string, wordTimestamps: boolean): string {
  const q = new URLSearchParams({
    task: 'transcribe',
    language: lang,
    output: 'json',
  })
  if (wordTimestamps) q.set('word_timestamps', 'true')
  return `${baseUrl}/asr?${q.toString()}`
}

/**
 * WhisperAsrProvider — HTTP 调用 onerahmet/openai-whisper-asr-webservice。
 * `useWhisperWordTimestamps` 由任务配置（队列载荷）：true 时请求 word_timestamps（词时间更贴，整段转写可能变差）；
 * false 时不传，无 words 时由 {@link buildTranscriptWordsFromWhisperJson} 在段内插值。
 */
export class WhisperAsrProvider implements AsrProvider {
  readonly name = 'whisper'
  private readonly baseUrl: string

  constructor(config: WhisperAsrConfig = {}) {
    this.baseUrl = (config.baseUrl ?? 'http://localhost:9100').replace(/\/$/, '')
  }

  async transcribe(input: AsrTranscribeInput): Promise<AsrTranscribeResult> {
    const ext = MIME_TO_EXT[input.mimeType] ?? 'webm'
    const lang = input.language.split('-')[0] ?? 'en'

    const makeForm = () => {
      const f = new FormData()
      const blob = new Blob([input.audio], { type: input.mimeType })
      f.append('audio_file', blob, `audio.${ext}`)
      return f
    }

    const tryPost = async (wordTs: boolean) => {
      const url = asrUrl(this.baseUrl, lang, wordTs)
      try {
        return await fetch(url, { method: 'POST', body: makeForm() })
      } catch (err) {
        throw new Error(
          `WhisperAsrProvider: 无法连接到 ${this.baseUrl}，请确认 whisper-asr 容器已启动。原因：${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }

    const requestWordTimestamps = input.useWhisperWordTimestamps === true
    const res = await tryPost(requestWordTimestamps)

    if (!res.ok) {
      const body = await res.text().catch(() => '')
      const hint =
        res.status === 400 ? '（若 ASR 拒绝请求，请检查 whisper-asr 服务与 ASR_ENGINE 配置）' : ''
      throw new Error(
        `WhisperAsrProvider: 服务返回 ${res.status}${hint}${body ? ` — ${body}` : ''}`,
      )
    }

    const data: unknown = await res.json()
    const transcript =
      typeof data === 'object' &&
      data !== null &&
      'text' in data &&
      typeof (data as { text?: unknown }).text === 'string'
        ? (data as { text: string }).text.trim()
        : ''

    const transcriptWords = buildTranscriptWordsFromWhisperJson(data)
    const transcriptSegments = buildTranscriptSegmentsFromWhisperJson(data)

    return {
      transcript,
      transcriptWords: transcriptWords.length > 0 ? transcriptWords : undefined,
      transcriptSegments: transcriptSegments.length > 0 ? transcriptSegments : undefined,
      score: undefined,
      raw: { provider: 'whisper', url: this.baseUrl, response: data },
    }
  }
}
