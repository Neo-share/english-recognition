import {
  ALL_UPLOAD_ALLOWED_MIME_TYPES,
  MARK_MEDIA_UPLOAD_CONSTRAINTS,
  UPLOAD_CONSTRAINTS,
  UPLOAD_PATH,
} from '@repo/shared'
import type { FastifyPluginAsync } from 'fastify'
import { saveLocalObject } from '../infra/storage'

/**
 * 开发期兜底上传路由：接收 multipart/form-data 并把音频落到本地磁盘。
 * 生产环境应改为阿里云 OSS 预签名直传，绕过 Node 中转。
 */
export const uploadRoutes: FastifyPluginAsync = async (app) => {
  app.post(UPLOAD_PATH, async (request, reply) => {
    if (!request.user) {
      return reply.code(401).send({ code: 'UNAUTHORIZED', message: 'Login required' })
    }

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
