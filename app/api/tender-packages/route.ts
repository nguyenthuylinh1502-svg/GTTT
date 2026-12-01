import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const hospitalId = new URL(req.url).searchParams.get('hospitalId')
  const pkgs = await prisma.tenderPackage.findMany({
    where:   hospitalId ? { hospitalId: Number(hospitalId) } : {},
    include: { _count: { select: { contracts: true } } },
    orderBy: { packageCode: 'asc' },
  })
  return NextResponse.json(pkgs)
}
export async function POST(req: NextRequest) {
  const body = await req.json()
  const pkg  = await prisma.tenderPackage.create({ data: body })
  return NextResponse.json(pkg, { status: 201 })
}
