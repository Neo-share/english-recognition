import { randomBytes } from 'node:crypto'
import { Prisma } from '@repo/db'
import type {
  ClaimGuestTaskInput,
  CreateMarkMediaUploadUrlInput,
  CreateUploadUrlInput,
  GenerateMarkExampleMediaInput,
  GuestCreateMarkMediaUploadUrlInput,
  GuestCreateTaskBatchInput,
  GuestCreateUploadUrlBatchInput,
  GuestResolveDedupBatchInput,
  GuestTaskGetInput,
  GuestTranscribeTaskCreateInput,
  PaginationInput,
  SaveTaskArtifactsInput,
  SaveTaskMarksInput,
  SaveTaskPhoneticsInput,
  SaveTaskTranscriptInput,
  TaskIdInput,
  TranscribeTaskCreateInput,
} from '@repo/shared'
import {
  GUEST_MARK_MEDIA_WEB_PATH,
  GUEST_TASK_AUDIO_WEB_PATH,
  OWNED_MARK_MEDIA_WEB_PATH,
  OWNED_TASK_AUDIO_WEB_PATH,
  parseSavedPhoneticsJson,
  parseTranscriptMarksJson,
  parseTranscriptSegmentsJson,
  parseTranscriptWordsJson,
} from '@repo/shared'
import { TRPCError } from '@trpc/server'
import { env } from '../../config/env'
import {
  buildMarkExampleImagePrompt,
  generateMarkExampleImageWithOpenAI,
} from '../../infra/openai-mark-example-image'
import { enqueueTranscribe } from '../../infra/queue'
import {
  buildGuestMarkMediaObjectKey,
  buildGuestObjectKey,
  buildObjectKey,
  buildOwnedMarkMediaObjectKey,
  getPublicUrl,
  saveLocalObject,
} from '../../infra/storage'
import type { Context } from '../../trpc/context'

type AuthedContext = Context & { user: NonNullable<Context['user']> }

/**
 * 匿名任务在浏览器中使用的同源音频地址（Next `/api/guest/task-audio/...` 反代到本机读盘）。
 * DB 中 `audioUrl` 仍为 OSS_PUBLIC_URL，本地开发常因跨域或未启 MinIO 导致 <audio>.play() 失败。
 */
function guestTaskBrowserPlaybackUrl(taskId: string, guestSecret: string): string {
  const base = env.AUTH_URL.replace(/\/$/, '')
  return `${base}${GUEST_TASK_AUDIO_WEB_PATH}/${encodeURIComponent(taskId)}?guestSecret=${encodeURIComponent(guestSecret)}`
}

/** 登录用户任务：浏览器使用同源代理 URL，避免下发 OSS_PUBLIC_URL（常见 localhost:9000 跨域导致 `<audio>` 失败） */
function ownedTaskBrowserPlaybackUrl(taskId: string): string {
  const base = env.AUTH_URL.replace(/\/$/, '')
  return `${base}${OWNED_TASK_AUDIO_WEB_PATH}/${encodeURIComponent(taskId)}`
}

function withOwnedPlaybackUrl<T extends { audioUrl: string | null }>(n: T, taskId: string): T {
  if (n.audioUrl == null) return n
  return { ...n, audioUrl: ownedTaskBrowserPlaybackUrl(taskId) }
}

function withGuestPlaybackUrl<T extends { audioUrl: string | null }>(
  n: T,
  taskId: string,
  guestSecret: string,
): T {
  if (n.audioUrl == null) return n
  return { ...n, audioUrl: guestTaskBrowserPlaybackUrl(taskId, guestSecret) }
}

function buildGuestDedupKey(
  contentSha256: string,
  language: string,
  referenceText: string | undefined,
  useWhisperWordTimestamps: boolean,
): string {
  const sha = contentSha256.toLowerCase()
  const ref = referenceText === undefined ? '' : referenceText.trim()
  const wt = useWhisperWordTimestamps ? '1' : '0'
  return `${sha}:${language}:${ref}:wt=${wt}`
}

