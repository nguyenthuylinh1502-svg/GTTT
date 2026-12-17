import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { day, num, str } from '@/lib/upload'
import { APPENDIX_FIELDS } from '@/lib/fields'

export const dynamic = 'force-dynamic'

/** Thêm phụ lục nhập tay (không có file) — để dòng "Căn cứ Phụ lục…" có trong 08A / BBNT */
export const POST = handle(async (req: Request) => {
  await requireUser('HOP_DONG', 'edit')
  const b = await req.json()
  const contractId = num(b.contractId)
  if (!contractId) throw new HttpError(400, 'Thiếu hợp đồng')
  const data: Record<string, unknown> = {}
  for (const f of APPENDIX_FIELDS) if (b[f] !== undefined) data[f] = str(b[f])
  if (!data.appendixNumber) throw new HttpError(400, 'Nhập số phụ lục')
  if (await prisma.appendix.findUnique({ where: { contractId_appendixNumber: { contractId, appendixNumber: String(data.appendixNumber) } } }))
    throw new HttpError(400, `Hợp đồng đã có phụ lục số ${data.appendixNumber}`)
  return NextResponse.json(
    await prisma.appendix.create({
      data: {
        ...data,
        appendixNumber: String(data.appendixNumber),
        contractId,
        kind: b.kind === 'CATALOG' ? 'CATALOG' : 'AMENDMENT',
        signingDate: day(b.signingDate),
        newValue: num(b.newValue),
      },
    }),
  )
})
