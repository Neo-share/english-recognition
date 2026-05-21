'use client'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { ROUTES } from '@repo/shared'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

interface GuestSavePanelProps {
  /** 任务未就绪或正在请求保存时禁用 */
  disabled: boolean
  isLoggedIn: boolean
  /** 登录/注册弹窗内 `callbackUrl`，默认试用页 */
  authReturnPath?: string
  /** 文案：`guest-trial`＝匿名试用说明；`owned-account`＝已登录转写页 */
  panelVariant?: 'guest-trial' | 'owned-account'
  onSaveAll: () => void | Promise<void>
  onSaveMarks: () => void | Promise<void>
  onSaveTranscript: () => void | Promise<void>
  onSavePhonetics: () => void | Promise<void>
}

/**
 * 试用任务云端保存：未登录时按钮仍可点，会弹出登录/注册说明；登录后走 onSave* 写库。
 */
export function GuestSavePanel({
  disabled,
  isLoggedIn,
  authReturnPath = ROUTES.try,
  panelVariant = 'guest-trial',
  onSaveAll,
  onSaveMarks,
  onSaveTranscript,
  onSavePhonetics,
}: GuestSavePanelProps) {
  const [authDialogOpen, setAuthDialogOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const tryCallback = encodeURIComponent(authReturnPath)
  const loginHref = `${ROUTES.login}?callbackUrl=${tryCallback}`
  const registerHref = `${ROUTES.register}?callbackUrl=${tryCallback}`

  useEffect(() => {
    const d = dialogRef.current
    if (!d) return
    if (authDialogOpen) d.showModal()
    else d.close()
  }, [authDialogOpen])

  const openAuthDialog = () => setAuthDialogOpen(true)
  const closeAuthDialog = () => setAuthDialogOpen(false)

  const wrapSave = (fn: () => void | Promise<void>) => {
    if (disabled) return
    if (!isLoggedIn) {
      openAuthDialog()
      return
    }
    void fn()
  }

  return (
    <div className="mt-4 rounded-md border border-dashed border-border bg-muted/30 p-3">
      <p className="mb-2 text-xs text-muted-foreground">
        {panelVariant === 'owned-account' ? (
          <>
            云端保存：当前任务已关联你的账号，可将标记、转写与音标保存到服务器（与练习记录一致）。
          </>
        ) : (
          <>
            云端保存：登录或注册后可将本条试用任务的标记、转写与音标写入服务端（首次保存会绑定到你的账号）。未登录时编辑仍保留在本页会话中。
          </>
        )}
      </p>

      <dialog
        ref={dialogRef}
        className={cn(
          'fixed left-[50%] top-[50%] z-50 w-[calc(100vw-2rem)] max-w-md translate-x-[-50%] translate-y-[-50%]',
          'rounded-lg border border-border bg-background p-6 shadow-lg',
          '[&::backdrop]:bg-black/50',
        )}
        onCancel={() => closeAuthDialog()}
      >
        <h2 className="text-lg font-semibold leading-none">保存到云端需要先登录</h2>
        <p className="mt-3 text-sm text-muted-foreground">
          登录或注册成功后返回本页，再次点击保存即可将当前标记、转写与音标同步到服务器。
        </p>
        <div className="mt-5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center">
          <Link
            href={loginHref}
            onClick={closeAuthDialog}
            className={cn(
              'mb-2 inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-medium transition-colors sm:mb-0 sm:mr-2',
              'bg-primary text-primary-foreground hover:opacity-90',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
            )}
          >
            登录
          </Link>
          <Link
            href={registerHref}
            onClick={closeAuthDialog}
            className={cn(
              'mb-2 inline-flex h-10 items-center justify-center rounded-md border border-border bg-transparent px-4 text-sm font-medium transition-colors hover:bg-muted sm:mb-0 sm:mr-2',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
            )}
          >
            注册账号
          </Link>
          <Button type="button" variant="ghost" className="sm:ml-0" onClick={closeAuthDialog}>
            取消
          </Button>
        </div>
      </dialog>

      <div className="flex flex-wrap items-center">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mb-2 mr-2"
          disabled={disabled}
          onClick={() => wrapSave(onSaveAll)}
        >
          保存全部
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mb-2 mr-2"
          disabled={disabled}
          onClick={() => wrapSave(onSaveMarks)}
        >
          仅保存标记
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mb-2 mr-2"
          disabled={disabled}
          onClick={() => wrapSave(onSaveTranscript)}
        >
          仅保存转写
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mb-2 mr-2"
          disabled={disabled}
          onClick={() => wrapSave(onSavePhonetics)}
        >
          仅保存音标
        </Button>
      </div>
    </div>
  )
}
