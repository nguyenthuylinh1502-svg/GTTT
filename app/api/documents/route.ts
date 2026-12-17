import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'
import { num } from '@/lib/upload'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireUser('KHO_FILE')
  const hospitalId = num(new URL(req.url).searchParams.get('hospitalId'))
  return NextResponse.json(
    await prisma.generatedDocument.findMany({
      where: hospitalId ? { hospitalId } : {},
      select: { id: true, hospitalId: true, docType: true, period: true, fileName: true, folderPath: true, createdBy: true, createdAt: true, hospital: { select: { name: true, shortName: true, province: true } } },
      orderBy: [{ folderPath: 'asc' }, { period: 'desc' }, { createdAt: 'desc' }],
    }),
  )
})
