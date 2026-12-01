import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const yearId = new URL(req.url).searchParams.get('yearId')
  const provinces = await prisma.province.findMany({
    where:   yearId ? { yearId: Number(yearId) } : {},
    include: { year: true },
    orderBy: { name: 'asc' },
  })
  return NextResponse.json(provinces)
}
export async function POST(req: NextRequest) {
  const body     = await req.json()
  const province = await prisma.province.create({ data: body })
  return NextResponse.json(province, { status: 201 })
}
