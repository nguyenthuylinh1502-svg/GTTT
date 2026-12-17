import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireAdmin, requireAnyOf, DOC_MODULES } from '@/lib/auth'

export const dynamic = 'force-dynamic'
const FIELDS = ['name', 'taxCode', 'address', 'phone', 'email', 'bankAccount', 'representative', 'repTitle', 'position', 'positionShort'] as const

export const GET = handle(async () => {
  await requireAnyOf(DOC_MODULES)
  return NextResponse.json((await prisma.company.findUnique({ where: { id: 1 } })) ?? { id: 1, name: '' })
})

export const PUT = handle(async (req: Request) => {
  await requireAdmin()
  const body = await req.json()
  const data = Object.fromEntries(FIELDS.map(f => [f, body[f] ? String(body[f]).trim() : null])) as Record<(typeof FIELDS)[number], string | null>
  const saved = await prisma.company.upsert({ where: { id: 1 }, update: { ...data, name: data.name ?? '' }, create: { id: 1, ...data, name: data.name ?? '' } })
  return NextResponse.json(saved)
})
