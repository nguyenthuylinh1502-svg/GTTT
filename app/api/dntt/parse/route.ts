// Đọc file Sale → danh sách khách + hóa đơn (không lưu file). Kèm thông tin đã nhớ của từng khách.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'
import { readUpload } from '@/lib/upload'
import { isoDay } from '@/lib/format'
import { parseDnttSale, periodText } from '@/lib/dntt/sale'

export const dynamic = 'force-dynamic'

export const POST = handle(async (req: Request) => {
  await requireUser('DE_NGHI_TT', 'edit')
  const form = await req.formData()
  const { name, buf } = await readUpload(form, 'file', ['.xml', '.xlsx', '.xls', '.csv'])
  const r = parseDnttSale(buf)
  const codes = r.customers.map(c => c.code)
  const saved = new Map((await prisma.dnttCustomer.findMany({ where: { code: { in: codes } } })).map(c => [c.code, c]))
  const own = new Set((await prisma.dnttTemplate.findMany({ where: { customerCode: { in: codes }, isActive: true }, select: { customerCode: true } })).map(t => t.customerCode))
  return NextResponse.json({
    fileName: name,
    hasRemaining: r.hasRemaining,
    columns: r.columns,
    warnings: r.warnings,
    customers: r.customers.map(c => {
      const s = saved.get(c.code)
      return {
        ...c,
        period: periodText(c.invoices.map(i => i.date)),
        hasOwnTemplate: own.has(c.code),
        saved: s ? { name: s.name, province: s.province ?? '', contractNumber: s.contractNumber ?? '', contractDate: s.contractDate ? isoDay(s.contractDate) : '' } : null,
      }
    }),
  })
})
