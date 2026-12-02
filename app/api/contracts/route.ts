import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { commitTemp, day, num, str } from '@/lib/upload'
import { CONTRACT_FIELDS, itemRows } from '@/lib/fields'
import { readFile } from '@/lib/storage'
import { parseContractFile } from '@/lib/parse/contractParser'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireUser()
  const hospitalId = num(new URL(req.url).searchParams.get('hospitalId'))
  const list = await prisma.contract.findMany({
    where: hospitalId ? { hospitalId } : {},
    include: { hospital: { select: { id: true, name: true, shortName: true } }, _count: { select: { appendices: true, items: true, invoices: true } } },
    orderBy: { signingDate: 'desc' },
  })
  return NextResponse.json(list)
})

// Bước 2: lưu HĐ sau khi người dùng đã kiểm tra
export const POST = handle(async (req: Request) => {
  const me = await requireUser('HOP_DONG', 'edit')
  const b = await req.json()
  const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: Number(b.hospitalId) } })
  const signingDate = day(b.signingDate)
  const totalValue = num(b.totalValue)
  if (!str(b.contractNumber) || !signingDate || totalValue == null) throw new HttpError(400, 'Cần đủ: Số hợp đồng, Ngày ký, Giá trị hợp đồng')

  let file: { key: string; fileName: string } | null = null
  let extractedText: string | null = null
  if (b.tempKey) {
    file = await commitTemp(String(b.tempKey), `${hospital.shortName}/HopDong`)
    extractedText = (await parseContractFile(await readFile(file.key), file.fileName, 'contract').catch(() => null))?.text ?? null
  }
  const data: Record<string, string | null> = {}
  for (const f of CONTRACT_FIELDS) data[f] = str(b[f])

  const contract = await prisma.contract.create({
    data: {
      ...data,
      contractNumber: data.contractNumber!,
      contractKind: data.contractKind ?? 'Hợp đồng kinh tế',
      hospitalId: hospital.id,
      signingDate,
      totalValue,
      fileName: file?.fileName,
      fileKey: file?.key,
      extractedText,
    },
  })
  // Danh mục hàng hóa đọc được trong file HĐ (nếu có) → lưu như "Phụ lục danh mục"
  const items = itemRows(b.items)
  if (items.length) {
    const ap = await prisma.appendix.create({
      data: { contractId: contract.id, kind: 'CATALOG', appendixNumber: 'Danh mục kèm HĐ', signingDate, summary: `Đọc từ file hợp đồng (${me.phone})` },
    })
    await prisma.catalogItem.createMany({ data: items.map(i => ({ ...i, contractId: contract.id, appendixId: ap.id })) })
  }
  return NextResponse.json(contract, { status: 201 })
})
