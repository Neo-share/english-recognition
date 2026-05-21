import { type AsrProvider, createAsrProvider } from '@repo/asr'
import { env } from '../config/env'

let cached: AsrProvider | null = null

export function getAsrProvider(): AsrProvider {
  if (cached) return cached
  cached = createAsrProvider({
    provider: env.ASR_PROVIDER,
    aliyun:
      env.ASR_PROVIDER === 'aliyun'
        ? {
            accessKeyId: env.ALIYUN_ACCESS_KEY_ID ?? '',
            accessKeySecret: env.ALIYUN_ACCESS_KEY_SECRET ?? '',
            appKey: env.ALIYUN_NLS_APP_KEY ?? '',
            region: env.ALIYUN_NLS_REGION,
          }
        : undefined,
    whisper: env.ASR_PROVIDER === 'whisper' ? { baseUrl: env.WHISPER_ASR_URL } : undefined,
  })
  return cached
}
