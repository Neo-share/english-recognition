import type { AudioMimeType } from '@repo/shared'

/** 去重查询单条输入 */
export interface DedupCheckItem {
  contentSha256: string
  language: 'en-US'
  useWhisperWordTimestamps?: boolean
}

/**
 * 去重查询结果：
 * - miss：首次上传，需走完整上传流程
 * - succeeded：历史已有完成结果，直接展示
 * - inflight：相同文件正在处理中，关联该任务轮询
 */
export type DedupCheckResult =
  | { kind: 'miss' }
  | { kind: 'succeeded'; taskId: string; authToken: string; cachedTask: unknown }
  | { kind: 'inflight'; taskId: string; authToken: string }

/** 批量申请直传票据的单条输入 */
export interface UploadUrlRequestItem {
  mimeType: AudioMimeType
  sizeBytes: number
}

/** 直传票据：由后端签发的一次性上传凭证 */
export interface UploadTicket {
  uploadUrl: string
  objectKey: string
}

/** 创建识别任务的入参（与后端 schema 对齐） */
export interface CreateTaskParams {
  audioObjectKey: string
  language: 'en-US'
  mimeType: AudioMimeType
  sizeBytes: number
  contentSha256: string
  /** Whisper word_timestamps；上传 UI 默认关闭（整段转写更稳，需要更细词轴时再勾选） */
  useWhisperWordTimestamps?: boolean
}

/** 创建识别任务的返回 */
export interface TaskCreationResult {
  taskId: string
  /** 访客场景：guestSecret；登录场景：undefined（鉴权走 session cookie） */
  authToken?: string
  reused?: boolean
  /** 若后端已有任务快照（reused），可供写入客户端缓存以避免额外 fetch */
  cachedTask?: unknown
}

/**
 * 上传+识别流水线适配器。
 * 由调用方根据登录态注入不同实现，使组件与具体 API 解耦：
 * - 访客场景：使用 trpc.speech.guestXxx 系列 mutation
 * - 登录场景：使用 trpc.speech.xxx 系列 mutation
 */
export interface UploadTaskAdapter {
  /** 批量去重查询 */
  resolveDedup(items: DedupCheckItem[]): Promise<DedupCheckResult[]>
  /** 批量申请直传 URL */
  createUploadUrlBatch(items: UploadUrlRequestItem[]): Promise<UploadTicket[]>
  /** 创建识别任务 */
  createTask(params: CreateTaskParams): Promise<TaskCreationResult>
  /**
   * 可选：将已知任务快照预填入客户端查询缓存，避免额外 fetch。
   * 访客：utils.speech.guestGetTask.setData(...)
   * 登录：utils.speech.getTask.setData(...)
   */
  prefillTaskCache?: (taskId: string, authToken: string | undefined, task: unknown) => void
}

/** 上传流水线完成的单个任务描述（组件对外输出） */
export type CompletedTask = {
  taskId: string
  /** 访客场景为 guestSecret；登录场景为 undefined */
  authToken?: string
  fileName: string
}

/** 上传进度状态（用于 progressLabel 和进度 UI） */
export type UploadProgress =
  | { phase: 'fingerprint'; current: number; total: number }
  | { phase: 'upload'; current: number; total: number }
