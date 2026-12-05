import { backupIfStale } from '@/lib/backup'
// Bước 2: lưu các hóa đơn người dùng đã xác nhận.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { commitTemp, day, num, str } from '@/lib/upload'

export const POST = handle(async (req: Request) => {
  const me = await requireUser('SALE', 'edit')
  await backupIfStale(6, 'truoc-nhap').catch(() => null) // giữ 1 bản an toàn trước khi ghi nhiều dữ liệu
  const b = await req.json()
  const list: any[] = Array.isArray(b.invoices) ? b.invoices : []
  if (!list.length) throw new HttpError(400, 'Không có hóa đơn nào để lưu')
  // Mỗi hóa đơn mang viện của nó (file Sale có thể gồm nhiều viện)
  const contracts = new Map((await prisma.contract.findMany({ select: { id: true, hospitalId: true } })).map(c => [c.id, c.hospitalId]))
  const firstHosp = contracts.get(num(list[0]?.contractId) ?? -1) ?? num(b.hospitalId)
  const folder = firstHosp ? (await prisma.hospital.findUnique({ where: { id: firstHosp } }))?.shortName ?? '_chung' : '_chung'
  const file = b.tempKey ? await commitTemp(String(b.tempKey), `${folder}/Sale`) : null
  const upload = await prisma.saleUpload.create({ data: { fileName: file?.fileName ?? 'nhap-tay', fileKey: file?.key, uploadedBy: me.phone } })

  let created = 0, replaced = 0, skipped = 0
  for (const inv of list) {
    const invoiceNumber = str(inv.invoiceNumber)
    const invoiceDate = day(inv.invoiceDate)
    const contractId = num(inv.contractId)
    const hospitalId = contractId ? contracts.get(contractId) : undefined
    if (!invoiceNumber || !invoiceDate || !contractId || !hospitalId) {
      skipped++
      continue
    }
    const old = await prisma.invoice.findUnique({ where: { hospitalId_invoiceNumber: { hospitalId, invoiceNumber } } })
    if (old && !b.overwrite) {
      skipped++
      continue
    }
    const lines = (Array.isArray(inv.lines) ? inv.lines : []).map((l: any) => ({
      catalogItemId: num(l.catalogItemId),
      itemCode: str(l.itemCode),
      itemName: str(l.itemName) ?? '(không tên)',
      unit: str(l.unit),
      quantity: num(l.quantity) ?? 0,
      unitPrice: num(l.unitPrice) ?? 0,
      amount: num(l.amount) ?? 0,
    }))
    const data = { hospitalId, contractId, uploadId: upload.id, invoiceNumber, invoiceDate, totalAmount: num(inv.total) ?? 0, lines: { create: lines } }
    if (old) {
      await prisma.$transaction([prisma.invoice.delete({ where: { id: old.id } }), prisma.invoice.create({ data })])
      replaced++
    } else {
      await prisma.invoice.create({ data })
      created++
    }
  }
  return NextResponse.json({ created, replaced, skipped })
})
