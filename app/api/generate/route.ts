// app/api/generate/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { generateDocument } from '@/lib/engines/generateOrchestrator'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { saleBatchId, documentType, documentDate, bbntRef, createdBy } = body

    if (!saleBatchId || !documentType || !documentDate) {
      return NextResponse.json({ error: 'Thiếu tham số bắt buộc' }, { status: 400 })
    }

    const result = await generateDocument({
      saleBatchId: Number(saleBatchId),
      documentType,
      documentDate: new Date(documentDate),
      bbntRef,
      createdBy,
    })

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 422 })
    }

    return NextResponse.json(result)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
