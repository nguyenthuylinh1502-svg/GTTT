import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { day, num, str } from '@/lib/upload'
import { CONTRACT_FIELDS } from '@/lib/fields'

type Ctx = { params: { id: string } }
export const dynamic = 'force-dynamic'

export const GET = handle(async (_r: Request, { params }: Ctx) => {
  await requireAnyOf(DOC_MODULES)
  const c = await prisma.contract.findUniqueOrThrow({
    where: { id: Number(params.id) },
    include: {
      hospital: true,
      appendices: { orderBy: [{ signingDate: 'asc' }, { id: 'asc' }], select: { id: true, kind: true, appendixNumber: true, signingDate: true, newValue: true, buyerAddress: true, buyerBank: true, buyerRep: true, buyerRepTitle: true, buyerPosition: true, summary: true, fileName: true, _count: { select: { items: true } } } },
      _count: { select: { items: true, invoices: true } },
    },
  })
  const { extractedText: _omit, ...rest } = c
  return NextResponse.json(rest)
})

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  await requireUser('HOP_DONG', 'edit')
  const b = await req.json()
  const data: Record<string, unknown> = {}
  for (const f of CONTRACT_FIELDS) if (b[f] !== undefined) data[f] = str(b[f])
  if (data.contractNumber === null) throw new HttpError(400, 'Số hợp đồng không được để trống')
  if (b.signingDate !== undefined) data.signingDate = day(b.signingDate)
  if (b.totalValue !== undefined) data.totalValue = num(b.totalValue) ?? undefined
  if (b.openingCumulative !== undefined) { data.openingCumulative = num(b.openingCumulative); data.cumulativeNote = 'Nhập tay' }
  if (b.cumulativeBaseDate !== undefined) data.cumulativeBaseDate = day(b.cumulativeBaseDate)
  if (b.isActive !== undefined) data.isActive = !!b.isActive
  return NextResponse.json(await prisma.contract.update({ where: { id: Number(params.id) }, data }))
})

export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('HOP_DONG', 'edit')
  const id = Number(params.id)
  const n = await prisma.invoice.count({ where: { contractId: id } })
  if (n) throw new HttpError(400, `Hợp đồng đã có ${n} hóa đơn — không xóa được. Có thể chuyển sang "Ngừng sử dụng".`)
  await prisma.noteRule.deleteMany({ where: { contractId: id } })
  await prisma.payment.updateMany({ where: { contractId: id }, data: { contractId: null } })
  await prisma.contract.delete({ where: { id } })
  return NextResponse.json({ ok: true })
})
