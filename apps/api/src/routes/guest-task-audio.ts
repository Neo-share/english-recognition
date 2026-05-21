import { prisma } from '@repo/db'
import { GUEST_TASK_AUDIO_PATH } from '@repo/shared'
import type { FastifyPluginAsync } from 'fastify'
import { readLocalObject } from '../infra/storage'

/**
 * 解析 Range: bytes=start-end（含 bytes=0-），用于 <audio> 拖动/分段拉流。
 * 无效则返回 null，由调用方回退为整文件 200。
 */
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
 * 匿名任务音频流：校验 guestSecret + 仅 guest 任务（userId 为 null），从本地盘读出对象。
 * 经 Next `/api/guest/task-audio/...` 反代，与页面同源，避免 OSS URL 跨域导致 play() 失败。
 */
export const guestTaskAudioRoutes: FastifyPluginAsync = async (app) => {
  app.get(`${GUEST_TASK_AUDIO_PATH}/:taskId`, async (request, reply) => {
    const taskId =
      typeof request.params === 'object' && request.params && 'taskId' in request.params
        ? String((request.params as { taskId: string }).taskId)
        : ''
    const guestSecretRaw = (request.query as { guestSecret?: string }).guestSecret
    const guestSecret = typeof guestSecretRaw === 'string' ? guestSecretRaw : ''

    if (!taskId || !guestSecret) {
      return reply.code(400).send({ code: 'BAD_REQUEST', message: 'Missing taskId or guestSecret' })
    }

    const task = await prisma.speechTask.findFirst({
      where: { id: taskId, guestSecret, userId: null },
    })
    if (!task) {
      return reply.code(404).send({ code: 'NOT_FOUND', message: 'Task not found' })
    }

    let buf: Buffer
    try {
      buf = await readLocalObject(task.audioObjectKey)
    } catch {
      return reply.code(404).send({ code: 'NOT_FOUND', message: 'Audio file not found' })
    }

    const size = buf.length
    const mime =
      task.mimeType && task.mimeType.length > 0 ? task.mimeType : 'application/octet-stream'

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
