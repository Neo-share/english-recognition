import { z } from 'zod'
import { GUEST_TRY_MAX_BATCH, MARK_MEDIA_UPLOAD_CONSTRAINTS } from '../constants'

export const LanguageSchema = z.enum(['en-US', 'en-GB'])
export type Language = z.infer<typeof LanguageSchema>

export const SpeechTaskStatusSchema = z.enum(['pending', 'processing', 'succeeded', 'failed'])
export type SpeechTaskStatus = z.infer<typeof SpeechTaskStatusSchema>

export const AudioMimeTypeSchema = z.enum([
  'audio/webm',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
])
export type AudioMimeType = z.infer<typeof AudioMimeTypeSchema>

export const CreateUploadUrlInputSchema = z.object({
  mimeType: AudioMimeTypeSchema,
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(50 * 1024 * 1024),
})
export type CreateUploadUrlInput = z.infer<typeof CreateUploadUrlInputSchema>

export const CreateUploadUrlOutputSchema = z.object({
  uploadUrl: z.string().url(),
  objectKey: z.string().min(1),
  method: z.enum(['PUT', 'POST']),
  headers: z.record(z.string()).default({}),
  publicUrl: z.string().url().optional(),
})
export type CreateUploadUrlOutput = z.infer<typeof CreateUploadUrlOutputSchema>

/** 标记卡片示例图/视频上传（multipart 直传后 playbackUrl 同源代理读取） */
export const MarkMediaMimeTypeSchema = z.enum([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
])
export type MarkMediaMimeType = z.infer<typeof MarkMediaMimeTypeSchema>

export const CreateMarkMediaUploadUrlInputSchema = z.object({
  taskId: z.string().min(1),
  mimeType: MarkMediaMimeTypeSchema,
  sizeBytes: z.number().int().positive().max(MARK_MEDIA_UPLOAD_CONSTRAINTS.maxSizeBytes),
})
export type CreateMarkMediaUploadUrlInput = z.infer<typeof CreateMarkMediaUploadUrlInputSchema>

export const GuestCreateMarkMediaUploadUrlInputSchema = z.object({
  taskId: z.string().min(1),
  guestSecret: z.string().min(16),
  mimeType: MarkMediaMimeTypeSchema,
  sizeBytes: z.number().int().positive().max(MARK_MEDIA_UPLOAD_CONSTRAINTS.maxSizeBytes),
})
export type GuestCreateMarkMediaUploadUrlInput = z.infer<
  typeof GuestCreateMarkMediaUploadUrlInputSchema
>

export const CreateMarkMediaUploadUrlOutputSchema = CreateUploadUrlOutputSchema.extend({
  /** 上传完成后在 img / video 中使用的同源地址（含 objectKey 或 task+secret 查询参数） */
  playbackUrl: z.string().min(1),
})
export type CreateMarkMediaUploadUrlOutput = z.infer<typeof CreateMarkMediaUploadUrlOutputSchema>

/**
 * 根据标记对应的转写片段（及可选注释）调用外部大模型生成示例图/视频。
 * 仅供后端 tRPC / 脚本调用；产品上前端暂不开放入口。
 */
export const GenerateMarkExampleMediaInputSchema = z.object({
  taskId: z.string().min(1),
  /** 标记覆盖的转写文本（或你希望用来构图的短语） */
  markedText: z.string().min(1).max(8000),
  /** 标记注释中的说明，可为空 */
  annotationText: z.union([z.string().max(4000), z.null()]).optional(),
  /** 当前仅实现 image；video 预留 */
  output: z.enum(['image', 'video']),
})
export type GenerateMarkExampleMediaInput = z.infer<typeof GenerateMarkExampleMediaInputSchema>

export const GenerateMarkExampleMediaOutputSchema = z.object({
  kind: z.enum(['image', 'video']),
  objectKey: z.string().min(1),
  mimeType: z.string().min(1),
  /** 与手动上传标记媒体一致：同源代理播放地址 */
  playbackUrl: z.string().min(1),
  publicUrl: z.string().url().optional(),
})
export type GenerateMarkExampleMediaOutput = z.infer<typeof GenerateMarkExampleMediaOutputSchema>

