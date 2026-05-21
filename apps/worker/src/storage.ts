import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { env } from './config/env'

function resolveUploadDataDir(): string {
  const raw = env.LOCAL_UPLOADS_DIR?.trim()
  if (raw) return path.resolve(process.cwd(), raw)
  return path.resolve(process.cwd(), 'data', 'uploads')
}

/**
 * Worker 读取 API 存下的本地音频。本地开发须与 API 共用 LOCAL_UPLOADS_DIR；
 * Docker 生产为同一命名卷分别挂载到 api/worker 的 data/uploads。
 */
const DATA_DIR = resolveUploadDataDir()

export async function loadAudioByKey(objectKey: string): Promise<Buffer> {
  const safe = objectKey.replace(/\.\.\//g, '')
  const full = path.join(DATA_DIR, safe)
  return await readFile(full)
}
