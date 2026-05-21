import type { AsrProvider } from './provider'
import { AliyunAsrProvider } from './providers/aliyun'
import { MockAsrProvider } from './providers/mock'
import { WhisperAsrProvider } from './providers/whisper'

export type { AsrProvider, AsrTranscribeInput, AsrTranscribeResult } from './provider'
export { MockAsrProvider } from './providers/mock'
export { AliyunAsrProvider } from './providers/aliyun'
export { WhisperAsrProvider } from './providers/whisper'

export type AsrProviderName = 'mock' | 'aliyun' | 'whisper'

export interface CreateAsrProviderOptions {
  provider: AsrProviderName
  aliyun?: {
    accessKeyId: string
    accessKeySecret: string
    appKey: string
    region?: string
  }
  whisper?: {
    /** whisper-asr-webservice 服务地址，默认 http://localhost:9100 */
    baseUrl?: string
  }
}

export function createAsrProvider(opts: CreateAsrProviderOptions): AsrProvider {
  switch (opts.provider) {
    case 'aliyun': {
      if (!opts.aliyun) {
        throw new Error('createAsrProvider: aliyun config missing')
      }
      return new AliyunAsrProvider(opts.aliyun)
    }
    case 'whisper':
      return new WhisperAsrProvider(opts.whisper)
    default:
      return new MockAsrProvider()
  }
}