/** 匿名试用：一次申请多张上传票据（每项仍对应一次 multipart 直传） */
export const GuestCreateUploadUrlBatchInputSchema = z.object({
  items: z.array(CreateUploadUrlInputSchema).min(1).max(GUEST_TRY_MAX_BATCH),
})
export type GuestCreateUploadUrlBatchInput = z.infer<typeof GuestCreateUploadUrlBatchInputSchema>

export const GuestCreateUploadUrlBatchOutputSchema = z.array(CreateUploadUrlOutputSchema)
export type GuestCreateUploadUrlBatchOutput = z.infer<typeof GuestCreateUploadUrlBatchOutputSchema>

/** 前端对文件二进制计算的 SHA-256（十六进制，大小写不敏感，解析后统一小写） */
export const ContentSha256HexSchema = z
  .string()
  .length(64)
  .regex(/^[a-f0-9]+$/i, '须为 64 位十六进制 SHA-256')
  .transform((s) => s.toLowerCase())
export type ContentSha256Hex = z.infer<typeof ContentSha256HexSchema>

export const TranscribeTaskCreateSchema = z.object({
  audioObjectKey: z.string().min(1),
  language: LanguageSchema.default('en-US'),
  referenceText: z.string().max(2000).optional(),
  /** Whisper：true＝请求上游 word_timestamps（词时间更准，整段转写可能变差）；默认 false */
  useWhisperWordTimestamps: z.boolean().optional().default(false),
  /** 写入库供 worker 选择解码；匿名试用必须传 */
  mimeType: AudioMimeTypeSchema.optional(),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(50 * 1024 * 1024)
    .optional(),
})
export type TranscribeTaskCreateInput = z.infer<typeof TranscribeTaskCreateSchema>

/** 匿名上传创建任务：必须带 mimeType，便于 worker 读取音频；须带 contentSha256 供去重 */
export const GuestTranscribeTaskCreateSchema = TranscribeTaskCreateSchema.extend({
  mimeType: AudioMimeTypeSchema,
  contentSha256: ContentSha256HexSchema,
})
export type GuestTranscribeTaskCreateInput = z.infer<typeof GuestTranscribeTaskCreateSchema>

/** 匿名试用：在全部文件上传成功后，可一次创建多条识别任务（顺序与 items 一致） */
export const GuestCreateTaskBatchInputSchema = z.object({
  items: z.array(GuestTranscribeTaskCreateSchema).min(1).max(GUEST_TRY_MAX_BATCH),
})
export type GuestCreateTaskBatchInput = z.infer<typeof GuestCreateTaskBatchInputSchema>

export const SpeechScoreSchema = z.object({
  accuracy: z.number().min(0).max(100),
  fluency: z.number().min(0).max(100),
  pronunciation: z.number().min(0).max(100),
})
export type SpeechScore = z.infer<typeof SpeechScoreSchema>

export const TranscriptWordSchema = z.object({
  word: z.string(),
  start: z.number(),
  end: z.number(),
})
export type TranscriptWord = z.infer<typeof TranscriptWordSchema>

export const TranscriptWordsSchema = z.array(TranscriptWordSchema)

/**
 * Whisper 语块级时间轴（与上游 `segments[]` 对齐后写入 DB/API）。
 * `words` 可选：若上游提供 segment 内词级时间戳则一并保留。
 */
export const TranscriptSegmentSchema = z.object({
  start: z.number(),
  end: z.number(),
  text: z.string(),
  words: TranscriptWordsSchema.optional(),
})
export type TranscriptSegment = z.infer<typeof TranscriptSegmentSchema>

export const TranscriptSegmentsSchema = z.array(TranscriptSegmentSchema)

