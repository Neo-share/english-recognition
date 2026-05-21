import { prisma } from '@repo/db'
import { OWNED_TASK_AUDIO_PATH } from '@repo/shared'
import type { FastifyPluginAsync } from 'fastify'
import { readLocalObject } from '../infra/storage'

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
 * 登录用户任务音频流：校验 session cookie，任务归属当前用户，从本地盘读出对象。
 * 经 Next `/api/speech/task-audio/...` 反代，与页面同源，避免 OSS_PUBLIC_URL 跨域导致 `<audio>` 无法解码播放。
 */
export const ownedTaskAudioRoutes: FastifyPluginAsync = async (app) => {
  app.get(`${OWNED_TASK_AUDIO_PATH}/:taskId`, async (request, reply) => {
    const uid = request.user?.id
    if (!uid) {
      return reply.code(401).send({ code: 'UNAUTHORIZED', message: 'Unauthorized' })
    }

    const taskId =
      typeof request.params === 'object' && request.params && 'taskId' in request.params
        ? String((request.params as { taskId: string }).taskId)
        : ''
    if (!taskId) {
      return reply.code(400).send({ code: 'BAD_REQUEST', message: 'Missing taskId' })
    }

    const task = await prisma.speechTask.findFirst({
      where: { id: taskId, userId: uid },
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
