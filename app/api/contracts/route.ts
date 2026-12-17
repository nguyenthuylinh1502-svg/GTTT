import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { num } from '@/lib/upload'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireAnyOf(DOC_MODULES)
  const hospitalId = num(new URL(req.url).searchParams.get('hospitalId'))
  const list = await prisma.contract.findMany({
    where: hospitalId ? { hospitalId } : {},
    include: {
      hospital: { select: { id: true, name: true, shortName: true, province: true } },
      appendices: { select: { id: true, kind: true, appendixNumber: true, signingDate: true }, orderBy: [{ signingDate: 'asc' }, { id: 'asc' }] },
      _count: { select: { appendices: true, items: true, invoices: true } },
    },
    orderBy: [{ signingDate: 'desc' }, { id: 'desc' }],
  })
  return NextResponse.json(list)
})
