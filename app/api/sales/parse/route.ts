// Bước 1: đọc file Sale → nhóm theo hóa đơn → khớp từng dòng với danh mục phụ lục của hợp đồng.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'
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
  const pickedHospital = num(form.get('hospitalId'))
  const fixedContractId = num(form.get('contractId'))
  const { name, buf } = await readUpload(form, 'file', ['.xlsx', '.xls', '.csv'])
  const parsed = parseSaleFile(buf)

  // Viện của từng hóa đơn: theo MST / tên khách trong file; không có thì theo viện đã chọn
  const hospitals = await prisma.hospital.findMany()
  const hospByCustomer = new Map<string, (typeof hospitals)[number] | null>()
  const findHospital = (customer?: string, tax?: string) => {
    const key = `${customer ?? ''}|${tax ?? ''}`
    if (hospByCustomer.has(key)) return hospByCustomer.get(key)!
    let h = (tax && hospitals.find(x => x.taxCode && x.taxCode === tax.replace(/\s/g, ''))) || null
    if (!h && customer) {
      const n = normalizeName(customer)
      h = hospitals.find(x => normalizeName(x.name) === n) ?? hospitals.find(x => n.length >= 8 && (normalizeName(x.name).includes(n) || n.includes(normalizeName(x.name)))) ?? null
    }
    if (!h && pickedHospital) h = hospitals.find(x => x.id === pickedHospital) ?? null
    hospByCustomer.set(key, h)
    return h
  }

  const hospIds = [...new Set(parsed.invoices.map(inv => findHospital(inv.customer, inv.customerTax)?.id).filter(Boolean) as number[])]
  const contracts = await prisma.contract.findMany({
    where: { hospitalId: { in: hospIds }, ...(fixedContractId ? { id: fixedContractId } : { isActive: true }) },
    include: { items: true },
    orderBy: [{ signingDate: 'desc' }, { id: 'desc' }],
  })
  const matchers = contracts.map(c => ({ c, match: matcher(c.items) }))
  const existing = new Set(
    (await prisma.invoice.findMany({ where: { hospitalId: { in: hospIds }, invoiceNumber: { in: parsed.invoices.map(i => i.invoiceNumber) } }, select: { hospitalId: true, invoiceNumber: true } })).map(i => `${i.hospitalId}|${i.invoiceNumber}`),
  )
  const missing = new Set<string>()

  const invoices = parsed.invoices.map(inv => {
    const h = findHospital(inv.customer, inv.customerTax)
    const mine = matchers.filter(m => h && m.c.hospitalId === h.id)
    if (!h || !mine.length) {
      if (!h) missing.add(inv.customer ?? '(không có tên khách)')
      return {
        invoiceNumber: inv.invoiceNumber, invoiceDate: inv.invoiceDate, customer: inv.customer, hospitalId: h?.id ?? null, hospitalName: h?.name ?? null,
        contractId: null, contractNumber: null, total: Math.round(inv.saleTotal ?? 0), computedTotal: 0, unmatched: inv.lines.length, exists: false, skip: true,
        problem: !h ? `Chưa có khách hàng "${inv.customer ?? ''}" — đẩy hợp đồng của viện này trước` : `${h.name} chưa có hợp đồng đang dùng`,
        lines: inv.lines.map(l => ({ catalogItemId: null, itemCode: l.itemCode ?? null, itemName: l.itemName, saleName: l.itemName, unit: l.unit ?? null, quantity: l.quantity, unitPrice: l.unitPrice ?? 0, amount: l.amount ?? 0, saleAmount: l.amount ?? null })),
      }
    }
    // Chọn hợp đồng khớp nhiều dòng hàng nhất (ưu tiên HĐ mới hơn khi bằng nhau)
    const scored = mine.map(m => ({ ...m, hits: inv.lines.filter(l => m.match(l.itemCode, l.itemName)).length }))
    const best = scored.reduce((a, b) => (b.hits > a.hits ? b : a), scored[0])
    const lines = inv.lines.map(l => {
      const cat = best.match(l.itemCode, l.itemName)
      const unitPrice = cat?.unitPrice ?? (l.amount != null && l.quantity ? l.amount / l.quantity : l.unitPrice ?? 0)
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
    const exists = existing.has(`${h.id}|${inv.invoiceNumber}`)
    return {
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      customer: inv.customer,
      hospitalId: h.id,
      hospitalName: h.name,
      contractId: best.c.id,
      contractNumber: best.c.contractNumber,
      total: inv.saleTotal != null ? Math.round(inv.saleTotal) : computed,
      computedTotal: computed,
      unmatched: lines.filter(l => !l.catalogItemId).length,
      exists,
      skip: exists,
      problem: null as string | null,
      lines,
    }
  })
  const warnings = [...parsed.warnings]
  if (missing.size) warnings.push(`Chưa có trong app: ${[...missing].join(', ')}. Đẩy file hợp đồng của các viện này ở trang Hợp đồng rồi tải lại file Sale.`)
  const tempKey = await saveTemp(name, buf)
  return NextResponse.json({
    fileName: name,
    tempKey,
    columns: parsed.columns,
    warnings,
    contracts: contracts.map(c => ({ id: c.id, contractNumber: c.contractNumber, hospitalId: c.hospitalId })),
    invoices,
  })
})
