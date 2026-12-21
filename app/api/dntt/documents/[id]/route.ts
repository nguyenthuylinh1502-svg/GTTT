import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { deleteFile, downloadResponse, readFile } from '@/lib/storage'

export const dynamic = 'force-dynamic'

type Ctx = { params: { id: string } }

// ?f=pdf | xlsx | docx  (&xem=1 → mở PDF ngay trên trình duyệt)
export const GET = handle(async (req: Request, { params }: Ctx) => {
  await requireUser('DE_NGHI_TT')
  const d = await prisma.dnttDocument.findUniqueOrThrow({ where: { id: Number(params.id) } })
  const url = new URL(req.url)
  const f = url.searchParams.get('f')
  const key = f === 'pdf' ? d.pdfKey : f === 'xlsx' ? d.xlsxKey : f === 'docx' ? d.docxKey : null
  if (!key) throw new HttpError(404, f === 'pdf' ? 'Bộ này không có PDF' : 'Không có file này')
  return downloadResponse(await readFile(key), `${d.baseName}.${f}`, f === 'pdf' && url.searchParams.get('xem') === '1')
})

export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('DE_NGHI_TT', 'edit')
  const d = await prisma.dnttDocument.findUniqueOrThrow({ where: { id: Number(params.id) } })
  for (const k of [d.docxKey, d.xlsxKey, d.pdfKey]) if (k) await deleteFile(k)
  await prisma.dnttDocument.delete({ where: { id: d.id } })
  return NextResponse.json({ ok: true })
})
