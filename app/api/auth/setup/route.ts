// Lần chạy đầu tiên (chưa có tài khoản nào): tạo tài khoản admin bằng số điện thoại.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, hashPassword, HttpError } from '@/lib/auth'
import { isValidPhone, normalizePhone } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => NextResponse.json({ needsSetup: (await prisma.user.count()) === 0 }))

export const POST = handle(async (req: Request) => {
  if ((await prisma.user.count()) > 0) throw new HttpError(403, 'Hệ thống đã có tài khoản admin')
  const body = await req.json()
  const phone = normalizePhone(body.phone)
  if (!isValidPhone(phone)) throw new HttpError(400, 'Số điện thoại không hợp lệ (10–11 số, bắt đầu bằng 0)')
  await prisma.user.create({
    data: { phone, passwordHash: await hashPassword(phone), fullName: body.fullName || 'Quản trị viên', isAdmin: true, mustChangePw: true },
  })
  return NextResponse.json({ ok: true })
})
