// Kiểm tra đăng nhập / quyền trong API route và Server Component (Node runtime).
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { SESSION_COOKIE, verifySession } from '@/lib/session'
import { can, parsePermissions, type Level, type ModuleKey, type SessionUser } from '@/lib/permissions'

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10)
}

export async function checkPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash)
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const s = await verifySession(cookies().get(SESSION_COOKIE)?.value)
  if (!s) return null
  const u = await prisma.user.findUnique({ where: { id: s.uid } })
  if (!u || !u.isActive) return null
  // Đổi mật khẩu → mọi phiên cũ hết hiệu lực
  if (Math.floor(u.pwChangedAt.getTime() / 1000) > s.iat) return null
  return {
    id: u.id,
    phone: u.phone,
    fullName: u.fullName,
    isAdmin: u.isAdmin,
    permissions: parsePermissions(u.permissions),
    mustChangePw: u.mustChangePw,
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

/** Dùng ở đầu mỗi API route: ném HttpError nếu chưa đăng nhập / không đủ quyền. */
export async function requireUser(mod?: ModuleKey, level: Level = 'view'): Promise<SessionUser> {
  const u = await getCurrentUser()
  if (!u) throw new HttpError(401, 'Chưa đăng nhập')
  if (mod && !can(u, mod, level)) throw new HttpError(403, 'Bạn không có quyền thực hiện thao tác này')
  return u
}

export async function requireAdmin(): Promise<SessionUser> {
  const u = await requireUser()
  if (!u.isAdmin) throw new HttpError(403, 'Chỉ admin được thực hiện thao tác này')
  return u
}

/** Bọc handler để trả lỗi JSON thống nhất. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args)
    } catch (e: any) {
      // Tín hiệu nội bộ của Next.js (dynamic usage, redirect, notFound) phải được ném tiếp
      if (typeof e?.digest === 'string' && (e.digest === 'DYNAMIC_SERVER_USAGE' || e.digest.startsWith('NEXT_'))) throw e
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status })
      if (e?.code === 'P2002') return NextResponse.json({ error: 'Dữ liệu bị trùng (đã tồn tại)' }, { status: 409 })
      if (e?.code === 'P2025') return NextResponse.json({ error: 'Không tìm thấy dữ liệu' }, { status: 404 })
      console.error(e)
      return NextResponse.json({ error: e?.message ?? 'Lỗi không xác định' }, { status: 500 })
    }
  }
}
