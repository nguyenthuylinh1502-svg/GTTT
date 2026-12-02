import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { commitTemp, day, num, str } from '@/lib/upload'
import { readFile } from '@/lib/storage'
import { parseContractFile } from '@/lib/parse/contractParser'
import { APPENDIX_FIELDS, itemRows } from '@/lib/fields'

export const POST = handle(async (req: Request) => {
  await requireUser('HOP_DONG', 'edit')
  const b = await req.json()
  const contract = await prisma.contract.findUniqueOrThrow({ where: { id: Number(b.contractId) }, include: { hospital: true } })
  const signingDate = day(b.signingDate)
  if (!str(b.appendixNumber) || !signingDate) throw new HttpError(400, 'Cần đủ: Số phụ lục và Ngày ký')
  const kind = b.kind === 'CATALOG' ? 'CATALOG' : 'AMENDMENT'

  let file: { key: string; fileName: string } | null = null
  let extractedText: string | null = null
  if (b.tempKey) {
    file = await commitTemp(String(b.tempKey), `${contract.hospital.shortName}/HopDong`)
    extractedText = (await parseContractFile(await readFile(file.key), file.fileName, 'appendix').catch(() => null))?.text ?? null
  }
  const data: Record<string, string | null> = {}
  for (const f of APPENDIX_FIELDS) data[f] = str(b[f])
  const ap = await prisma.appendix.create({
    data: {
      ...data,
      appendixNumber: data.appendixNumber!,
      contractId: contract.id,
      kind,
      signingDate,
      newValue: num(b.newValue),
      fileName: file?.fileName,
      fileKey: file?.key,
      extractedText,
    },
  })
  const items = itemRows(b.items)
  if (items.length) {
    await prisma.catalogItem.createMany({ data: items.map(i => ({ ...i, contractId: contract.id, appendixId: ap.id })) })
  }
  return NextResponse.json(ap, { status: 201 })
})
