import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { checkPassword, handle } from '@/lib/auth'
import { normalizePhone } from '@/lib/permissions'
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/session'

// Chống dò mật khẩu đơn giản: tối đa 10 lần sai / 15 phút cho mỗi số điện thoại
const fails = new Map<string, { n: number; until: number }>()

export const POST = handle(async (req: Request) => {
  const body = await req.json().catch(() => ({}))
  const phone = normalizePhone(body.phone)
  const password = String(body.password ?? '')
  const f = fails.get(phone)
  if (f && f.n >= 10 && f.until > Date.now()) {
    return NextResponse.json({ error: 'Sai quá nhiều lần. Thử lại sau 15 phút.' }, { status: 429 })
  }
  const user = phone ? await prisma.user.findUnique({ where: { phone } }) : null
  const ok = user && user.isActive && (await checkPassword(password, user.passwordHash))
  if (!ok) {
    const cur = f && f.until > Date.now() ? f : { n: 0, until: Date.now() + 15 * 60_000 }
    fails.set(phone, { n: cur.n + 1, until: cur.until })
    return NextResponse.json({ error: 'Số điện thoại hoặc mật khẩu không đúng' }, { status: 401 })
  }
  fails.delete(phone)
  const res = NextResponse.json({ ok: true, mustChangePw: user.mustChangePw })
  res.cookies.set(SESSION_COOKIE, await signSession(user.id), sessionCookieOptions)
  return res
})
