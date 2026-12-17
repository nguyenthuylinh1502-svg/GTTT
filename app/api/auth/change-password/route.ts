import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { checkPassword, handle, hashPassword, HttpError, requireUser } from '@/lib/auth'
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/session'

export const POST = handle(async (req: Request) => {
  const me = await requireUser(undefined, 'view', true)
  const { oldPassword, newPassword } = await req.json()
  const user = await prisma.user.findUniqueOrThrow({ where: { id: me.id } })
  if (!(await checkPassword(String(oldPassword ?? ''), user.passwordHash))) throw new HttpError(400, 'Mật khẩu hiện tại không đúng')
  const pw = String(newPassword ?? '')
  if (pw.length < 8) throw new HttpError(400, 'Mật khẩu mới phải có ít nhất 8 ký tự')
  if (pw === user.phone) throw new HttpError(400, 'Mật khẩu mới không được trùng số điện thoại')
  if (await checkPassword(pw, user.passwordHash)) throw new HttpError(400, 'Mật khẩu mới phải khác mật khẩu hiện tại')
  // Lùi 1 giây để phiên mới ký ngay sau đây vẫn hợp lệ, còn các phiên cũ bị vô hiệu
  const changedAt = new Date(Math.floor(Date.now() / 1000) * 1000 - 1000)
  await prisma.user.update({
    where: { id: me.id },
    data: { passwordHash: await hashPassword(pw), mustChangePw: false, pwChangedAt: changedAt },
  })
  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, await signSession(me.id), sessionCookieOptions)
  return res
})
