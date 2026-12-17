// Bảng lũy kế: mỗi hợp đồng 1 dòng, tính tại tháng đã chọn (giống Mục 6 mẫu 08A).
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { computeCumulative, monthRange } from '@/lib/docs/data'
import { provinceOf } from '@/lib/importDocs'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireAnyOf(DOC_MODULES)
  const q = new URL(req.url).searchParams
  const now = new Date()
  const month = /^\d{4}-\d{2}$/.test(q.get('month') ?? '') ? q.get('month')! : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const [from, to] = monthRange(month)
  const contracts = await prisma.contract.findMany({
    where: { isActive: q.get('all') === '1' ? undefined : true },
    include: { hospital: true, appendices: { where: { kind: 'AMENDMENT', newValue: { not: null } }, orderBy: [{ signingDate: 'desc' }, { id: 'desc' }], take: 1 }, noteRules: { where: { isActive: true, category: null } } },
    orderBy: [{ hospital: { name: 'asc' } }, { signingDate: 'asc' }],
  })
  const rows = []
  for (const c of contracts) {
    const cum = await computeCumulative(c, from, to)
    const base = c.cumulativeBaseDate
    const allInvoices = await prisma.invoice.aggregate({ _sum: { totalAmount: true }, _count: true, where: { contractId: c.id, invoiceDate: { ...(base ? { gt: base } : {}), lte: to } } })
    const value = c.appendices[0]?.newValue ?? c.totalValue
    // đã giao đến hết tháng = mốc + hóa đơn sau mốc (tháng chọn cũ hơn mốc thì dùng mốc đã lùi)
    const shipped = base && to <= base ? cum.opening + cum.currentInvoices : (c.openingCumulative ?? 0) + (allInvoices._sum.totalAmount ?? 0)
    rows.push({
      contractId: c.id,
      contractNumber: c.contractNumber,
      signingDate: c.signingDate,
      hospitalId: c.hospitalId,
      hospitalName: c.hospital.name,
      province: c.hospital.province || provinceOf(c.hospital.address) || '(chưa rõ tỉnh)',
      value,
      ...cum,
      baseDate: base, baseNote: c.cumulativeNote, baseValue: c.openingCumulative ?? 0,
      contractRule: c.noteRules.find(r => r.contractId === c.id)?.cumulativeMode ?? null,
      invoiceCount: allInvoices._count,
      shipped,
      remaining: value - shipped,
    })
  }
  return NextResponse.json({ month, rows })
})
