import type { AsrProvider, AsrTranscribeInput, AsrTranscribeResult } from '../provider'

export interface AliyunAsrConfig {
  accessKeyId: string
  accessKeySecret: string
  appKey: string
  region?: string
}

/**
 * AliyunAsrProvider — 阿里云智能语音交互（NLS）一句话识别 + 发音评测（需要时）。
 *
 * 此处仅提供结构与 TODO 桩，后续需要接入阿里云 SDK 时再补全：
 *   - 获取 token：POST https://nls-meta.{region}.aliyuncs.com/pop/2019-02-28/tokens/createToken
 *   - 一句话识别：POST https://nls-gateway.{region}.aliyuncs.com/stream/v1/asr
 *   - 发音评测：Aliyun SOE（英文发音评测通过另一套接口或通过 openapi 产品）
 *
 * 注：阿里云英文发音评测覆盖有限，建议 pronunciation 评分部分预留切换至
 *   Azure Pronunciation Assessment / 科大讯飞 ISE 的能力（新建 PronunciationProvider）。
 */
export class AliyunAsrProvider implements AsrProvider {
  readonly name = 'aliyun'

  constructor(private readonly config: AliyunAsrConfig) {
    if (!config.accessKeyId || !config.accessKeySecret || !config.appKey) {
      throw new Error(
        'AliyunAsrProvider requires ALIYUN_ACCESS_KEY_ID / ALIYUN_ACCESS_KEY_SECRET / ALIYUN_NLS_APP_KEY',
      )
    }
  }

  async transcribe(_input: AsrTranscribeInput): Promise<AsrTranscribeResult> {
    // TODO: 实际接入阿里云 NLS 一句话识别 + 发音评测
    // 1. getToken(this.config) -> token
    // 2. POST /stream/v1/asr with audio buffer, header x-nls-token
    // 3. 若 referenceText 存在，再调用发音评测（或交由 PronunciationProvider）
    // 4. 合并结果 → { transcript, score, raw }
    throw new Error('AliyunAsrProvider.transcribe() not implemented yet')
  }
}
