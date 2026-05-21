import {
  ALL_UPLOAD_ALLOWED_MIME_TYPES,
  MARK_MEDIA_UPLOAD_CONSTRAINTS,
  UPLOAD_CONSTRAINTS,
  UPLOAD_GUEST_PATH,
} from '@repo/shared'
import type { FastifyPluginAsync } from 'fastify'
import { saveLocalObject } from '../infra/storage'

function isGuestObjectKey(key: string): boolean {
  return key.startsWith('guest/') && !key.includes('..')
}

/**
 * 免登录上传：仅接受 guest/ 前缀的 objectKey，避免覆盖登录用户 speech/ 命名空间。
 */
export const guestUploadRoutes: FastifyPluginAsync = async (app) => {
  app.post(UPLOAD_GUEST_PATH, async (request, reply) => {
    const objectKeyHeader = request.headers['x-object-key']
    const contentTypeHeader = request.headers['x-content-type']
    const objectKey = typeof objectKeyHeader === 'string' ? objectKeyHeader : null
    const mimeType = typeof contentTypeHeader === 'string' ? contentTypeHeader : null

    if (!objectKey || !mimeType) {
      return reply.code(400).send({
        code: 'BAD_REQUEST',
        message: 'Missing x-object-key or x-content-type header',
      })
    }

    if (!isGuestObjectKey(objectKey)) {
      return reply.code(400).send({
        code: 'BAD_REQUEST',
        message: 'Invalid object key for guest upload',
      })
    }

    if (!ALL_UPLOAD_ALLOWED_MIME_TYPES.includes(mimeType)) {
      return reply.code(415).send({
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: `MIME type ${mimeType} is not allowed`,
      })
    }

    const file = await request.file()
    if (!file) {
      return reply.code(400).send({ code: 'BAD_REQUEST', message: 'No file uploaded' })
    }

    const buf = await file.toBuffer()
    const maxBytes = (MARK_MEDIA_UPLOAD_CONSTRAINTS.allowedMimeTypes as readonly string[]).includes(
      mimeType,
    )
      ? MARK_MEDIA_UPLOAD_CONSTRAINTS.maxSizeBytes
      : UPLOAD_CONSTRAINTS.maxSizeBytes
    if (buf.length > maxBytes) {
      return reply.code(413).send({
        code: 'PAYLOAD_TOO_LARGE',
        message: `File exceeds ${maxBytes} bytes`,
      })
    }

    await saveLocalObject(objectKey, buf)

    return reply.code(200).send({ objectKey, sizeBytes: buf.length })
  })
}
