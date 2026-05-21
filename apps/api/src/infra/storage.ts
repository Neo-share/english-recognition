import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { env } from '../config/env'

/**
 * 简单的本地对象存储：把文件落到 LOCAL_UPLOADS_DIR 或 ./data/uploads/<objectKey>。
 * 开发环境开箱即用（无需 MinIO）；生产环境应替换为阿里云 OSS SDK。
 */
function resolveUploadDataDir(): string {
  const raw = env.LOCAL_UPLOADS_DIR?.trim()
  if (raw) return path.resolve(process.cwd(), raw)
  return path.resolve(process.cwd(), 'data', 'uploads')
}

const DATA_DIR = resolveUploadDataDir()

export async function ensureStorage() {
  await mkdir(DATA_DIR, { recursive: true })
}

export function getLocalPathForKey(objectKey: string) {
  const safe = objectKey.replace(/\.\.\//g, '')
  return path.join(DATA_DIR, safe)
}

export async function saveLocalObject(objectKey: string, data: Buffer) {
  await ensureStorage()
  const full = getLocalPathForKey(objectKey)
  await mkdir(path.dirname(full), { recursive: true })
  await writeFile(full, data)
}

export async function readLocalObject(objectKey: string): Promise<Buffer> {
  const full = getLocalPathForKey(objectKey)
  return await readFile(full)
}

export function buildObjectKey(userId: string, mimeType: string): string {
  const ext = mimeTypeToExt(mimeType)
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const rand = Math.random().toString(36).slice(2, 10)
  return `speech/${yyyy}/${mm}/${userId}-${now.getTime()}-${rand}.${ext}`
}

/** 匿名试用上传路径前缀 guest/，供免登录上传路由校验 */
export function buildGuestObjectKey(mimeType: string): string {
  const ext = mimeTypeToExt(mimeType)
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const rand = Math.random().toString(36).slice(2, 10)
  return `guest/${yyyy}/${mm}/${now.getTime()}-${rand}.${ext}`
}

/**
 * 已登录用户：标记示例媒体，与任务绑定，路径含 userId 供 GET 时校验归属。
 * 形状：`speech/<userId>/mark/<taskId>/<uuid>.<ext>`
 */
export function buildOwnedMarkMediaObjectKey(
  userId: string,
  taskId: string,
  mimeType: string,
): string {
  const ext = markMediaMimeToExt(mimeType)
  return `speech/${userId}/mark/${taskId}/${randomUUID()}.${ext}`
}

/**
 * 匿名试用：标记示例媒体，与任务绑定；须以 `guest/mark/<taskId>/` 为前缀供免登录 GET 校验。
 */
export function buildGuestMarkMediaObjectKey(taskId: string, mimeType: string): string {
  const ext = markMediaMimeToExt(mimeType)
  return `guest/mark/${taskId}/${randomUUID()}.${ext}`
}

export function getPublicUrl(objectKey: string): string {
  return `${env.OSS_PUBLIC_URL}/${objectKey}`
}

function mimeTypeToExt(mimeType: string): string {
  const map: Record<string, string> = {
    'audio/webm': 'webm',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
  }
  return map[mimeType] ?? 'bin'
}

export function markMediaMimeToExt(mimeType: string): string {
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
  }
  return map[mimeType] ?? 'bin'
}

/** 根据 objectKey 扩展名推断 Content-Type（GET mark-media 响应） */
export function contentTypeForMarkMediaObjectKey(objectKey: string): string {
  const ext = objectKey.split('.').pop()?.toLowerCase() ?? ''
  const byExt: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
  }
  return byExt[ext] ?? 'application/octet-stream'
}
