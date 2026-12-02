import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'
import { num, str } from '@/lib/upload'

type Ctx = { params: { id: string } }

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  await requireUser('HOP_DONG', 'edit')
  const b = await req.json()
  const data: Record<string, unknown> = {}
  for (const f of ['itemCode', 'itemName', 'activeIngr', 'specification', 'route', 'dosageForm', 'packing', 'expiry', 'regNumber', 'manufacturer', 'country', 'unit'] as const) if (b[f] !== undefined) data[f] = str(b[f])
  if (b.unitPrice !== undefined) data.unitPrice = num(b.unitPrice) ?? undefined
  if (b.quantity !== undefined) data.quantity = num(b.quantity)
  if (data.itemName === null) delete data.itemName
  return NextResponse.json(await prisma.catalogItem.update({ where: { id: Number(params.id) }, data }))
})

export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('HOP_DONG', 'edit')
  await prisma.catalogItem.delete({ where: { id: Number(params.id) } })
  return NextResponse.json({ ok: true })
})
