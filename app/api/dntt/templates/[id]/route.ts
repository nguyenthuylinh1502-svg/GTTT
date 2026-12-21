import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { downloadResponse, readFile } from '@/lib/storage'

export const dynamic = 'force-dynamic'

type Ctx = { params: { id: string } }

// ?f=goc → file gốc đã tải lên; mặc định → mẫu có thẻ
export const GET = handle(async (req: Request, { params }: Ctx) => {
  await requireUser('DE_NGHI_TT')
  const t = await prisma.dnttTemplate.findUniqueOrThrow({ where: { id: Number(params.id) } })
  const src = new URL(req.url).searchParams.get('f') === 'goc'
  const key = src ? t.sourceKey : t.fileKey
  if (!key) throw new HttpError(404, 'Không có file gốc')
  return downloadResponse(await readFile(key), `${t.name}${src ? '' : ' (mẫu có thẻ)'}.docx`)
})

// Ngừng dùng mẫu (giữ file để tra lại)
export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('DE_NGHI_TT', 'edit')
  await prisma.dnttTemplate.update({ where: { id: Number(params.id) }, data: { isActive: false } })
  return NextResponse.json({ ok: true })
})
