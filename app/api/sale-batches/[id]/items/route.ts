import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const items  = await req.json()       // array of ParsedRow
    const batchId = Number(params.id)

    // Xóa items cũ nếu có (re-upload)
    await prisma.saleItem.deleteMany({ where: { saleBatchId: batchId } })

    const created = await prisma.saleItem.createMany({
      data: items.map((item: any) => ({
        saleBatchId:  batchId,
        itemCode:     item.itemCode     ?? null,
        itemName:     item.itemName,
        specification: item.specification ?? null,
        unit:         item.unit          ?? null,
        quantity:     item.quantity,
        unitPrice:    item.unitPrice,
        amount:       item.amount,
        vatRate:      item.vatRate       ?? 0,
        vatAmount:    item.vatAmount     ?? null,
        totalWithVat: item.totalWithVat  ?? null,
        catalogRef:   item.catalogRef    ?? null,
        pageGroup:    item.pageGroup     ?? 1,
      })),
    })

    // Cập nhật totalAmount của batch
    const total = items.reduce((s: number, i: any) => s + (i.totalWithVat ?? i.amount), 0)
    await prisma.saleBatch.update({
      where: { id: batchId },
      data:  { totalAmount: Math.round(total) },
    })

    return NextResponse.json({ count: created.count }, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function GET(
  _: NextRequest,
  { params }: { params: { id: string } }
) {
  const items = await prisma.saleItem.findMany({
    where:   { saleBatchId: Number(params.id) },
    orderBy: [{ pageGroup: 'asc' }, { id: 'asc' }],
  })
  return NextResponse.json(items)
}
