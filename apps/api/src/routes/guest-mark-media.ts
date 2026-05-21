import { prisma } from '@repo/db'
import { GUEST_MARK_MEDIA_PATH } from '@repo/shared'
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
 * 匿名任务标记示例媒体：taskId + guestSecret 与 objectKey 前缀 `guest/mark/<taskId>/` 一致。
 */
export const guestMarkMediaRoutes: FastifyPluginAsync = async (app) => {
  app.get(GUEST_MARK_MEDIA_PATH, async (request, reply) => {
    const q = request.query as Record<string, string | undefined>
    const taskId = q.taskId?.trim() ?? ''
    const guestSecret = q.guestSecret?.trim() ?? ''
    const objectKey = q.objectKey?.trim() ?? ''

    if (!taskId || !guestSecret || !objectKey) {
      return reply.code(400).send({ code: 'BAD_REQUEST', message: 'Missing query parameters' })
    }
    if (objectKey.includes('..')) {
      return reply.code(400).send({ code: 'BAD_REQUEST', message: 'Bad objectKey' })
    }

    const expectedPrefix = `guest/mark/${taskId}/`
    if (!objectKey.startsWith(expectedPrefix)) {
      return reply.code(403).send({ code: 'FORBIDDEN', message: 'Invalid object key' })
    }

    const task = await prisma.speechTask.findFirst({
      where: { id: taskId, guestSecret },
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
