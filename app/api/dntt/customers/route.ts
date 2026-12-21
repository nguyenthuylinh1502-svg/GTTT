// Danh sách viện (khách) của Đề nghị thanh toán: tỉnh, hợp đồng, mẫu riêng đang dùng, số bộ đã lập.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { isoDay } from '@/lib/format'
import { readCustomer } from '@/lib/dntt/service'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireUser('DE_NGHI_TT')
  const [custs, tpls, docs] = await Promise.all([
    prisma.dnttCustomer.findMany({ orderBy: { name: 'asc' } }),
    prisma.dnttTemplate.findMany({ where: { isActive: true, customerCode: { not: null } }, orderBy: { id: 'desc' } }),
    prisma.dnttDocument.groupBy({ by: ['customerCode'], _count: { _all: true }, _max: { docDate: true } }),
  ])
  const tplOf = new Map<string, (typeof tpls)[number]>()
  for (const t of tpls) if (t.customerCode && !tplOf.has(t.customerCode)) tplOf.set(t.customerCode, t)
  const docOf = new Map(docs.map(d => [d.customerCode, d]))
  return NextResponse.json(
    custs.map(c => {
      const t = tplOf.get(c.code)
      const d = docOf.get(c.code)
      return {
        code: c.code,
        name: c.name,
        province: c.province,
        contractNumber: c.contractNumber,
        contractDate: c.contractDate ? isoDay(c.contractDate) : null,
        template: t ? { id: t.id, name: t.name, createdAt: t.createdAt, createdBy: t.createdBy, report: t.report ? JSON.parse(t.report) : null, hasSource: !!t.sourceKey } : null,
        docCount: d?._count._all ?? 0,
        lastDocDate: d?._max.docDate ?? null,
      }
    }),
  )
})

export const POST = handle(async (req: Request) => {
  await requireUser('DE_NGHI_TT', 'edit')
  const c = readCustomer(await req.json())
  if (await prisma.dnttCustomer.findUnique({ where: { code: c.code } })) throw new HttpError(409, `Đã có viện mã ${c.code} trong danh sách — bấm "Sửa" ở dòng đó.`)
  await prisma.dnttCustomer.create({ data: c })
  return NextResponse.json({ ok: true, code: c.code }, { status: 201 })
})
