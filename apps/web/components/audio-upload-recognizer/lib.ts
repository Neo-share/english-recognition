import type { AudioMimeType } from '@repo/shared'
import { UPLOAD_CONSTRAINTS } from '@repo/shared'
import type { UploadProgress } from './types'

/** 与 @repo/shared UPLOAD_CONSTRAINTS 白名单对齐，供提交前本地校验 */
export function isAllowedMime(m: string): m is AudioMimeType {
  return (UPLOAD_CONSTRAINTS.allowedMimeTypes as readonly string[]).includes(m)
}

/** 根据当前上传进度生成可读标签文案 */
export function uploadProgressLabel(p: UploadProgress | null): string {
  if (!p) return '处理中…'
  if (p.phase === 'fingerprint' && p.current === 0) return '正在计算文件指纹…'
  if (p.phase === 'fingerprint') return `正在校验与去重（${p.current}/${p.total}）…`
  return `正在上传并排队识别（${p.current}/${p.total}）…`
}

/**
 * Web Crypto SHA-256：整文件哈希十六进制字符串。
 * 与后端 ContentSha256HexSchema 对齐，用于去重查询。
 */
export async function sha256HexOfFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buf)
  const bytes = new Uint8Array(digest)
  let hex = ''
  for (let b = 0; b < bytes.length; b++) {
    const byte = bytes[b]
    if (byte === undefined) break
    hex += byte.toString(16).padStart(2, '0')
  }
  return hex
}