/** 将 DB / ASR 原始 JSON 规范为词级时间轴；非法结构或未设置返回 null */
export function parseTranscriptWordsJson(value: unknown): TranscriptWord[] | null {
  if (value == null) return null
  const r = TranscriptWordsSchema.safeParse(value)
  return r.success ? r.data : null
}

/** 将 DB 中语块 JSON 规范为 TranscriptSegment[]；非法结构或未设置返回 null */
export function parseTranscriptSegmentsJson(value: unknown): TranscriptSegment[] | null {
  if (value == null) return null
  const r = TranscriptSegmentsSchema.safeParse(value)
  return r.success ? r.data : null
}

/** ASR 输出主体；完整任务类型见下方与 `saved*` 合并后的 {@link TranscribeTaskSchema} */
const TranscribeTaskCoreSchema = z.object({
  id: z.string(),
  userId: z.string().nullable(),
  status: SpeechTaskStatusSchema,
  language: LanguageSchema,
  referenceText: z.string().nullable(),
  transcript: z.string().nullable(),
  transcriptWords: TranscriptWordsSchema.nullable().optional(),
  /** Whisper 语块级时间轴；非 Whisper 或未持久化时为 null */
  transcriptSegments: TranscriptSegmentsSchema.nullable().optional(),
  score: SpeechScoreSchema.nullable(),
  audioUrl: z.string().url().nullable(),
  provider: z.string().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
})

export const GuestCreateTaskOutputSchema = z.object({
  taskId: z.string(),
  status: SpeechTaskStatusSchema,
  guestSecret: z.string(),
  /** 命中历史 guest 任务（同指纹且已成功或仍在处理）时为 true */
  reused: z.boolean(),
  /** 复用已成功任务时与 guestGetTask 结构一致，便于前端直出结果 */
  task: z.lazy(() => TranscribeTaskSchema).optional(),
})
export type GuestCreateTaskOutput = z.infer<typeof GuestCreateTaskOutputSchema>

export const GuestCreateTaskBatchItemOutputSchema = GuestCreateTaskOutputSchema
export type GuestCreateTaskBatchItemOutput = z.infer<typeof GuestCreateTaskBatchItemOutputSchema>

export const GuestCreateTaskBatchOutputSchema = z.array(GuestCreateTaskBatchItemOutputSchema)
export type GuestCreateTaskBatchOutput = z.infer<typeof GuestCreateTaskBatchOutputSchema>

export const TaskIdInputSchema = z.object({
  id: z.string().min(1),
})
export type TaskIdInput = z.infer<typeof TaskIdInputSchema>

export const GuestTaskGetInputSchema = z.object({
  id: z.string().min(1),
  guestSecret: z.string().min(16),
})
export type GuestTaskGetInput = z.infer<typeof GuestTaskGetInputSchema>

/** 匿名试用：提交前批量查询是否已有相同音频指纹的任务，用于跳过上传 */
export const GuestResolveDedupItemInputSchema = z.object({
  contentSha256: ContentSha256HexSchema,
  language: LanguageSchema,
  referenceText: z.string().max(2000).optional(),
  /** 须与创建任务时一致，否则去重键不同 */
  useWhisperWordTimestamps: z.boolean().optional().default(false),
})
export type GuestResolveDedupItemInput = z.infer<typeof GuestResolveDedupItemInputSchema>

export const GuestResolveDedupBatchInputSchema = z.object({
  items: z.array(GuestResolveDedupItemInputSchema).min(1).max(GUEST_TRY_MAX_BATCH),
})
export type GuestResolveDedupBatchInput = z.infer<typeof GuestResolveDedupBatchInputSchema>

export const GuestDedupResolveItemOutputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('miss') }),
  z.object({
    kind: z.literal('succeeded'),
    taskId: z.string(),
    guestSecret: z.string(),
    task: z.lazy(() => TranscribeTaskSchema),
  }),
  z.object({
    kind: z.literal('inflight'),
    taskId: z.string(),
    guestSecret: z.string(),
  }),
])
export type GuestDedupResolveItemOutput = z.infer<typeof GuestDedupResolveItemOutputSchema>

