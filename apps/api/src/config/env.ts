import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from 'dotenv'
import { z } from 'zod'

/**
 * 开发时从仓库根 `.env` 注入变量，且 override: true，避免 Shell/IDE 里残留的 ASR_PROVIDER=mock
 * 盖过项目配置。生产 NODE_ENV=production 不读文件；Vitest 由 setup 控制变量。
 */
const skipRepoDotenvFile =
  process.env.VITEST === 'true' ||
  process.env.NODE_ENV === 'test' ||
  process.env.NODE_ENV === 'production'

if (!skipRepoDotenvFile) {
  const repoEnvPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../.env')
  config({ path: repoEnvPath, override: true })
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),

  AUTH_SECRET: z.string().min(16, 'AUTH_SECRET must be at least 16 characters'),
  AUTH_URL: z.string().url().default('http://localhost:3000'),

  ASR_PROVIDER: z.enum(['mock', 'aliyun', 'whisper']).default('whisper'),
  ALIYUN_ACCESS_KEY_ID: z.string().optional(),
  ALIYUN_ACCESS_KEY_SECRET: z.string().optional(),
  ALIYUN_NLS_APP_KEY: z.string().optional(),
  ALIYUN_NLS_REGION: z.string().default('cn-shanghai'),
  WHISPER_ASR_URL: z.string().url().default('http://localhost:9100'),

  /** 标记示例「文生图」等（speech.generateMarkExampleMediaFromText）；不设则接口返回提示需配置 */
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_IMAGE_MODEL: z.string().default('dall-e-3'),

  OSS_ENDPOINT: z.string().url().default('http://localhost:9000'),
  OSS_BUCKET: z.string().default('speech-audio'),
  OSS_ACCESS_KEY_ID: z.string().default('minioadmin'),
  OSS_ACCESS_KEY_SECRET: z.string().default('minioadmin'),
  OSS_PUBLIC_URL: z.string().url().default('http://localhost:9000/speech-audio'),

  /**
   * 本地 monorepo：API 与 Worker 进程 cwd 不同，须共用同一物理目录，否则 Worker 读不到 API 写入的音频。
   * 相对路径相对于各应用 cwd（如 ../../data/uploads）；Docker 生产勿设，沿用各容器内 data/uploads 卷挂载。
   */
  LOCAL_UPLOADS_DIR: z.string().optional(),
})

const parsed = EnvSchema.safeParse(process.env)
if (!parsed.success) {
  console.error('[api] invalid environment variables:')
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`)
  }
  process.exit(1)
}

export const env = parsed.data
export type Env = typeof env
