import type { CreateMarkMediaUploadUrlOutput, MarkMediaMimeType } from '@repo/shared'
import { MARK_MEDIA_UPLOAD_CONSTRAINTS } from '@repo/shared'

const ALLOWED = MARK_MEDIA_UPLOAD_CONSTRAINTS.allowedMimeTypes as readonly string[]

/** 根据浏览器给出的 MIME 判断是否可作为标记示例上传 */
export function inferMarkMediaMimeType(file: File): MarkMediaMimeType | null {
  const t = (file.type || '').trim().toLowerCase()
  if (ALLOWED.includes(t)) return t as MarkMediaMimeType
  return null
}

export function markMediaKindFromMime(mime: string): 'image' | 'video' {
  return mime.startsWith('video/') ? 'video' : 'image'
}

/**
 * 使用 createMarkMediaUploadUrl / guestCreateMarkMediaUploadUrl 返回的票据 POST multipart。
 */
export async function uploadMarkMediaWithTicket(
  file: File,
  mimeType: MarkMediaMimeType,
  ticket: CreateMarkMediaUploadUrlOutput,
): Promise<void> {
  const form = new FormData()
  form.append('file', file, file.name || 'media')
  const res = await fetch(ticket.uploadUrl, {
    method: 'POST',
    headers: {
      'x-object-key': ticket.objectKey,
      'x-content-type': mimeType,
    },
    body: form,
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(text || `上传失败 (${res.status})`)
  }
}
