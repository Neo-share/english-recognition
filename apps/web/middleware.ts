import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

/**
 * 供 Server Layout 读取当前路径，生成登录 `callbackUrl`（避免硬编码回 `/transcribe`）。
 */
export function middleware(request: NextRequest) {
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-pathname', request.nextUrl.pathname)
  return NextResponse.next({ request: { headers: requestHeaders } })
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
