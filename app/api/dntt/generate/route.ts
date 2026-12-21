// Lập 1 bộ giấy đề nghị thanh toán (Word + PDF + Excel) cho 1 khách.
import { NextResponse } from 'next/server'
import { handle, requireUser } from '@/lib/auth'
import { generateDntt, readGenParams } from '@/lib/dntt/service'

export const dynamic = 'force-dynamic'

export const POST = handle(async (req: Request) => {
  const me = await requireUser('DE_NGHI_TT', 'edit')
  const p = readGenParams(await req.json())
  const { doc, warnings, templateName } = await generateDntt(p, me.fullName ? `${me.fullName} (${me.phone})` : me.phone)
  return NextResponse.json({ id: doc.id, baseName: doc.baseName, total: doc.total, hasPdf: !!doc.pdfKey, templateName, warnings }, { status: 201 })
})
