import { MARK_MEDIA_UPLOAD_CONSTRAINTS } from '@repo/shared'
import { z } from 'zod'

/**
 * 将「标记对应的转写片段 + 可选注释」拼成英文生图提示，供口语学习场景使用。
 * 对模型与内容 policy 的约束写死在提示中，减少不当图概率（仍依赖上游安全过滤）。
 */
export function buildMarkExampleImagePrompt(
  markedText: string,
  annotationText: string | null | undefined,
): string {
  const m = markedText.trim().slice(0, 1500)
  const a = annotationText?.trim().slice(0, 500)
  let p = 'Educational illustration for English pronunciation and spoken English practice. '
  p += 'The scene should be clear, friendly, and appropriate for language learners. '
  p += 'Avoid graphic violence, sexual content, or hateful imagery. '
  p += 'Avoid dense text overlays; at most minimal English labels if helpful. '
  p += 'Learner marked transcript segment (spoken English context):\n'
  p += `"""${m}"""\n`
  if (a) {
    p += 'Optional note from learner or teacher:\n'
    p += `"""${a}"""\n`
  }
  p +=
    'Create one single coherent image that helps visualize the meaning or learning focus of this segment.'
  return p.slice(0, 3900)
}

const OpenAiImageResponseSchema = z.object({
  data: z
    .array(
      z.object({
        b64_json: z.string().optional(),
        url: z.string().url().optional(),
      }),
    )
    .min(1),
})

/**
 * 调用 OpenAI Images API（DALL·E 等）生成 PNG；需环境变量里配置有效 API Key（由调用方传入）。
 * 失败时抛普通 Error，由 service 层转为 TRPCError。
 */
export async function generateMarkExampleImageWithOpenAI(opts: {
  apiKey: string
  model: string
  prompt: string
}): Promise<{ buffer: Buffer; mimeType: 'image/png' }> {
  const res = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: opts.model,
      prompt: opts.prompt,
      n: 1,
      size: '1024x1024',
      response_format: 'b64_json',
    }),
  })

  const raw: unknown = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg =
      typeof raw === 'object' && raw !== null && 'error' in raw
        ? String((raw as { error?: { message?: string } }).error?.message ?? res.statusText)
        : res.statusText
    throw new Error(`OpenAI 图像生成失败：${msg}`)
  }

  const parsed = OpenAiImageResponseSchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error('OpenAI 返回结构无法解析')
  }
  const first = parsed.data.data[0]
  if (first?.b64_json) {
    const buffer = Buffer.from(first.b64_json, 'base64')
    if (buffer.length > MARK_MEDIA_UPLOAD_CONSTRAINTS.maxSizeBytes) {
      throw new Error('生成图超过单文件大小上限')
    }
    return { buffer, mimeType: 'image/png' }
  }
  if (first?.url) {
    const imgRes = await fetch(first.url)
    if (!imgRes.ok) {
      throw new Error('无法下载 OpenAI 返回的图片 URL')
    }
    const ab = await imgRes.arrayBuffer()
    const buffer = Buffer.from(ab)
    if (buffer.length > MARK_MEDIA_UPLOAD_CONSTRAINTS.maxSizeBytes) {
      throw new Error('生成图超过单文件大小上限')
    }
    return { buffer, mimeType: 'image/png' }
  }
  throw new Error('OpenAI 未返回可用的图片数据')
}
