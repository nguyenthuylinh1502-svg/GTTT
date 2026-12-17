import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { hospitalData } from '@/lib/fields'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireAnyOf(DOC_MODULES)
  const list = await prisma.hospital.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { contracts: true, invoices: true, documents: true } } },
  })
  return NextResponse.json(list)
})

export const POST = handle(async (req: Request) => {
  await requireUser('KHACH_HANG', 'edit')
  const d = hospitalData(await req.json())
  if (!d.name || !d.shortName) throw new HttpError(400, 'Cần nhập Tên và Tên viết tắt (không dấu, dùng đặt tên thư mục)')
  const h = await prisma.hospital.create({ data: { ...d, name: d.name, shortName: d.shortName, bbntMode: d.bbntMode ?? 'DAY' } })
  return NextResponse.json(h, { status: 201 })
})
