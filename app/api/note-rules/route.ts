import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const hospitalId       = searchParams.get('hospitalId')
  const tenderPackageId  = searchParams.get('tenderPackageId')

  const rules = await prisma.noteRule.findMany({
    where: {
      OR: [
        { hospitalId: null, tenderPackageId: null },
        ...(hospitalId ? [{ hospitalId: Number(hospitalId) }] : []),
        ...(tenderPackageId ? [{ tenderPackageId: Number(tenderPackageId) }] : []),
      ],
    },
    orderBy: { priority: 'desc' },
  })
  return NextResponse.json(rules)
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const rule = await prisma.noteRule.create({ data: body })
    return NextResponse.json(rule, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json()
    const rule = await prisma.noteRule.update({
      where: { id: body.id },
      data:  body,
    })
    return NextResponse.json(rule)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
