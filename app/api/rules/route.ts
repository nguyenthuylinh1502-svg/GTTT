import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { num, str } from '@/lib/upload'

export const dynamic = 'force-dynamic'
const MODES = ['PREVIOUS_ONLY', 'INCLUDE_CURRENT', 'BY_PAYMENT_RECEIVED', 'NONE']

export const GET = handle(async () => {
  await requireAnyOf(DOC_MODULES)
  return NextResponse.json(
    await prisma.noteRule.findMany({
      include: { hospital: { select: { name: true, shortName: true } }, contract: { select: { contractNumber: true } } },
      orderBy: [{ hospitalId: 'asc' }, { createdAt: 'asc' }],
    }),
  )
})

export const POST = handle(async (req: Request) => {
  await requireUser('QUY_TAC', 'edit')
  const b = await req.json()
  if (!MODES.includes(b.cumulativeMode)) throw new HttpError(400, 'Cách tính lũy kế không hợp lệ')
  const hospitalId = num(b.hospitalId)
  const contractId = num(b.contractId)
  if (contractId && hospitalId) await prisma.contract.findFirstOrThrow({ where: { id: contractId, hospitalId } })
  return NextResponse.json(
    await prisma.noteRule.create({ data: { hospitalId, contractId, category: str(b.category), cumulativeMode: b.cumulativeMode, description: str(b.description) } }),
    { status: 201 },
  )
})
