// Nhập tay 1 hóa đơn (không cần file Sale): số HĐ, ngày, tiền; có thể kèm dòng hàng theo danh mục hợp đồng.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { day, num, str } from '@/lib/upload'

export const POST = handle(async (req: Request) => {
  const me = await requireUser('SALE', 'edit')
  const b = await req.json()
  const c = await prisma.contract.findUniqueOrThrow({ where: { id: Number(b.contractId) }, include: { items: true } })
  const invoiceNumber = str(b.invoiceNumber)?.replace(/^.*\s+0*(\d+)$/, '$1')
  const invoiceDate = day(b.invoiceDate)
  if (!invoiceNumber || !invoiceDate) throw new HttpError(400, 'Cần đủ: Số hóa đơn, Ngày hóa đơn')
  const lines = (Array.isArray(b.lines) ? b.lines : [])
    .map((l: any) => {
      const cat = c.items.find(i => i.id === Number(l.catalogItemId))
      const quantity = num(l.quantity) ?? 0
      if (!cat || !quantity) return null
      return { catalogItemId: cat.id, itemCode: cat.itemCode, itemName: cat.itemName, unit: cat.unit, quantity, unitPrice: cat.unitPrice, amount: Math.round(quantity * cat.unitPrice) }
    })
    .filter(Boolean) as any[]
  const total = num(b.total) ?? lines.reduce((s, l) => s + l.amount, 0)
  if (!total) throw new HttpError(400, 'Cần số tiền hóa đơn hoặc ít nhất 1 dòng hàng')
  const exists = await prisma.invoice.findUnique({ where: { hospitalId_invoiceNumber: { hospitalId: c.hospitalId, invoiceNumber } } })
  if (exists) throw new HttpError(409, `Hóa đơn ${invoiceNumber} đã có trong hệ thống`)
  const upload = await prisma.saleUpload.create({ data: { fileName: 'nhap-tay', uploadedBy: me.phone } })
  const inv = await prisma.invoice.create({
    data: { hospitalId: c.hospitalId, contractId: c.id, uploadId: upload.id, invoiceNumber, invoiceDate, totalAmount: total, lines: { create: lines } },
  })
  return NextResponse.json(inv, { status: 201 })
})
