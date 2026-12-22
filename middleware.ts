// Chặn mọi trang / API khi chưa đăng nhập. Quyền chi tiết được kiểm tra lại trong từng API (lib/auth.ts).
import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE, verifySession } from '@/lib/session'

// /api/cham-cong/sheet/push: Apps Script của người dùng gửi dữ liệu call về — tự xác thực bằng mã bí mật (xem route)
const PUBLIC_PATHS = ['/login', '/api/auth/login', '/api/auth/setup', '/api/cham-cong/sheet/push']

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  if (PUBLIC_PATHS.some(p => pathname === p)) return NextResponse.next()

  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value)
  if (session) return NextResponse.next()

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 })
  }
  // Sau tunnel, req.nextUrl mang host nội bộ (localhost:3000) → máy khác bị đưa tới địa chỉ không tồn tại.
  // Dựng lại theo địa chỉ trình duyệt đang dùng (header Host / X-Forwarded-*).
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  const proto = (req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '')).split(',')[0].trim()
  let target: URL
  try {
    target = new URL('/login', host ? `${proto}://${host}` : req.nextUrl.origin)
  } catch {
    target = new URL('/login', req.nextUrl.origin)
  }
  return NextResponse.redirect(target)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
