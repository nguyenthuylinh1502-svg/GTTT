import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { hospitalData } from '@/lib/fields'

type Ctx = { params: { id: string } }
export const dynamic = 'force-dynamic'

export const GET = handle(async (_r: Request, { params }: Ctx) => {
  await requireAnyOf(DOC_MODULES)
  const h = await prisma.hospital.findUniqueOrThrow({
    where: { id: Number(params.id) },
    include: { contracts: { orderBy: { signingDate: 'desc' }, include: { _count: { select: { appendices: true, items: true, invoices: true } } } } },
  })
  return NextResponse.json(h)
})

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  await requireUser('KHACH_HANG', 'edit')
  const d = hospitalData(await req.json())
  if (d.name === null || d.shortName === null) throw new HttpError(400, 'Tên và Tên viết tắt không được để trống')
  return NextResponse.json(await prisma.hospital.update({ where: { id: Number(params.id) }, data: d as any }))
})

export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('KHACH_HANG', 'edit')
  const id = Number(params.id)
  const used = await prisma.hospital.findUniqueOrThrow({ where: { id }, include: { _count: { select: { contracts: true, invoices: true, documents: true } } } })
  if (used._count.contracts || used._count.invoices || used._count.documents) {
    throw new HttpError(400, 'Khách hàng đã có hợp đồng / hóa đơn / file đã sinh — không xóa được')
  }
  await prisma.noteRule.deleteMany({ where: { hospitalId: id } })
  await prisma.payment.deleteMany({ where: { hospitalId: id } })
  await prisma.docTemplate.deleteMany({ where: { hospitalId: id } })
  await prisma.hospital.delete({ where: { id } })
  return NextResponse.json({ ok: true })
})
