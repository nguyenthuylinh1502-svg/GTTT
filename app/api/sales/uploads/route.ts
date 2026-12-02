import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireUser('SALE')
  return NextResponse.json(
    await prisma.saleUpload.findMany({ orderBy: { createdAt: 'desc' }, take: 100, include: { _count: { select: { invoices: true } } } }),
  )
})
