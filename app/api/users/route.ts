import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, hashPassword, HttpError, requireAdmin, tempPassword } from '@/lib/auth'
import { isValidPhone, normalizePhone, parsePermissions } from '@/lib/permissions'

export const dynamic = 'force-dynamic'
const select = { id: true, phone: true, fullName: true, isAdmin: true, permissions: true, isActive: true, mustChangePw: true, createdAt: true }

export const GET = handle(async () => {
  await requireAdmin()
  const users = await prisma.user.findMany({ select, orderBy: [{ isAdmin: 'desc' }, { createdAt: 'asc' }] })
  return NextResponse.json(users.map(u => ({ ...u, permissions: parsePermissions(u.permissions) })))
})

// Tạo tài khoản con: mật khẩu tạm ngẫu nhiên, trả về 1 lần cho admin; người dùng phải đổi ngay khi đăng nhập
export const POST = handle(async (req: Request) => {
  await requireAdmin()
  const body = await req.json()
  const phone = normalizePhone(body.phone)
  if (!isValidPhone(phone)) throw new HttpError(400, 'Số điện thoại không hợp lệ (10–11 số, bắt đầu bằng 0)')
  const pw = tempPassword()
  const user = await prisma.user.create({
    data: {
      phone,
      passwordHash: await hashPassword(pw),
      mustChangePw: true,
      fullName: body.fullName || null,
      isAdmin: !!body.isAdmin,
      permissions: JSON.stringify(parsePermissions(JSON.stringify(body.permissions ?? {}))),
    },
    select,
  })
  return NextResponse.json({ ...user, tempPassword: pw }, { status: 201 })
})
