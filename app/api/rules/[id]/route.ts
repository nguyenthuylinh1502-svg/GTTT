import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { str } from '@/lib/upload'

type Ctx = { params: { id: string } }
const MODES = ['PREVIOUS_ONLY', 'INCLUDE_CURRENT', 'BY_PAYMENT_RECEIVED', 'NONE']

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  await requireUser('QUY_TAC', 'edit')
  const b = await req.json()
  const data: Record<string, unknown> = {}
  if (b.cumulativeMode !== undefined) {
    if (!MODES.includes(b.cumulativeMode)) throw new HttpError(400, 'Cách tính lũy kế không hợp lệ')
    data.cumulativeMode = b.cumulativeMode
  }
  if (b.description !== undefined) data.description = str(b.description)
  if (b.category !== undefined) data.category = str(b.category)
  if (b.isActive !== undefined) data.isActive = !!b.isActive
  return NextResponse.json(await prisma.noteRule.update({ where: { id: Number(params.id) }, data }))
})

export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('QUY_TAC', 'edit')
  await prisma.noteRule.delete({ where: { id: Number(params.id) } })
  return NextResponse.json({ ok: true })
})
