import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const c = await prisma.contract.findUniqueOrThrow({
    where:   { id: Number(params.id) },
    include: { appendices: { orderBy: { signingDate: 'asc' } }, tenderPackage: { include: { hospital: true } } },
  })
  return NextResponse.json(c)
}
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json()
  const c    = await prisma.contract.update({
    where: { id: Number(params.id) },
    data:  { ...body, signingDate: new Date(body.signingDate) },
  })
  return NextResponse.json(c)
}
export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  await prisma.contract.delete({ where: { id: Number(params.id) } })
  return NextResponse.json({ success: true })
}
