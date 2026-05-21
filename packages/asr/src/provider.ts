import type { Language, SpeechScore, TranscriptSegment, TranscriptWord } from '@repo/shared'

export interface AsrTranscribeInput {
  audio: Buffer
  mimeType: string
  language: Language
  referenceText?: string
  /** Whisper：是否在 ASR HTTP 请求中加 word_timestamps */
  useWhisperWordTimestamps?: boolean
}

export interface AsrTranscribeResult {
  transcript: string
  transcriptWords?: TranscriptWord[]
  transcriptSegments?: TranscriptSegment[]
  score?: SpeechScore
  raw?: unknown
}

export interface AsrProvider {
  readonly name: string
  transcribe(input: AsrTranscribeInput): Promise<AsrTranscribeResult>
}