export const GuestResolveDedupBatchOutputSchema = z.array(GuestDedupResolveItemOutputSchema)
export type GuestResolveDedupBatchOutput = z.infer<typeof GuestResolveDedupBatchOutputSchema>

/**
 * 客户端转写标记来源：
 * - auto_sentence / time_window / manual_range：既有语义；
 * - auto_segment：语块模式「语块标记 / 上一语块标记」等（持久化仍以词下标 + startSec/endSec 为准，不存 segmentIndex）。
 */
export const TranscriptMarkSourceSchema = z.enum([
  'auto_sentence',
  'time_window',
  'manual_range',
  'auto_segment',
])
export type TranscriptMarkSource = z.infer<typeof TranscriptMarkSourceSchema>

/** 播放器「标记」时可附带时间上下文，便于回放或后端同步 */
export const TranscriptMarkTimeWindowContextSchema = z
  .object({
    centerSec: z.number(),
    halfWindowSec: z.number().positive(),
    /**
     * true：仅左闭区间 [centerSec − halfWindowSec, centerSec]（锚点时刻之前的若干秒）；
     * 未设置或为 false 且未设置 forwardOnly：对称窗 [centerSec − halfWindowSec, centerSec + halfWindowSec]。
     */
    backwardOnly: z.boolean().optional(),
    /**
     * true：仅 [centerSec, centerSec + halfWindowSec]（沿时间轴向「未来」若干秒）；与 backwardOnly 互斥。
     * 「向前标记」产品语义为向过去取窗，应使用 backwardOnly，勿与此字段混用。
     */
    forwardOnly: z.boolean().optional(),
  })
  .refine((v) => !(v.backwardOnly && v.forwardOnly), {
    message: 'timeWindow 不可同时设置 backwardOnly 与 forwardOnly',
  })
export type TranscriptMarkTimeWindowContext = z.infer<typeof TranscriptMarkTimeWindowContextSchema>

/** 标记注释中附带的示例资源（外链图片或视频，由用户粘贴 http(s) URL） */
export const TranscriptMarkMediaExampleSchema = z.object({
  kind: z.enum(['image', 'video']),
  url: z.string().min(1).max(2048),
})
export type TranscriptMarkMediaExample = z.infer<typeof TranscriptMarkMediaExampleSchema>

/**
 * 用户主动添加注释后的载体：新建标记时 annotation 为 null；
 * 用户选择「添加注释」后为模板 `{ text: null }`，输入正文后为 `{ text: string }`。
 * 可选 `examples`：示例图片/视频列表（与注释共用同一 annotation 对象）。
 */
export const TranscriptMarkAnnotationSchema = z.object({
  text: z.union([z.string(), z.null()]),
  examples: z.array(TranscriptMarkMediaExampleSchema).max(20).optional(),
})
export type TranscriptMarkAnnotation = z.infer<typeof TranscriptMarkAnnotationSchema>

