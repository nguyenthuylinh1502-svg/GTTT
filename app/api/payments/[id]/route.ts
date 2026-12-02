import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'

export const DELETE = handle(async (_r: Request, { params }: { params: { id: string } }) => {
  await requireUser('SALE', 'edit')
  await prisma.payment.delete({ where: { id: Number(params.id) } })
  return NextResponse.json({ ok: true })
})
