// Các bộ đề nghị thanh toán đã lập — kèm tỉnh (theo danh sách viện hiện tại) và năm của kỳ, để xếp kho Tỉnh → Năm → Viện.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireUser('DE_NGHI_TT')
  const [docs, custs] = await Promise.all([
    prisma.dnttDocument.findMany({
      orderBy: { id: 'desc' },
      take: 5000,
      select: { id: true, customerCode: true, customerName: true, period: true, docDate: true, total: true, invoiceCount: true, year: true, province: true, baseName: true, pdfKey: true, templateId: true, createdBy: true, createdAt: true },
    }),
    prisma.dnttCustomer.findMany({ select: { code: true, name: true, province: true } }),
  ])
  const cust = new Map(custs.map(c => [c.code, c]))
  return NextResponse.json(
    docs.map(({ pdfKey, ...d }) => {
      const c = cust.get(d.customerCode)
      return {
        ...d,
        hasPdf: !!pdfKey,
        province: c?.province || d.province || null,
        year: d.year ?? d.docDate.getFullYear(),
        vienName: c?.name ?? d.customerName,
      }
    }),
  )
})
