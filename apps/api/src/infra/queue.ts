import { QUEUE_JOBS, QUEUE_NAMES, type TranscribeJobPayload } from '@repo/shared'
import { Queue } from 'bullmq'
import { Redis } from 'ioredis'
import { env } from '../config/env'

export type TranscribeJobData = TranscribeJobPayload

let queueInstance: Queue<TranscribeJobData> | null = null
let redisInstance: Redis | null = null

function getRedis(): Redis {
  if (redisInstance) return redisInstance
  redisInstance = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    lazyConnect: false,
  })
  return redisInstance
}

export function getTranscribeQueue(): Queue<TranscribeJobData> {
  if (queueInstance) return queueInstance
  queueInstance = new Queue<TranscribeJobData>(QUEUE_NAMES.transcribe, {
    connection: getRedis(),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: { count: 500, age: 3600 },
      removeOnFail: { count: 1000 },
    },
  })
  return queueInstance
}

export async function enqueueTranscribe(data: TranscribeJobData) {
  const queue = getTranscribeQueue()
  return await queue.add(QUEUE_JOBS.transcribe, data)
}

export async function closeQueueResources() {
  await queueInstance?.close()
  await redisInstance?.quit()
  queueInstance = null
  redisInstance = null
}
