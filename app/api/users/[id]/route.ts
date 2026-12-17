import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, hashPassword, HttpError, requireAdmin, tempPassword } from '@/lib/auth'
import { parsePermissions } from '@/lib/permissions'

type Ctx = { params: { id: string } }

async function ensureAnotherAdmin(exceptId: number) {
  const n = await prisma.user.count({ where: { isAdmin: true, isActive: true, id: { not: exceptId } } })
  if (n === 0) throw new HttpError(400, 'Hệ thống phải luôn có ít nhất 1 tài khoản admin đang hoạt động')
}

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireAdmin()
  const id = Number(params.id)
  const body = await req.json()
  const target = await prisma.user.findUniqueOrThrow({ where: { id } })
  const data: Record<string, unknown> = {}
  if (body.fullName !== undefined) data.fullName = body.fullName || null
  if (body.permissions !== undefined) data.permissions = JSON.stringify(parsePermissions(JSON.stringify(body.permissions)))
  if (body.isAdmin !== undefined) {
    if (target.isAdmin && !body.isAdmin) await ensureAnotherAdmin(id)
    data.isAdmin = !!body.isAdmin
  }
  if (body.isActive !== undefined) {
    if (id === me.id && !body.isActive) throw new HttpError(400, 'Không thể tự khóa tài khoản của mình')
    if (target.isAdmin && !body.isActive) await ensureAnotherAdmin(id)
    data.isActive = !!body.isActive
    if (!body.isActive) data.pwChangedAt = new Date() // đăng xuất ngay
  }
  let pw: string | undefined
  if (body.resetPassword) {
    pw = tempPassword()
    data.passwordHash = await hashPassword(pw)
    data.mustChangePw = true
    data.pwChangedAt = new Date()
  }
  await prisma.user.update({ where: { id }, data })
  return NextResponse.json(pw ? { ok: true, tempPassword: pw } : { ok: true })
})

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireAdmin()
  const id = Number(params.id)
  if (id === me.id) throw new HttpError(400, 'Không thể tự xóa tài khoản của mình')
  const target = await prisma.user.findUniqueOrThrow({ where: { id } })
  if (target.isAdmin) await ensureAnotherAdmin(id)
  await prisma.user.delete({ where: { id } })
  return NextResponse.json({ ok: true })
})
