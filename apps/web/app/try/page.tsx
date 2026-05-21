'use client'

/**
 * 访客「试用上传」页：不登录即可多文件上传并查看转写/评分。
 * 主体见 `transcribe-upload-content.tsx`。
 */

import { TranscribeUploadContent } from '@/app/try/transcribe-upload-content'

export default function TryUploadPage() {
  return <TranscribeUploadContent variant="guest" />
}