/** 前端展示前校验：仅允许 http(s)，避免 javascript: 等异常协议 */
export function isTranscriptMarkMediaUrlAllowed(url: string): boolean {
  try {
    const u = new URL(url.trim())
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

/** 是否可作为 img/video 的 src（外链 http(s) 或本应用 mark-media 同源代理 URL） */
export function isTranscriptMarkMediaRenderableUrl(url: string): boolean {
  const t = url.trim()
  if (t.startsWith('/api/speech/mark-media') || t.startsWith('/api/guest/mark-media')) {
    return true
  }
  return isTranscriptMarkMediaUrlAllowed(t)
}

/** 将 DB / 遗留 JSON（含旧版 annotation 为 string）规范为 null | TranscriptMarkAnnotation */
export function normalizeTranscriptMarkAnnotationJson(v: unknown): TranscriptMarkAnnotation | null {
  if (v == null) return null
  if (typeof v === 'string') {
    if (v === '') return null
    return { text: v }
  }
  if (typeof v === 'object' && v !== null && 'text' in v) {
    const o = v as { text?: unknown; examples?: unknown }
    const t = o.text
    const text: string | null = typeof t === 'string' ? t : null

    let examples: TranscriptMarkMediaExample[] | undefined
    if (Array.isArray(o.examples)) {
      const parsed: TranscriptMarkMediaExample[] = []
      for (const item of o.examples) {
        const r = TranscriptMarkMediaExampleSchema.safeParse(item)
        if (r.success) parsed.push(r.data)
      }
      if (parsed.length > 0) examples = parsed
    }

    if (text == null && !examples) return { text: null }
    return examples ? { text, examples } : { text }
  }
  return null
}

/**
 * 标记级音标（逐词 IPA）：键为词下标的十进制字符串，与 SavedPhoneticsSnapshot 键风格一致。
 */
export const TranscriptMarkPhoneticsSchema = z.record(z.string(), z.string())
export type TranscriptMarkPhonetics = z.infer<typeof TranscriptMarkPhoneticsSchema>

/**
 * 单次用户标记（试用页本地状态或后续持久化）。
 * wordIndices：该标记包含的词下标（升序、去重）；旧版时间窗选取可能不连续，故不用单一闭区间表示。
 * startSec/endSec：标记在音频时间轴上的外包络（见 transcriptMarkTimeRangeFromWordIndices），必填；剪音频预留。
 */
export const TranscriptMarkSchema = z.object({
  id: z.string().min(1),
  wordIndices: z.array(z.number().int().min(0)).min(1),
  source: TranscriptMarkSourceSchema,
  /** 标记覆盖词在全局词轴上的时间外包络 [startSec, endSec]（秒） */
  startSec: z.number(),
  endSec: z.number(),
  timeWindow: TranscriptMarkTimeWindowContextSchema.optional(),
  /** 逐词 IPA；键为词下标字符串 */
  phonetics: TranscriptMarkPhoneticsSchema.optional(),
  /** null＝未添加注释；非 null 为模板对象，text 可为 null（未输入正文） */
  annotation: z.preprocess(
    normalizeTranscriptMarkAnnotationJson,
    z.union([z.null(), TranscriptMarkAnnotationSchema]),
  ),
  /** 预留：导出模板参数、缓存的生成结果等 */
  metadata: z.record(z.string(), z.unknown()).optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type TranscriptMark = z.infer<typeof TranscriptMarkSchema>

export const TranscriptMarksSchema = z.array(TranscriptMarkSchema)

/** 将 DB / 原始 JSON 规范为 TranscriptMark[]；非法结构返回 null */
export function parseTranscriptMarksJson(value: unknown): TranscriptMark[] | null {
  if (value == null) return null
  const r = TranscriptMarksSchema.safeParse(value)
  return r.success ? r.data : null
}

/** 与试用页音标状态对齐，键为词下标的十进制字符串（JSON 对象键） */
export const SavedPhoneticsSnapshotSchema = z.object({
  wordPhonetics: z.record(z.string(), z.string()).default({}),
  ipaGlobalVisible: z.boolean().default(true),
  ipaHiddenByWord: z.record(z.string(), z.boolean()).default({}),
})
export type SavedPhoneticsSnapshot = z.infer<typeof SavedPhoneticsSnapshotSchema>

/** DB Json → 音标快照；非法返回 null */
export function parseSavedPhoneticsJson(value: unknown): SavedPhoneticsSnapshot | null {
  if (value == null) return null
  const r = SavedPhoneticsSnapshotSchema.safeParse(value)
  return r.success ? r.data : null
}

const TranscribeTaskSavedFieldsSchema = z.object({
  /** 用户保存的标记 */
  savedMarks: TranscriptMarksSchema.nullable().optional(),
  savedTranscriptText: z.string().nullable().optional(),
  savedTranscriptWords: TranscriptWordsSchema.nullable().optional(),
  savedPhonetics: SavedPhoneticsSnapshotSchema.nullable().optional(),
})

/**
 * 任务完整展示：ASR 结果 + 用户落库的标记/转写（getTask / listMyTasks / guestGetTask 均经此形状归一化）
 */
export const TranscribeTaskSchema = TranscribeTaskCoreSchema.merge(TranscribeTaskSavedFieldsSchema)
export type TranscribeTask = z.infer<typeof TranscribeTaskSchema>

/** 仅保存标记（各条 annotation 为 null 或 { text }）；须同时写入当前转写正文/词轴，与标记词下标对齐 */
export const SaveTaskMarksInputSchema = z.object({
  id: z.string().min(1),
  marks: TranscriptMarksSchema,
  transcriptText: z.string().max(500_000),
  /** 不传则保留已存词轴；通常与标记一并提交当前词轴 */
  transcriptWords: TranscriptWordsSchema.optional(),
})
export type SaveTaskMarksInput = z.infer<typeof SaveTaskMarksInputSchema>

/** 仅保存转写文本与可选词轴 */
export const SaveTaskTranscriptInputSchema = z.object({
  id: z.string().min(1),
  transcriptText: z.string().max(500_000),
  /** 不传则仅更新正文，保留已存词轴；传空数组可清空词轴 */
  transcriptWords: TranscriptWordsSchema.optional(),
})
export type SaveTaskTranscriptInput = z.infer<typeof SaveTaskTranscriptInputSchema>

/** 一次落库：标记 + 转写 + 词轴 + 可选音标 */
export const SaveTaskArtifactsInputSchema = z.object({
  id: z.string().min(1),
  marks: TranscriptMarksSchema,
  transcriptText: z.string().max(500_000),
  transcriptWords: TranscriptWordsSchema,
  phonetics: SavedPhoneticsSnapshotSchema.optional(),
})
export type SaveTaskArtifactsInput = z.infer<typeof SaveTaskArtifactsInputSchema>

/** 仅保存音标快照；须同时写入当前转写正文/词轴，与音标词下标对齐 */
export const SaveTaskPhoneticsInputSchema = z.object({
  id: z.string().min(1),
  phonetics: SavedPhoneticsSnapshotSchema,
  transcriptText: z.string().max(500_000),
  transcriptWords: TranscriptWordsSchema.optional(),
})
export type SaveTaskPhoneticsInput = z.infer<typeof SaveTaskPhoneticsInputSchema>

/** 登录用户将匿名试用任务（guestSecret 匹配且尚未绑定）认领到当前账号，之后使用 saveTask* 持久化 */
export const ClaimGuestTaskInputSchema = z.object({
  id: z.string().min(1),
  guestSecret: z.string().min(16),
})
export type ClaimGuestTaskInput = z.infer<typeof ClaimGuestTaskInputSchema>

/** 词下标去重升序，写入 TranscriptMark 前调用 */
export function normalizeTranscriptMarkWordIndices(indices: number[]): number[] {
  return [...new Set(indices)].sort((a, b) => a - b)
}

/**
 * 由标记所含词在词轴上的 start/end 计算外包络时间；任一词缺失或非法则返回 null。
 */
export function transcriptMarkTimeRangeFromWordIndices(
  words: Pick<TranscriptWord, 'start' | 'end'>[],
  wordIndices: number[],
): { startSec: number; endSec: number } | null {
  const norm = normalizeTranscriptMarkWordIndices(wordIndices)
  if (norm.length === 0) return null
  let startSec = Number.POSITIVE_INFINITY
  let endSec = Number.NEGATIVE_INFINITY
  for (const i of norm) {
    const w = words[i]
    if (!w || !Number.isFinite(w.start) || !Number.isFinite(w.end)) return null
    startSec = Math.min(startSec, w.start)
    endSec = Math.max(endSec, w.end)
  }
  if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec < startSec) return null
  return { startSec, endSec }
}

/** 为缺省或需重算的标记写入 startSec/endSec（词轴须与 wordIndices 对齐） */
export function hydrateTranscriptMarkTimes(
  words: Pick<TranscriptWord, 'start' | 'end'>[],
  mark: TranscriptMark,
): TranscriptMark | null {
  const tr = transcriptMarkTimeRangeFromWordIndices(words, mark.wordIndices)
  if (!tr) return null
  return { ...mark, startSec: tr.startSec, endSec: tr.endSec }
}

export function hydrateTranscriptMarksArray(
  words: Pick<TranscriptWord, 'start' | 'end'>[] | null | undefined,
  marks: TranscriptMark[],
): TranscriptMark[] {
  if (!words?.length) return marks
  const out: TranscriptMark[] = []
  for (const m of marks) {
    const h = hydrateTranscriptMarkTimes(words, m)
    if (h) out.push(h)
  }
  return out
}

/** 两条标记的词下标集合是否有交集（用于重叠禁止） */
export function markWordIndexSetsOverlap(a: number[], b: number[]): boolean {
  const setA = new Set(normalizeTranscriptMarkWordIndices(a))
  for (const x of normalizeTranscriptMarkWordIndices(b)) {
    if (setA.has(x)) return true
  }
  return false
}

/** 新词集合是否与已有任一标记重叠（可排除某条，用于同范围更新音标） */
export function newMarkOverlapsExistingExcept(
  existing: TranscriptMark[],
  wordIndices: number[],
  exceptMarkId: string | null,
): boolean {
  for (const m of existing) {
    if (exceptMarkId !== null && m.id === exceptMarkId) continue
    if (markWordIndexSetsOverlap(m.wordIndices, wordIndices)) return true
  }
  return false
}

/** 新词集合是否与已有任一标记重叠 */
export function newMarkOverlapsExisting(
  existing: TranscriptMark[],
  wordIndices: number[],
): boolean {
  return newMarkOverlapsExistingExcept(existing, wordIndices, null)
}

/** 两段词下标集合是否完全相同（升序比较） */
export function wordIndexSetsEqual(a: number[], b: number[]): boolean {
  const aa = normalizeTranscriptMarkWordIndices(a)
  const bb = normalizeTranscriptMarkWordIndices(b)
  if (aa.length !== bb.length) return false
  return aa.every((v, i) => v === bb[i])
}

/**
 * 从所有标记的 `phonetics` 字段聚合「词下标 → IPA」；同一词多标记时 **updatedAt 较大** 的覆盖较小者。
 */
export function aggregatePhoneticsByWordIndexFromMarks(
  marks: TranscriptMark[],
): Record<number, string> {
  type Row = { idx: number; ipa: string; updatedAt: number }
  const rows: Row[] = []
  for (const m of marks) {
    if (!m.phonetics) continue
    for (const [ks, v] of Object.entries(m.phonetics)) {
      const idx = Number.parseInt(ks, 10)
      if (!Number.isFinite(idx)) continue
      const ipa = typeof v === 'string' ? v.trim() : ''
      if (!ipa) continue
      rows.push({ idx, ipa, updatedAt: m.updatedAt })
    }
  }
  rows.sort((a, b) => a.updatedAt - b.updatedAt)
  const out: Record<number, string> = {}
  for (const r of rows) out[r.idx] = r.ipa
  return out
}

/** 多条标记并集 → 用于转写下划线高亮 */
export function unionSortedWordIndicesFromMarks(marks: TranscriptMark[]): number[] {
  const set = new Set<number>()
  for (const m of marks) {
    for (const i of m.wordIndices) set.add(i)
  }
  return [...set].sort((a, b) => a - b)
}

/** 根据标记取词拼接纯文本（导出/预览） */
export function transcriptPlainTextForMark(
  words: Pick<TranscriptWord, 'word'>[],
  mark: TranscriptMark,
): string {
  const sorted = [...mark.wordIndices].sort((a, b) => a - b)
  const parts: string[] = []
  for (const i of sorted) {
    const w = words[i]?.word
    if (w != null && w !== '') parts.push(w)
  }
  return parts.join(' ')
}