function normalizedReferenceForDb(referenceText: string | undefined): string | null {
  if (referenceText === undefined) return null
  const t = referenceText.trim()
  return t.length ? t : null
}

/** 清空 ASR 结果、评分、用户保存的标记/转写修订/音标，回到待识别 */
function retranscribeResetFields(): Prisma.SpeechTaskUpdateInput {
  return {
    status: 'pending',
    transcript: null,
    transcriptWords: Prisma.DbNull,
    transcriptSegments: Prisma.DbNull,
    scoreAccuracy: null,
    scoreFluency: null,
    scorePronunc: null,
    provider: null,
    errorMessage: null,
    rawResponse: Prisma.DbNull,
    savedMarks: Prisma.DbNull,
    savedTranscriptText: null,
    savedTranscriptWords: Prisma.DbNull,
    savedPhonetics: Prisma.DbNull,
  }
}

function assertTaskRetranscribable(status: string): void {
  if (status === 'pending' || status === 'processing') {
    throw new TRPCError({
      code: 'CONFLICT',
      message: '识别进行中，请稍候再试',
    })
  }
}

/** 匿名去重命中 succeeded 时必须有非空词级时间轴，否则视为 miss 并重新识别 */
function guestSucceededRowHasTranscriptWords(row: { transcriptWords: unknown }): boolean {
  const words = parseTranscriptWordsJson(row.transcriptWords)
  return words != null && words.length > 0
}

/**
 * 生成上传"票据"。开发 MVP 阶段使用本地上传（走 /upload 路由），
 * 因此这里返回的不是预签名 OSS URL，而是内部上传地址。
 * 正式环境接入阿里云 OSS 时，此函数替换为 OSS presign。
 */
export async function createUploadUrl(ctx: AuthedContext, input: CreateUploadUrlInput) {
  const objectKey = buildObjectKey(ctx.user.id, input.mimeType)

  return {
    uploadUrl: `${env.AUTH_URL.replace(/\/$/, '')}/api/upload`,
    objectKey,
    method: 'POST' as const,
    headers: {
      'x-object-key': objectKey,
      'x-content-type': input.mimeType,
    },
    publicUrl: getPublicUrl(objectKey),
  }
}

const webBase = () => env.AUTH_URL.replace(/\/$/, '')

/**
 * 已登录：为某条转写任务的标记示例申请上传票据；文件经 `/api/upload` 落盘后，用 playbackUrl 在页面中展示。
 */
export async function createMarkMediaUploadUrl(
  ctx: AuthedContext,
  input: CreateMarkMediaUploadUrlInput,
) {
  const task = await ctx.prisma.speechTask.findFirst({
    where: { id: input.taskId, userId: ctx.user.id },
  })
  if (!task) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  }

  const objectKey = buildOwnedMarkMediaObjectKey(ctx.user.id, input.taskId, input.mimeType)
  const playbackUrl = `${webBase()}${OWNED_MARK_MEDIA_WEB_PATH}?objectKey=${encodeURIComponent(objectKey)}`

  return {
    uploadUrl: `${webBase()}/api/upload`,
    objectKey,
    method: 'POST' as const,
    headers: {
      'x-object-key': objectKey,
      'x-content-type': input.mimeType,
    },
    publicUrl: getPublicUrl(objectKey),
    playbackUrl,
  }
}

/** 匿名试用：标记示例媒体上传；须匹配 taskId + guestSecret */
export async function guestCreateMarkMediaUploadUrl(
  ctx: Context,
  input: GuestCreateMarkMediaUploadUrlInput,
) {
  const task = await ctx.prisma.speechTask.findFirst({
    where: { id: input.taskId, guestSecret: input.guestSecret },
  })
  if (!task) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  }

  const objectKey = buildGuestMarkMediaObjectKey(input.taskId, input.mimeType)
  const playbackUrl = `${webBase()}${GUEST_MARK_MEDIA_WEB_PATH}?taskId=${encodeURIComponent(input.taskId)}&guestSecret=${encodeURIComponent(input.guestSecret)}&objectKey=${encodeURIComponent(objectKey)}`

  return {
    uploadUrl: `${webBase()}/api/upload/guest`,
    objectKey,
    method: 'POST' as const,
    headers: {
      'x-object-key': objectKey,
      'x-content-type': input.mimeType,
    },
    publicUrl: getPublicUrl(objectKey),
    playbackUrl,
  }
}

