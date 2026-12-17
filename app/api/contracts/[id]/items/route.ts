// Thêm dòng danh mục hàng hóa thủ công (khi file PDF không đọc được bảng)
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { num } from '@/lib/upload'
import { itemRows } from '@/lib/fields'

export const dynamic = 'force-dynamic'

export const GET = handle(async (_r: Request, { params }: { params: { id: string } }) => {
  await requireAnyOf(DOC_MODULES)
  return NextResponse.json(await prisma.catalogItem.findMany({ where: { contractId: Number(params.id) }, orderBy: { id: 'asc' }, include: { _count: { select: { invoiceLines: true } } } }))
})

export const POST = handle(async (req: Request, { params }: { params: { id: string } }) => {
  await requireUser('HOP_DONG', 'edit')
  const contractId = Number(params.id)
  const b = await req.json()
  const rows = itemRows(Array.isArray(b.items) ? b.items : [b])
  if (!rows.length) throw new HttpError(400, 'Cần nhập Tên hàng và Đơn giá')
  const appendixId = num(b.appendixId)
  await prisma.catalogItem.createMany({ data: rows.map(r => ({ ...r, contractId, appendixId })) })
  return NextResponse.json({ count: rows.length }, { status: 201 })
})
