'use client'

import { TranscribeUploadContent } from '@/app/try/transcribe-upload-content'

/** 登录用户「转写」页：主体与 `/try` 相同，走受保护布局顶栏与账号任务 API */
export default function ProtectedTranscribePage() {
  return <TranscribeUploadContent variant="authed" />
}
