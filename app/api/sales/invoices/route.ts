import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { num } from '@/lib/upload'
import { monthRange } from '@/lib/docs/data'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireAnyOf(DOC_MODULES)
  const q = new URL(req.url).searchParams
  const hospitalId = num(q.get('hospitalId'))
  const contractId = num(q.get('contractId'))
  const month = q.get('month')
  const where: any = {}
  if (hospitalId) where.hospitalId = hospitalId
  if (contractId) where.contractId = contractId
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [from, to] = monthRange(month)
    where.invoiceDate = { gte: from, lte: to }
  }
  const list = await prisma.invoice.findMany({
    where,
    include: {
      hospital: { select: { shortName: true, name: true } },
      contract: { select: { contractNumber: true } },
      lines: { select: { id: true, itemName: true, unit: true, quantity: true, unitPrice: true, amount: true, catalogItemId: true } },
    },
    orderBy: [{ invoiceDate: 'desc' }, { invoiceNumber: 'desc' }],
    take: 500,
  })
  return NextResponse.json(list)
})
