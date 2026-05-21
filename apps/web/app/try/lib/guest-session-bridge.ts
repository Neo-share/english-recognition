import type { TranscriptMark } from '@repo/shared'
import type { CompletedUploadTaskRow } from '../types'

/** 与 sessionStorage 键、草稿前缀对应；`try`＝免登录试用，`transcribe`＝登录转写页 */
export type TrySessionScope = 'try' | 'transcribe'

const SCOPE_CONFIG = {
  try: {
    tasksKey: 'try_completed_tasks_v1',
    manualKey: 'try_manual_mark_mode_v1',
    draftPrefix: 'try_guest_draft_',
  },
  transcribe: {
    tasksKey: 'transcribe_completed_tasks_v1',
    manualKey: 'transcribe_manual_mark_mode_v1',
    draftPrefix: 'transcribe_user_draft_',
  },
} as const

/** @deprecated 使用 `manualMarkStorageKey('try')` 或直接常量用于跨模块导入 */
export const TRY_MANUAL_MARK_MODE_KEY = SCOPE_CONFIG.try.manualKey

export type GuestTaskDraftSnapshot = {
  marks: TranscriptMark[]
  /** @deprecated 新草稿仅依赖 marks.phonetics；读旧 session 时仍可能带此字段 */
  wordPhonetics?: Record<number, string>
  ipaGlobalVisible: boolean
  ipaHiddenByWord: Record<number, boolean>
}

function draftKey(scope: TrySessionScope, taskId: string): string {
  return `${SCOPE_CONFIG[scope].draftPrefix}${taskId}`
}

export function manualMarkStorageKey(scope: TrySessionScope): string {
  return SCOPE_CONFIG[scope].manualKey
}

export function clearSessionBridge(scope: TrySessionScope): void {
  try {
    if (typeof window === 'undefined') return
    const cfg = SCOPE_CONFIG[scope]
    sessionStorage.removeItem(cfg.tasksKey)
    sessionStorage.removeItem(cfg.manualKey)
    const prefix = cfg.draftPrefix
    const keys: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i)
      if (k?.startsWith(prefix)) keys.push(k)
    }
    for (const k of keys) sessionStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}

/** 试用页清空（兼容旧名） */
export function clearTryGuestSessionBridge(): void {
  clearSessionBridge('try')
}

export function persistCompletedTasks(
  scope: TrySessionScope,
  tasks: CompletedUploadTaskRow[],
): void {
  try {
    if (typeof window === 'undefined') return
    sessionStorage.setItem(SCOPE_CONFIG[scope].tasksKey, JSON.stringify(tasks))
  } catch {
    /* quota / private mode */
  }
}

export function restoreCompletedTasks(scope: TrySessionScope): CompletedUploadTaskRow[] | null {
  try {
    if (typeof window === 'undefined') return null
    const raw = sessionStorage.getItem(SCOPE_CONFIG[scope].tasksKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return null
    const out: CompletedUploadTaskRow[] = []
    for (const row of parsed) {
      if (!row || typeof row !== 'object') continue
      const r = row as CompletedUploadTaskRow
      if (typeof r.taskId !== 'string' || typeof r.fileName !== 'string') continue
      if (scope === 'try') {
        if (typeof r.guestSecret !== 'string') continue
      }
      out.push(r)
    }
    return out.length ? out : null
  } catch {
    return null
  }
}

export function persistTryCompletedTasks(tasks: CompletedUploadTaskRow[]): void {
  persistCompletedTasks('try', tasks)
}

export function restoreTryCompletedTasks(): CompletedUploadTaskRow[] | null {
  return restoreCompletedTasks('try')
}

export function clearTaskDraft(scope: TrySessionScope, taskId: string): void {
  try {
    if (typeof window === 'undefined') return
    sessionStorage.removeItem(draftKey(scope, taskId))
  } catch {
    /* ignore */
  }
}

export function persistTaskDraft(
  scope: TrySessionScope,
  taskId: string,
  draft: GuestTaskDraftSnapshot,
): void {
  try {
    if (typeof window === 'undefined') return
    sessionStorage.setItem(draftKey(scope, taskId), JSON.stringify(draft))
  } catch {
    /* ignore */
  }
}

export function restoreTaskDraft(
  scope: TrySessionScope,
  taskId: string,
): GuestTaskDraftSnapshot | null {
  try {
    if (typeof window === 'undefined') return null
    const raw = sessionStorage.getItem(draftKey(scope, taskId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<GuestTaskDraftSnapshot>
    if (!parsed || typeof parsed !== 'object') return null
    return {
      marks: Array.isArray(parsed.marks) ? parsed.marks : [],
      wordPhonetics:
        parsed.wordPhonetics && typeof parsed.wordPhonetics === 'object'
          ? (parsed.wordPhonetics as Record<number, string>)
          : undefined,
      ipaGlobalVisible: parsed.ipaGlobalVisible !== false,
      ipaHiddenByWord:
        parsed.ipaHiddenByWord && typeof parsed.ipaHiddenByWord === 'object'
          ? parsed.ipaHiddenByWord
          : {},
    }
  } catch {
    return null
  }
}

/** @deprecated 使用 `clearTaskDraft(scope, taskId)` */
export function clearGuestTaskDraft(taskId: string): void {
  clearTaskDraft('try', taskId)
}

/** @deprecated 使用 `persistTaskDraft` */
export function persistGuestTaskDraft(taskId: string, draft: GuestTaskDraftSnapshot): void {
  persistTaskDraft('try', taskId, draft)
}

/** @deprecated 使用 `restoreTaskDraft` */
export function restoreGuestTaskDraft(taskId: string): GuestTaskDraftSnapshot | null {
  return restoreTaskDraft('try', taskId)
}
