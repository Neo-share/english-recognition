import { Prisma } from '@prisma/client'
import { createAsrProvider } from '@repo/asr'
import { prisma } from '@repo/db'
import { QUEUE_JOBS, QUEUE_NAMES, type TranscribeJobPayload } from '@repo/shared'
import { type Job, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { env } from './config/env'
import { logger } from './logger'
import { loadAudioByKey } from './storage'

type TranscribeJobData = TranscribeJobPayload

const connection = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
})

const asrProvider = createAsrProvider({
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

async function processTranscribe(job: Job<TranscribeJobData>) {
  const { taskId, useWhisperWordTimestamps } = job.data
  logger.info(
    { taskId, attempt: job.attemptsMade + 1, useWhisperWordTimestamps },
    'processing transcribe',
  )

  const task = await prisma.speechTask.findUnique({ where: { id: taskId } })
  if (!task) {
    logger.warn({ taskId }, 'task not found, skipping')
    return
  }

  await prisma.speechTask.update({
    where: { id: taskId },
    data: { status: 'processing', provider: asrProvider.name },
  })

  try {
    const audio = await loadAudioByKey(task.audioObjectKey)
    const result = await asrProvider.transcribe({
      audio,
      mimeType: task.mimeType ?? 'audio/webm',
      language: (task.language as 'en-US' | 'en-GB') ?? 'en-US',
      referenceText: task.referenceText ?? undefined,
      useWhisperWordTimestamps: useWhisperWordTimestamps === true,
    })

    await prisma.speechTask.update({
      where: { id: taskId },
      data: {
        status: 'succeeded',
        transcript: result.transcript,
        transcriptWords:
          result.transcriptWords && result.transcriptWords.length > 0
            ? (result.transcriptWords as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        transcriptSegments:
          result.transcriptSegments && result.transcriptSegments.length > 0
            ? (result.transcriptSegments as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        scoreAccuracy: result.score?.accuracy ?? null,
        scoreFluency: result.score?.fluency ?? null,
        scorePronunc: result.score?.pronunciation ?? null,
        rawResponse:
          result.raw !== undefined && result.raw !== null
            ? (result.raw as Prisma.InputJsonValue)
            : undefined,
      },
    })
    logger.info({ taskId }, 'transcribe succeeded')
  } catch (err) {
    logger.error({ err, taskId }, 'transcribe failed')
    await prisma.speechTask.update({
      where: { id: taskId },
      data: {
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : String(err),
      },
    })
    throw err
  }
}

const worker = new Worker<TranscribeJobData>(QUEUE_NAMES.transcribe, processTranscribe, {
  connection,
  concurrency: env.WORKER_CONCURRENCY,
})

worker.on('ready', () => {
  logger.info({ queue: QUEUE_NAMES.transcribe, provider: asrProvider.name }, 'worker ready')
})
worker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err }, 'job failed')
})
worker.on('completed', (job) => {
  logger.debug({ jobId: job.id }, 'job completed')
})

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'shutting down worker')
  try {
    await worker.close()
    await connection.quit()
  } finally {
    process.exit(0)
  }
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

// silence unused-import warning for QUEUE_JOBS (documents job name expectation)
void QUEUE_JOBS
