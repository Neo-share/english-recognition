import {
  ClaimGuestTaskInputSchema,
  CreateMarkMediaUploadUrlInputSchema,
  CreateUploadUrlInputSchema,
  GenerateMarkExampleMediaInputSchema,
  GuestCreateMarkMediaUploadUrlInputSchema,
  GuestCreateTaskBatchInputSchema,
  GuestCreateUploadUrlBatchInputSchema,
  GuestResolveDedupBatchInputSchema,
  GuestTaskGetInputSchema,
  GuestTranscribeTaskCreateSchema,
  PaginationInputSchema,
  SaveTaskArtifactsInputSchema,
  SaveTaskMarksInputSchema,
  SaveTaskPhoneticsInputSchema,
  SaveTaskTranscriptInputSchema,
  TaskIdInputSchema,
  TranscribeTaskCreateSchema,
} from '@repo/shared'
import { protectedProcedure, publicProcedure, router } from '../../trpc/trpc'
import * as speechService from './speech.service'

export const speechRouter = router({
  createUploadUrl: protectedProcedure
    .input(CreateUploadUrlInputSchema)
    .mutation(({ ctx, input }) => speechService.createUploadUrl(ctx, input)),

  /** 已登录：标记示例图/视频上传票据 */
  createMarkMediaUploadUrl: protectedProcedure
    .input(CreateMarkMediaUploadUrlInputSchema)
    .mutation(({ ctx, input }) => speechService.createMarkMediaUploadUrl(ctx, input)),

  /**
   * 据标记转写片段 + 可选注释调用大模型生成示例图（OpenAI Images），写入与手动上传相同的对象存储；返回 playbackUrl。
   * 产品上前端暂不开放本接口；需配置 OPENAI_API_KEY；`output: video` 尚未实现。
   */
  generateMarkExampleMediaFromText: protectedProcedure
    .input(GenerateMarkExampleMediaInputSchema)
    .mutation(({ ctx, input }) => speechService.generateMarkExampleMediaFromText(ctx, input)),

  createTask: protectedProcedure
    .input(TranscribeTaskCreateSchema)
    .mutation(({ ctx, input }) => speechService.createTask(ctx, input)),

  getTask: protectedProcedure
    .input(TaskIdInputSchema)
    .query(({ ctx, input }) => speechService.getTask(ctx, input)),

  listMyTasks: protectedProcedure
    .input(PaginationInputSchema)
    .query(({ ctx, input }) => speechService.listMyTasks(ctx, input)),

  /** 登录用户：标记（含 annotation）+ 转写 + 词轴一次落库 */
  saveTaskArtifacts: protectedProcedure
    .input(SaveTaskArtifactsInputSchema)
    .mutation(({ ctx, input }) => speechService.saveTaskArtifacts(ctx, input)),

  /** 登录用户：仅保存标记（各条 annotation 随 marks JSON） */
  saveTaskMarks: protectedProcedure
    .input(SaveTaskMarksInputSchema)
    .mutation(({ ctx, input }) => speechService.saveTaskMarks(ctx, input)),

  /** 登录用户：仅保存转写正文 / 词轴 */
  saveTaskTranscript: protectedProcedure
    .input(SaveTaskTranscriptInputSchema)
    .mutation(({ ctx, input }) => speechService.saveTaskTranscript(ctx, input)),

  /** 登录用户：仅保存音标快照（逐词 IPA、显隐） */
  saveTaskPhonetics: protectedProcedure
    .input(SaveTaskPhoneticsInputSchema)
    .mutation(({ ctx, input }) => speechService.saveTaskPhonetics(ctx, input)),

  /** 登录用户：认领匿名试用任务后再用 saveTask* 持久化（匿名不可直接写库） */
  claimGuestTask: protectedProcedure
    .input(ClaimGuestTaskInputSchema)
    .mutation(({ ctx, input }) => speechService.claimGuestTask(ctx, input)),

  /** 免登录试用 */
  guestCreateUploadUrl: publicProcedure
    .input(CreateUploadUrlInputSchema)
    .mutation(({ ctx, input }) => speechService.guestCreateUploadUrl(ctx, input)),

  /** 匿名试用：标记示例图/视频上传票据 */
  guestCreateMarkMediaUploadUrl: publicProcedure
    .input(GuestCreateMarkMediaUploadUrlInputSchema)
    .mutation(({ ctx, input }) => speechService.guestCreateMarkMediaUploadUrl(ctx, input)),

  guestCreateUploadUrlBatch: publicProcedure
    .input(GuestCreateUploadUrlBatchInputSchema)
    .mutation(({ ctx, input }) => speechService.guestCreateUploadUrlBatch(ctx, input)),

  /** 匿名试用：按 SHA-256+语言+参考文本批量查是否已有任务，命中 succeeded 可跳过上传 */
  guestResolveDedupBatch: publicProcedure
    .input(GuestResolveDedupBatchInputSchema)
    .mutation(({ ctx, input }) => speechService.guestResolveDedupBatch(ctx, input)),

  guestCreateTask: publicProcedure
    .input(GuestTranscribeTaskCreateSchema)
    .mutation(({ ctx, input }) => speechService.guestCreateTask(ctx, input)),

  guestCreateTaskBatch: publicProcedure
    .input(GuestCreateTaskBatchInputSchema)
    .mutation(({ ctx, input }) => speechService.guestCreateTaskBatch(ctx, input)),

  guestGetTask: publicProcedure
    .input(GuestTaskGetInputSchema)
    .query(({ ctx, input }) => speechService.guestGetTask(ctx, input)),

  /** 登录用户：清空识别与用户保存内容后重新排队 ASR */
  retranscribeTask: protectedProcedure
    .input(TaskIdInputSchema)
    .mutation(({ ctx, input }) => speechService.retranscribeTask(ctx, input)),

  /** 试用/匿名：凭 guestSecret 重置并重新识别（与 guestGetTask 同一校验） */
  guestRetranscribeTask: publicProcedure
    .input(GuestTaskGetInputSchema)
    .mutation(({ ctx, input }) => speechService.guestRetranscribeTask(ctx, input)),
})
