import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'
import { checkPassword, handle } from '@/lib/auth'
import { normalizePhone } from '@/lib/permissions'
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/session'

// Chống dò mật khẩu:
// - tối đa 10 lần sai / 15 phút cho mỗi số điện thoại
// - tối đa 30 lần sai / 15 phút cho mỗi địa chỉ máy truy cập (chặn thử hàng loạt nhiều số điện thoại)
const WINDOW = 15 * 60_000
const LIMIT_PHONE = 10, LIMIT_IP = 30, MAX_KEYS = 5000
const fails = new Map<string, { n: number; until: number }>()
// Hash giả: SĐT không có tài khoản vẫn mất thời gian kiểm tra như thường → không đoán được SĐT nào có tài khoản
const DUMMY_HASH = bcrypt.hashSync(randomBytes(16).toString('hex'), 10)

function blocked(key: string, limit: number) {
  const f = fails.get(key)
  return !!f && f.n >= limit && f.until > Date.now()
}
function addFail(key: string) {
  const now = Date.now()
  if (fails.size > MAX_KEYS) for (const [k, v] of fails) if (v.until <= now) fails.delete(k)
  const f = fails.get(key)
  const cur = f && f.until > now ? f : { n: 0, until: now + WINDOW }
  fails.set(key, { n: cur.n + 1, until: cur.until })
}
/**
 * Địa chỉ thật của người truy cập. Web chỉ mở qua Tailscale Funnel → địa chỉ thật là mục CUỐI của X-Forwarded-For
 * (do Tailscale gắn). Các mục trước / header khác (VD CF-Connecting-IP) trình duyệt tự gửi được nên không tin.
 */
function clientIp(req: Request) {
  const last = req.headers.get('x-forwarded-for')?.split(',').map(s => s.trim()).filter(Boolean).pop()
  return last || 'local'
}

export const POST = handle(async (req: Request) => {
  const body = await req.json().catch(() => ({}))
  const phone = normalizePhone(body.phone)
  const password = String(body.password ?? '').slice(0, 200)
  const kPhone = 'p:' + phone, kIp = 'ip:' + clientIp(req)
  if (blocked(kPhone, LIMIT_PHONE) || blocked(kIp, LIMIT_IP)) {
    return NextResponse.json({ error: 'Sai quá nhiều lần. Thử lại sau 15 phút.' }, { status: 429 })
  }
  const user = phone ? await prisma.user.findUnique({ where: { phone } }) : null
  const pwOk = await checkPassword(password, user?.passwordHash ?? DUMMY_HASH)
  const ok = !!user && user.isActive && pwOk
  if (!ok) {
    addFail(kPhone); addFail(kIp)
    return NextResponse.json({ error: 'Số điện thoại hoặc mật khẩu không đúng' }, { status: 401 })
  }
  fails.delete(kPhone)
  const res = NextResponse.json({ ok: true, mustChangePw: user.mustChangePw })
  res.cookies.set(SESSION_COOKIE, await signSession(user.id), sessionCookieOptions)
  return res
})
