import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'
import { num } from '@/lib/upload'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireUser()
  const hospitalId = num(new URL(req.url).searchParams.get('hospitalId'))
  const list = await prisma.contract.findMany({
    where: hospitalId ? { hospitalId } : {},
    include: { hospital: { select: { id: true, name: true, shortName: true } }, _count: { select: { appendices: true, items: true, invoices: true } } },
    orderBy: [{ signingDate: 'desc' }, { id: 'desc' }],
  })
  return NextResponse.json(list)
})