/**
 * 根据标记文本调用外部大模型生成示例图（当前为 OpenAI Images），落地到与手动上传一致的存储路径。
 * 产品上前端暂不开放；需配置 OPENAI_API_KEY。视频生成预留，调用时返回明确错误。
 */
export async function generateMarkExampleMediaFromText(
  ctx: AuthedContext,
  input: GenerateMarkExampleMediaInput,
) {
  if (input.output === 'video') {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: '视频生成尚未接入，当前仅支持 output=image',
    })
  }

  const apiKey = env.OPENAI_API_KEY?.trim()
  if (!apiKey) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: '未配置 OPENAI_API_KEY，无法调用大模型生图',
    })
  }

  const task = await ctx.prisma.speechTask.findFirst({
    where: { id: input.taskId, userId: ctx.user.id },
  })
  if (!task) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  }

  const prompt = buildMarkExampleImagePrompt(input.markedText, input.annotationText ?? null)

  let buffer: Buffer
  let mimeType: 'image/png'
  try {
    const out = await generateMarkExampleImageWithOpenAI({
      apiKey,
      model: env.OPENAI_IMAGE_MODEL,
      prompt,
    })
    buffer = out.buffer
    mimeType = out.mimeType
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: msg,
    })
  }

  const objectKey = buildOwnedMarkMediaObjectKey(ctx.user.id, input.taskId, mimeType)
  await saveLocalObject(objectKey, buffer)

  return {
    kind: 'image' as const,
    objectKey,
    mimeType,
    playbackUrl: `${webBase()}${OWNED_MARK_MEDIA_WEB_PATH}?objectKey=${encodeURIComponent(objectKey)}`,
    publicUrl: getPublicUrl(objectKey),
  }
}

export async function createTask(ctx: AuthedContext, input: TranscribeTaskCreateInput) {
  const useWt = input.useWhisperWordTimestamps ?? false
  const task = await ctx.prisma.speechTask.create({
    data: {
      userId: ctx.user.id,
      audioObjectKey: input.audioObjectKey,
      audioUrl: getPublicUrl(input.audioObjectKey),
      language: input.language,
      referenceText: input.referenceText ?? null,
      mimeType: input.mimeType ?? null,
      sizeBytes: input.sizeBytes ?? null,
      status: 'pending',
    },
  })

  try {
    await enqueueTranscribe({ taskId: task.id, useWhisperWordTimestamps: useWt })
  } catch (err) {
    ctx.log.error({ err, taskId: task.id }, 'failed to enqueue transcribe job')
    // 失败不中断前端流程：worker 未启动时，允许手动触发/重试
  }

  return { taskId: task.id, status: task.status }
}

export async function getTask(ctx: AuthedContext, input: TaskIdInput) {
  const task = await ctx.prisma.speechTask.findFirst({
    where: { id: input.id, userId: ctx.user.id },
  })
  if (!task) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  return withOwnedPlaybackUrl(normalizeTask(task), task.id)
}

export async function guestCreateUploadUrl(_ctx: Context, input: CreateUploadUrlInput) {
  const objectKey = buildGuestObjectKey(input.mimeType)

  return {
    uploadUrl: `${env.AUTH_URL.replace(/\/$/, '')}/api/upload/guest`,
    objectKey,
    method: 'POST' as const,
    headers: {
      'x-object-key': objectKey,
      'x-content-type': input.mimeType,
    },
    publicUrl: getPublicUrl(objectKey),
  }
}

