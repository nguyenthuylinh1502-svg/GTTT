import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const hospitalId  = searchParams.get('hospitalId')
  const year        = searchParams.get('year')
  const month       = searchParams.get('month')

  const batches = await prisma.saleBatch.findMany({
    where: {
      ...(hospitalId ? { hospitalId: Number(hospitalId) }  : {}),
      ...(year       ? { batchYear: Number(year) }         : {}),
      ...(month      ? { batchMonth: Number(month) }       : {}),
    },
    include: {
      hospital:      { select: { id: true, name: true, shortName: true } },
      tenderPackage: { select: { id: true, packageCode: true, packageName: true } },
      _count:        { select: { items: true, snapshots: true } },
    },
    orderBy: [{ batchYear: 'desc' }, { batchMonth: 'desc' }],
  })
  return NextResponse.json(batches)
}

export async function POST(req: NextRequest) {
  try {
    const body  = await req.json()
    const batch = await prisma.saleBatch.create({
      data: {
        ...body,
        batchDate:   body.batchDate   ? new Date(body.batchDate)   : null,
        invoiceDate: body.invoiceDate ? new Date(body.invoiceDate) : null,
      },
    })
    return NextResponse.json(batch, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
