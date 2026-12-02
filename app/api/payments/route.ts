import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { day, num, str } from '@/lib/upload'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireUser('SALE')
  const hospitalId = num(new URL(req.url).searchParams.get('hospitalId'))
  return NextResponse.json(
    await prisma.payment.findMany({
      where: hospitalId ? { hospitalId } : {},
      include: { hospital: { select: { shortName: true } }, contract: { select: { contractNumber: true } } },
      orderBy: { paidDate: 'desc' },
      take: 500,
    }),
  )
})

export const POST = handle(async (req: Request) => {
  await requireUser('SALE', 'edit')
  const b = await req.json()
  const paidDate = day(b.paidDate)
  const amount = num(b.amount)
  const hospitalId = num(b.hospitalId)
  if (!hospitalId || !paidDate || !amount) throw new HttpError(400, 'Cần đủ: Khách hàng, Ngày tiền về, Số tiền')
  const contractId = num(b.contractId)
  if (contractId) await prisma.contract.findFirstOrThrow({ where: { id: contractId, hospitalId } })
  return NextResponse.json(await prisma.payment.create({ data: { hospitalId, contractId, paidDate, amount, note: str(b.note) } }), { status: 201 })
})
