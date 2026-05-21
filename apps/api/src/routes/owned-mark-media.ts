import { prisma } from '@repo/db'
import { OWNED_MARK_MEDIA_PATH } from '@repo/shared'
import type { FastifyPluginAsync } from 'fastify'
import { contentTypeForMarkMediaObjectKey, readLocalObject } from '../infra/storage'

function parseByteRange(
  rangeHeader: string | undefined,
  size: number,
): { start: number; end: number } | null {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) return null
  const inner = rangeHeader.slice('bytes='.length).trim()
  const dash = inner.indexOf('-')
  if (dash < 0) return null
  const startStr = inner.slice(0, dash)
  const endStr = inner.slice(dash + 1)
  const start = startStr === '' ? 0 : Number(startStr)
  let end = endStr === '' ? size - 1 : Number(endStr)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < 0) return null
  if (start >= size) return null
  end = Math.min(end, size - 1)
  if (start > end) return null
  return { start, end }
}

/**
 * 登录用户标记示例媒体：Cookie 鉴权 + objectKey 须落在 `speech/<userId>/mark/<taskId>/`。
 */
export const ownedMarkMediaRoutes: FastifyPluginAsync = async (app) => {
  app.get(OWNED_MARK_MEDIA_PATH, async (request, reply) => {
    const uid = request.user?.id
    if (!uid) {
      return reply.code(401).send({ code: 'UNAUTHORIZED', message: 'Unauthorized' })
    }

    const q = request.query as Record<string, string | undefined>
    const objectKey = q.objectKey?.trim() ?? ''
    if (!objectKey || objectKey.includes('..')) {
      return reply.code(400).send({ code: 'BAD_REQUEST', message: 'Bad objectKey' })
    }

    const prefix = `speech/${uid}/mark/`
    if (!objectKey.startsWith(prefix)) {
      return reply.code(403).send({ code: 'FORBIDDEN', message: 'Invalid object key' })
    }

    const rest = objectKey.slice(prefix.length)
    const slash = rest.indexOf('/')
    if (slash < 0) {
      return reply.code(400).send({ code: 'BAD_REQUEST', message: 'Bad objectKey' })
    }
    const taskId = rest.slice(0, slash)

    const task = await prisma.speechTask.findFirst({
      where: { id: taskId, userId: uid },
    })
    if (!task) {
      return reply.code(404).send({ code: 'NOT_FOUND', message: 'Task not found' })
    }

    let buf: Buffer
    try {
      buf = await readLocalObject(objectKey)
    } catch {
      return reply.code(404).send({ code: 'NOT_FOUND', message: 'File not found' })
    }

    const size = buf.length
    const mime = contentTypeForMarkMediaObjectKey(objectKey)

    void reply.header('Accept-Ranges', 'bytes')
    void reply.header('Cache-Control', 'private, no-store')

    const parsed = parseByteRange(request.headers.range, size)
    if (parsed) {
      const { start, end } = parsed
      const chunk = buf.subarray(start, end + 1)
      void reply
        .code(206)
        .header('Content-Range', `bytes ${start}-${end}/${size}`)
        .header('Content-Length', String(chunk.length))
        .type(mime)
        .send(chunk)
      return
    }

    return reply.code(200).header('Content-Length', String(size)).type(mime).send(buf)
  })
}