/** 匿名试用：一次返回多张上传票据，顺序与 items 一致（每项仍单独 multipart 上传） */
export async function guestCreateUploadUrlBatch(
  ctx: Context,
  input: GuestCreateUploadUrlBatchInput,
) {
  return Promise.all(input.items.map((item) => guestCreateUploadUrl(ctx, item)))
}

async function resolveGuestDuplicate(
  ctx: Context,
  input: {
    contentSha256: string
    language: string
    referenceText?: string
    useWhisperWordTimestamps: boolean
  },
) {
  const dedupKey = buildGuestDedupKey(
    input.contentSha256,
    input.language,
    input.referenceText,
    input.useWhisperWordTimestamps,
  )

  const succeededCandidates = await ctx.prisma.speechTask.findMany({
    where: { userId: null, guestDedupKey: dedupKey, status: 'succeeded' },
    orderBy: { updatedAt: 'desc' },
    take: 20,
  })
  for (const row of succeededCandidates) {
    if (row.guestSecret && guestSucceededRowHasTranscriptWords(row)) {
      return { kind: 'reuse' as const, row }
    }
  }

  const inflight = await ctx.prisma.speechTask.findFirst({
    where: {
      userId: null,
      guestDedupKey: dedupKey,
      status: { in: ['pending', 'processing'] },
    },
    orderBy: { createdAt: 'asc' },
  })
  if (inflight?.guestSecret) {
    return { kind: 'reuse' as const, row: inflight }
  }

  return { kind: 'miss' as const }
}

/** 匿名试用：提交前按文件指纹批量查询，命中则跳过上传 */
export async function guestResolveDedupBatch(ctx: Context, input: GuestResolveDedupBatchInput) {
  return Promise.all(
    input.items.map(async (item) => {
      const res = await resolveGuestDuplicate(ctx, item)
      if (res.kind === 'miss') return { kind: 'miss' as const }
      const { row } = res
      if (row.status === 'succeeded') {
        const secret = row.guestSecret
        if (!secret)
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Guest task missing secret',
          })
        return {
          kind: 'succeeded' as const,
          taskId: row.id,
          guestSecret: secret,
          task: withGuestPlaybackUrl(normalizeTask(row), row.id, secret),
        }
      }
      return {
        kind: 'inflight' as const,
        taskId: row.id,
        guestSecret: row.guestSecret,
      }
    }),
  )
}

/** 匿名试用：一次创建多条任务，顺序与 items 一致（适用于已全部上传成功的场景） */
export async function guestCreateTaskBatch(ctx: Context, input: GuestCreateTaskBatchInput) {
  const out: Awaited<ReturnType<typeof guestCreateTask>>[] = []
  for (const item of input.items) {
    out.push(await guestCreateTask(ctx, item))
  }
  return out
}

export async function guestCreateTask(ctx: Context, input: GuestTranscribeTaskCreateInput) {
  if (!input.audioObjectKey.startsWith('guest/')) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid audio object key' })
  }

  const useWt = input.useWhisperWordTimestamps ?? false
  const dup = await resolveGuestDuplicate(ctx, {
    contentSha256: input.contentSha256,
    language: input.language,
    referenceText: input.referenceText,
    useWhisperWordTimestamps: useWt,
  })
  if (dup.kind === 'reuse') {
    const { row } = dup
    if (row.status === 'succeeded') {
      const secret = row.guestSecret
      if (!secret)
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Guest task missing secret' })
      return {
        taskId: row.id,
        guestSecret: secret,
        status: row.status,
        reused: true,
        task: withGuestPlaybackUrl(normalizeTask(row), row.id, secret),
      }
    }
    return {
      taskId: row.id,
      guestSecret: row.guestSecret,
      status: row.status,
      reused: true,
    }
  }

  const guestSecret = randomBytes(24).toString('hex')
  const dedupKey = buildGuestDedupKey(
    input.contentSha256,
    input.language,
    input.referenceText,
    useWt,
  )

  const task = await ctx.prisma.speechTask.create({
    data: {
      guestSecret,
      audioObjectKey: input.audioObjectKey,
      audioUrl: getPublicUrl(input.audioObjectKey),
      language: input.language,
      referenceText: normalizedReferenceForDb(input.referenceText),
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes ?? null,
      status: 'pending',
      guestDedupKey: dedupKey,
    },
  })

  try {
    await enqueueTranscribe({ taskId: task.id, useWhisperWordTimestamps: useWt })
  } catch (err) {
    ctx.log.error({ err, taskId: task.id }, 'failed to enqueue transcribe job (guest)')
  }

  return { taskId: task.id, status: task.status, guestSecret, reused: false }
}

