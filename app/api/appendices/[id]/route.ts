import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { day, num, str } from '@/lib/upload'
import { APPENDIX_FIELDS } from '@/lib/fields'

type Ctx = { params: { id: string } }

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  await requireUser('HOP_DONG', 'edit')
  const b = await req.json()
  const data: Record<string, unknown> = {}
  for (const f of APPENDIX_FIELDS) if (b[f] !== undefined) data[f] = str(b[f])
  if (data.appendixNumber === null) throw new HttpError(400, 'Số phụ lục không được để trống')
  if (b.signingDate !== undefined) data.signingDate = day(b.signingDate) ?? undefined
  if (b.newValue !== undefined) data.newValue = num(b.newValue)
  if (b.kind !== undefined) data.kind = b.kind === 'CATALOG' ? 'CATALOG' : 'AMENDMENT'
  return NextResponse.json(await prisma.appendix.update({ where: { id: Number(params.id) }, data }))
})

export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('HOP_DONG', 'edit')
  const id = Number(params.id)
  // Dòng danh mục của phụ lục này: xóa nếu chưa có hóa đơn nào dùng, còn không thì giữ lại (bỏ liên kết)
  await prisma.catalogItem.deleteMany({ where: { appendixId: id, invoiceLines: { none: {} } } })
  await prisma.appendix.delete({ where: { id } })
  return NextResponse.json({ ok: true })
})
