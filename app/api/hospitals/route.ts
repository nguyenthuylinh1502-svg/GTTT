import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const provinceId = searchParams.get('provinceId')
  const yearId     = searchParams.get('yearId')

  try {
    const hospitals = await prisma.hospital.findMany({
      where: {
        ...(provinceId ? { provinceId: Number(provinceId) } : {}),
        ...(yearId ? { province: { yearId: Number(yearId) } } : {}),
      },
      include: {
        province:      { include: { year: true } },
        tenderPackages: {
          include: { _count: { select: { contracts: true } } },
        },
        _count: { select: { saleBatches: true, snapshots: true } },
      },
      orderBy: { name: 'asc' },
    })
    return NextResponse.json(hospitals)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body     = await req.json()
    const hospital = await prisma.hospital.create({ data: body })
    return NextResponse.json(hospital, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
