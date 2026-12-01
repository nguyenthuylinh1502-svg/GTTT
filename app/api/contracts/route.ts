import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const tenderPackageId  = searchParams.get('tenderPackageId')

  const contracts = await prisma.contract.findMany({
    where:   tenderPackageId ? { tenderPackageId: Number(tenderPackageId) } : {},
    include: {
      tenderPackage: { include: { hospital: true } },
      appendices:    { orderBy: { signingDate: 'asc' } },
    },
    orderBy: { signingDate: 'desc' },
  })
  return NextResponse.json(contracts)
}

export async function POST(req: NextRequest) {
  try {
    const body     = await req.json()
    const contract = await prisma.contract.create({
      data: { ...body, signingDate: new Date(body.signingDate) },
    })
    return NextResponse.json(contract, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
