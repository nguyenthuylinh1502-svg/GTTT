import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const h = await prisma.hospital.findUniqueOrThrow({
    where:   { id: Number(params.id) },
    include: {
      province:       { include: { year: true } },
      tenderPackages: { include: { contracts: { include: { appendices: true } } } },
      noteRules:      { where: { isActive: true }, orderBy: { priority: 'desc' } },
      saleBatches:    { orderBy: [{ batchYear:'desc' },{ batchMonth:'desc' }], take: 10 },
      snapshots:      { orderBy: { createdAt: 'desc' }, take: 10 },
    },
  })
  return NextResponse.json(h)
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json()
  const h    = await prisma.hospital.update({ where: { id: Number(params.id) }, data: body })
  return NextResponse.json(h)
}

export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  await prisma.hospital.delete({ where: { id: Number(params.id) } })
  return NextResponse.json({ success: true })
}
