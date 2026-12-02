// Bước 1: đọc file Sale → nhóm theo hóa đơn → khớp từng dòng với danh mục phụ lục của hợp đồng.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { normalizeName, parseSaleFile } from '@/lib/parse/saleParser'
import { num, readUpload, saveTemp } from '@/lib/upload'

type Cat = { id: number; contractId: number; itemCode: string | null; itemName: string; unit: string | null; unitPrice: number }

function matcher(items: Cat[]) {
  const byCode = new Map<string, Cat>()
  const byName = new Map<string, Cat>()
  for (const c of items) {
    if (c.itemCode) byCode.set(c.itemCode.trim().toLowerCase(), c)
    byName.set(normalizeName(c.itemName), c)
  }
  return (code: string | undefined, name: string): Cat | undefined => {
    if (code && byCode.has(code.trim().toLowerCase())) return byCode.get(code.trim().toLowerCase())
    const n = normalizeName(name)
    if (byName.has(n)) return byName.get(n)
    // Tên trong Sale thường dài hơn / ngắn hơn tên trong danh mục: khớp nếu tên này chứa tên kia
    let best: Cat | undefined
    for (const [k, c] of byName) {
      if (k.length >= 4 && (n.includes(k) || k.includes(n)) && (!best || k.length > normalizeName(best.itemName).length)) best = c
    }
    return best
  }
}

export const POST = handle(async (req: Request) => {
  await requireUser('SALE', 'edit')
  const form = await req.formData()
  const hospitalId = num(form.get('hospitalId'))
  if (!hospitalId) throw new HttpError(400, 'Chưa chọn khách hàng')
  const fixedContractId = num(form.get('contractId'))
  const { name, buf } = await readUpload(form, 'file', ['.xlsx', '.xls', '.csv'])
  const parsed = parseSaleFile(buf)

  const contracts = await prisma.contract.findMany({
    where: { hospitalId, ...(fixedContractId ? { id: fixedContractId } : { isActive: true }) },
    include: { items: true },
    orderBy: { signingDate: 'desc' },
  })
  if (!contracts.length) throw new HttpError(400, 'Khách hàng này chưa có hợp đồng nào đang dùng')
  const matchers = contracts.map(c => ({ c, match: matcher(c.items) }))
  const existing = new Set(
    (await prisma.invoice.findMany({ where: { hospitalId, invoiceNumber: { in: parsed.invoices.map(i => i.invoiceNumber) } }, select: { invoiceNumber: true } })).map(i => i.invoiceNumber),
  )

  const invoices = parsed.invoices.map(inv => {
    // Chọn hợp đồng khớp nhiều dòng hàng nhất (ưu tiên HĐ mới hơn khi bằng nhau)
    const scored = matchers.map(m => ({ ...m, hits: inv.lines.filter(l => m.match(l.itemCode, l.itemName)).length }))
    const best = scored.reduce((a, b) => (b.hits > a.hits ? b : a), scored[0])
    const lines = inv.lines.map(l => {
      const cat = best.match(l.itemCode, l.itemName)
      const unitPrice = cat?.unitPrice ?? l.unitPrice ?? 0
      return {
        catalogItemId: cat?.id ?? null,
        itemCode: cat?.itemCode ?? l.itemCode ?? null,
        itemName: cat?.itemName ?? l.itemName,
        saleName: l.itemName,
        unit: cat?.unit ?? l.unit ?? null,
        quantity: l.quantity,
        unitPrice,
        amount: Math.round(l.quantity * unitPrice),
        saleAmount: l.amount ?? null,
      }
    })
    const computed = lines.reduce((s, l) => s + l.amount, 0)
    return {
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      customer: inv.customer,
      contractId: best.c.id,
      contractNumber: best.c.contractNumber,
      total: inv.saleTotal != null ? Math.round(inv.saleTotal) : computed,
      computedTotal: computed,
      unmatched: lines.filter(l => !l.catalogItemId).length,
      exists: existing.has(inv.invoiceNumber),
      lines,
    }
  })
  const tempKey = await saveTemp(name, buf)
  return NextResponse.json({
    fileName: name,
    tempKey,
    columns: parsed.columns,
    warnings: parsed.warnings,
    contracts: contracts.map(c => ({ id: c.id, contractNumber: c.contractNumber })),
    invoices,
  })
})
