export const ROUTES = {
  home: '/',
  login: '/login',
  register: '/register',
  dashboard: '/dashboard',
  speak: '/speak',
  /** 免登录：上传音频并查看转写结果 */
  try: '/try',
  /** 已登录：与受保护布局一致的「上传转写」页；亦为登录后无 callback、访问 `/` 时的默认落地 */
  transcribe: '/transcribe',
  /** 个人中心（账户信息） */
  account: '/account',
  /** 消息中心（占位，后续可接站内信/通知） */
  messages: '/messages',
  taskDetail: (id: string) => `/speak/${id}`,
  /** 系统管理入口（侧栏工作台） */
  admin: '/admin',
  /** 用户管理（需 RBAC 权限 menu:admin_users） */
  adminUsers: '/admin/users',
  /** 超级管理员：角色/权限/菜单只读控制台 */
  adminRbac: '/admin/rbac',
  /** 超级管理员：新建与维护角色 */
  adminRbacRoles: '/admin/rbac/roles',
  /** 超级管理员：菜单树维护 */
  adminRbacMenus: '/admin/rbac/menus',
  /** 组织架构：部门管理 */
  adminSystemDepts: '/admin/system/depts',
  /** 组织架构：岗位管理 */
  adminSystemPosts: '/admin/system/posts',
  /** 系统配置：字典管理 */
  adminSystemDicts: '/admin/system/dicts',
  /** 系统配置：参数管理 */
  adminSystemConfigs: '/admin/system/configs',
  /** 系统配置：公告通知 */
  adminSystemNotices: '/admin/system/notices',
} as const

export const QUEUE_NAMES = {
  transcribe: 'transcribe',
} as const

export const QUEUE_JOBS = {
  transcribe: 'speech.transcribe',
} as const

/** BullMQ 转写任务载荷（API 入队 / Worker 消费；选项不落库，避免迁移） */
export type TranscribeJobPayload = {
  taskId: string
  /** Whisper：是否在 /asr 查询中加 word_timestamps=true（undefined/false＝关闭，转写更稳） */
  useWhisperWordTimestamps?: boolean
}

export const COOKIE_NAME = 'authjs.session-token'
export const COOKIE_NAME_SECURE = '__Secure-authjs.session-token'

/** 免登录试用页单次批量上限（与前端一致，服务端强制校验） */
export const GUEST_TRY_MAX_BATCH = 2

export const UPLOAD_CONSTRAINTS = {
  maxSizeBytes: 50 * 1024 * 1024,
  maxDurationSeconds: 120,
  allowedMimeTypes: [
    'audio/webm',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'audio/mp4',
    'audio/x-m4a',
  ] as const,
} as const

/** 标记示例图/视频：走与音频相同的 multipart 路由，MIME 白名单单独校验 */
export const MARK_MEDIA_UPLOAD_CONSTRAINTS = {
  maxSizeBytes: 25 * 1024 * 1024,
  allowedMimeTypes: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
    'video/quicktime',
  ] as const,
} as const

/** `/upload` 与 `/upload/guest` 允许的 Content-Type = 音频 ∪ 标记示例媒体 */
export const ALL_UPLOAD_ALLOWED_MIME_TYPES: readonly string[] = [
  ...UPLOAD_CONSTRAINTS.allowedMimeTypes,
  ...MARK_MEDIA_UPLOAD_CONSTRAINTS.allowedMimeTypes,
]

export const TRPC_PATH = '/trpc'
export const UPLOAD_PATH = '/upload'
/** 免登录 multipart 上传，仅允许 objectKey 以 guest/ 开头 */
export const UPLOAD_GUEST_PATH = '/upload/guest'
/** 访客任务音频：浏览器走 Next 同源 `/api/guest/task-audio/:taskId?guestSecret=` 反代到 API，避免 OSS_PUBLIC_URL 跨域或本地未启 MinIO */
export const GUEST_TASK_AUDIO_WEB_PATH = '/api/guest/task-audio'
/** Fastify 侧路径前缀（完整为 `/guest/task-audio/:taskId`） */
export const GUEST_TASK_AUDIO_PATH = '/guest/task-audio'
/** 已登录用户任务音频：浏览器走 Next 同源 `/api/speech/task-audio/:taskId`，Cookie 鉴权，避免 OSS_PUBLIC_URL 跨域 */
export const OWNED_TASK_AUDIO_WEB_PATH = '/api/speech/task-audio'
/** Fastify 侧路径前缀（完整为 `/speech/task-audio/:taskId`） */
export const OWNED_TASK_AUDIO_PATH = '/speech/task-audio'

/** 标记示例媒体：浏览器走同源代理 GET，避免 OSS_PUBLIC_URL 跨域导致 img/video 无法加载 */
export const GUEST_MARK_MEDIA_WEB_PATH = '/api/guest/mark-media'
export const GUEST_MARK_MEDIA_PATH = '/guest/mark-media'
export const OWNED_MARK_MEDIA_WEB_PATH = '/api/speech/mark-media'
export const OWNED_MARK_MEDIA_PATH = '/speech/mark-media'

export const HEALTH_PATH = '/healthz'
