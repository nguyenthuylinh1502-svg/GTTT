// Kiểm tra đăng nhập / quyền trong API route và Server Component (Node runtime).
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { randomInt } from 'crypto'
import { prisma } from '@/lib/prisma'
import { SESSION_COOKIE, verifySession } from '@/lib/session'
import { can, parsePermissions, type Level, type ModuleKey, type SessionUser } from '@/lib/permissions'

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10)
}

export async function checkPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash)
}

/** Mật khẩu tạm ngẫu nhiên (bỏ ký tự dễ nhầm 0/O, 1/l/I) — admin đưa cho người dùng, họ phải đổi ngay. */
export function tempPassword(len = 8): string {
  const A = 'abcdefghjkmnpqrstuvwxyz23456789'
  let s = ''
  for (let i = 0; i < len; i++) s += A[randomInt(A.length)]
  return s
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

/**
 * Dùng ở đầu mỗi API route: ném HttpError nếu chưa đăng nhập / không đủ quyền.
 * Tài khoản còn mật khẩu tạm bị chặn mọi thao tác cho tới khi đổi mật khẩu (trừ API đổi mật khẩu / xem mình là ai).
 */
export async function requireUser(mod?: ModuleKey, level: Level = 'view', allowTempPw = false): Promise<SessionUser> {
  const u = await getCurrentUser()
  if (!u) throw new HttpError(401, 'Chưa đăng nhập')
  if (u.mustChangePw && !allowTempPw) throw new HttpError(403, 'Bạn cần đổi mật khẩu trước khi sử dụng')
  if (mod && !can(u, mod, level)) throw new HttpError(403, 'Bạn không có quyền thực hiện thao tác này')
  return u
}

/** Các chức năng hồ sơ / hợp đồng — mọi chức năng trừ Chấm công. Người chỉ có quyền Chấm công không xem được dữ liệu này. */
export const DOC_MODULES: ModuleKey[] = ['KHACH_HANG', 'HOP_DONG', 'SALE', 'SINH_MAU', 'DE_NGHI_TT', 'KHO_FILE', 'QUY_TAC']

/** Cần quyền (xem / sửa) ở ÍT NHẤT MỘT trong các chức năng liệt kê — dùng cho dữ liệu dùng chung giữa nhiều trang. */
export async function requireAnyOf(mods: ModuleKey[], level: Level = 'view'): Promise<SessionUser> {
  const u = await requireUser()
  if (!mods.some(m => can(u, m, level))) throw new HttpError(403, 'Bạn không có quyền xem dữ liệu này')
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
