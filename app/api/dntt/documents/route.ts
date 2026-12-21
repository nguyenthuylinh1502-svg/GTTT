import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireUser('DE_NGHI_TT')
  const docs = await prisma.dnttDocument.findMany({
    orderBy: { id: 'desc' },
    take: 200,
    select: { id: true, customerCode: true, customerName: true, period: true, docDate: true, total: true, invoiceCount: true, baseName: true, pdfKey: true, createdBy: true, createdAt: true },
  })
  return NextResponse.json(docs.map(({ pdfKey, ...d }) => ({ ...d, hasPdf: !!pdfKey })))
})
