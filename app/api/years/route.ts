import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  const years = await prisma.year.findMany({ orderBy: { year: 'desc' } })
  return NextResponse.json(years)
}
export async function POST(req: NextRequest) {
  const { year } = await req.json()
  const created  = await prisma.year.upsert({
    where:  { year },
    update: {},
    create: { year },
  })
  return NextResponse.json(created, { status: 201 })
}
