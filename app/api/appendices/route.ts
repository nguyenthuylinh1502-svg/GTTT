import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const contractId = new URL(req.url).searchParams.get('contractId')
  const appendices = await prisma.appendix.findMany({
    where:   contractId ? { contractId: Number(contractId) } : {},
    orderBy: { signingDate: 'asc' },
  })
  return NextResponse.json(appendices)
}

export async function POST(req: NextRequest) {
  try {
    const body     = await req.json()
    const appendix = await prisma.appendix.create({
      data: { ...body, signingDate: new Date(body.signingDate) },
    })
    return NextResponse.json(appendix, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