export async function guestGetTask(ctx: Context, input: GuestTaskGetInput) {
  const task = await ctx.prisma.speechTask.findFirst({
    where: { id: input.id, guestSecret: input.guestSecret },
  })
  if (!task) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  return withGuestPlaybackUrl(normalizeTask(task), task.id, input.guestSecret)
}

/** 登录用户：清空任务识别与用户保存内容，重新排队识别（Speak 页等） */
export async function retranscribeTask(ctx: AuthedContext, input: TaskIdInput) {
  const task = await ctx.prisma.speechTask.findFirst({
    where: { id: input.id, userId: ctx.user.id },
  })
  if (!task) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  assertTaskRetranscribable(task.status)

  await ctx.prisma.speechTask.update({
    where: { id: task.id },
    data: retranscribeResetFields(),
  })

  try {
    await enqueueTranscribe({ taskId: task.id, useWhisperWordTimestamps: false })
  } catch (err) {
    ctx.log.error({ err, taskId: task.id }, 'failed to enqueue transcribe job (retranscribe)')
  }

  return getTask(ctx, input)
}

/** 匿名/试用：凭 guestSecret 重置同一任务并重新入队（认领后仍可用同一 secret 调用） */
export async function guestRetranscribeTask(ctx: Context, input: GuestTaskGetInput) {
  const task = await ctx.prisma.speechTask.findFirst({
    where: { id: input.id, guestSecret: input.guestSecret },
  })
  if (!task) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  assertTaskRetranscribable(task.status)

  await ctx.prisma.speechTask.update({
    where: { id: task.id },
    data: retranscribeResetFields(),
  })

  try {
    await enqueueTranscribe({ taskId: task.id, useWhisperWordTimestamps: false })
  } catch (err) {
    ctx.log.error({ err, taskId: task.id }, 'failed to enqueue transcribe job (guest retranscribe)')
  }

  const updated = await ctx.prisma.speechTask.findFirst({ where: { id: task.id } })
  if (!updated)
    throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Task missing after update' })
  return withGuestPlaybackUrl(normalizeTask(updated), updated.id, input.guestSecret)
}

export async function listMyTasks(ctx: AuthedContext, input: PaginationInput) {
  const limit = input.limit ?? 20
  const tasks = await ctx.prisma.speechTask.findMany({
    where: { userId: ctx.user.id },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    cursor: input.cursor ? { id: input.cursor } : undefined,
    skip: input.cursor ? 1 : 0,
  })
  const nextCursor = tasks.length > limit ? (tasks.pop()?.id ?? null) : null
  return {
    items: tasks.map((t) => withOwnedPlaybackUrl(normalizeTask(t), t.id)),
    nextCursor,
  }
}

export async function saveTaskArtifacts(ctx: AuthedContext, input: SaveTaskArtifactsInput) {
  const n = await ctx.prisma.speechTask.updateMany({
    where: { id: input.id, userId: ctx.user.id },
    data: {
      savedMarks: input.marks as unknown as Prisma.InputJsonValue,
      savedTranscriptText: input.transcriptText,
      savedTranscriptWords: input.transcriptWords as unknown as Prisma.InputJsonValue,
      ...(input.phonetics !== undefined
        ? { savedPhonetics: input.phonetics as unknown as Prisma.InputJsonValue }
        : {}),
    },
  })
  if (n.count === 0) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  return getTask(ctx, { id: input.id })
}

export async function saveTaskMarks(ctx: AuthedContext, input: SaveTaskMarksInput) {
  const n = await ctx.prisma.speechTask.updateMany({
    where: { id: input.id, userId: ctx.user.id },
    data: {
      savedMarks: input.marks as unknown as Prisma.InputJsonValue,
      savedTranscriptText: input.transcriptText,
      ...(input.transcriptWords !== undefined
        ? { savedTranscriptWords: input.transcriptWords as unknown as Prisma.InputJsonValue }
        : {}),
    },
  })
  if (n.count === 0) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  return getTask(ctx, { id: input.id })
}

export async function saveTaskTranscript(ctx: AuthedContext, input: SaveTaskTranscriptInput) {
  const n = await ctx.prisma.speechTask.updateMany({
    where: { id: input.id, userId: ctx.user.id },
    data: {
      savedTranscriptText: input.transcriptText,
      ...(input.transcriptWords !== undefined
        ? { savedTranscriptWords: input.transcriptWords as unknown as Prisma.InputJsonValue }
        : {}),
    },
  })
  if (n.count === 0) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  return getTask(ctx, { id: input.id })
}

export async function saveTaskPhonetics(ctx: AuthedContext, input: SaveTaskPhoneticsInput) {
  const n = await ctx.prisma.speechTask.updateMany({
    where: { id: input.id, userId: ctx.user.id },
    data: {
      savedPhonetics: input.phonetics as unknown as Prisma.InputJsonValue,
      savedTranscriptText: input.transcriptText,
      ...(input.transcriptWords !== undefined
        ? { savedTranscriptWords: input.transcriptWords as unknown as Prisma.InputJsonValue }
        : {}),
    },
  })
  if (n.count === 0) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  return getTask(ctx, { id: input.id })
}

/**
 * 将仍为匿名的试用任务（guestSecret 匹配）绑定到当前登录用户，便于后续使用 saveTask*。
 * 已被他人认领时返回 FORBIDDEN。
 */
export async function claimGuestTask(ctx: AuthedContext, input: ClaimGuestTaskInput) {
  const row = await ctx.prisma.speechTask.findFirst({
    where: { id: input.id, guestSecret: input.guestSecret },
  })
  if (!row) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  if (row.userId != null) {
    if (row.userId !== ctx.user.id) {
      throw new TRPCError({ code: 'FORBIDDEN', message: '该任务已绑定其他账号' })
    }
    return getTask(ctx, { id: input.id })
  }
  const n = await ctx.prisma.speechTask.updateMany({
    where: { id: input.id, guestSecret: input.guestSecret, userId: null },
    data: { userId: ctx.user.id },
  })
  if (n.count === 0) throw new TRPCError({ code: 'NOT_FOUND', message: 'Task not found' })
  return getTask(ctx, { id: input.id })
}

type SpeechTaskRow = Awaited<
  ReturnType<typeof import('@repo/db').prisma.speechTask.findFirstOrThrow>
>

function normalizeTask(t: SpeechTaskRow) {
  const score =
    t.scoreAccuracy != null && t.scoreFluency != null && t.scorePronunc != null
      ? {
          accuracy: t.scoreAccuracy,
          fluency: t.scoreFluency,
          pronunciation: t.scorePronunc,
        }
      : null

  return {
    id: t.id,
    userId: t.userId,
    status: t.status,
    language: t.language as 'en-US' | 'en-GB',
    referenceText: t.referenceText,
    transcript: t.transcript,
    transcriptWords: parseTranscriptWordsJson(t.transcriptWords),
    transcriptSegments: parseTranscriptSegmentsJson(t.transcriptSegments),
    score,
    audioUrl: t.audioUrl,
    provider: t.provider,
    errorMessage: t.errorMessage,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    savedMarks: parseTranscriptMarksJson(t.savedMarks),
    savedTranscriptText: t.savedTranscriptText,
    savedTranscriptWords: parseTranscriptWordsJson(t.savedTranscriptWords),
    savedPhonetics: parseSavedPhoneticsJson(t.savedPhonetics),
  }
}
