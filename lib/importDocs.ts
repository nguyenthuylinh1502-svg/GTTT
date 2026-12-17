// Nhập file hợp đồng / phụ lục HOÀN TOÀN TỰ ĐỘNG: đọc file → nhận loại → tìm/tạo khách hàng →
// tạo/cập nhật hợp đồng → ghi danh mục hàng hóa. Tải lại cùng file không gây lỗi (cập nhật đè).
import path from 'path'
import { prisma } from '@/lib/prisma'
import { extractFile } from '@/lib/parse/extract'
import { parseDocument, type CatalogRow, type ParsedDoc } from '@/lib/parse/docParser'
import { normalizeName } from '@/lib/parse/saleParser'
import { saveFile, saveFileUnique, safeName } from '@/lib/storage'
import { OWN_CATALOG, UNNUMBERED_CATALOG } from '@/lib/appendix'

export interface ImportResult {
  fileName: string
  kind: ParsedDoc['kind']
  status: 'ok' | 'need_contract' | 'error'
  message: string
  warnings: string[]
  hospitalId?: number
  hospitalName?: string
  contractId?: number
  contractNumber?: string
  appendixId?: number
  date?: string | null
  value?: number | null
  itemsCount?: number
  itemsTotal?: number
}

type InFile = { name: string; buf: Buffer }
type Opts = { contractId?: number | null; hospitalId?: number | null; user: string }

const ymd = (d?: Date | null) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : null)
const fill = <T extends Record<string, any>>(cur: T, next: Partial<T>) => {
  // chỉ điền ô đang trống — không ghi đè dữ liệu người dùng đã sửa
  const d: Partial<T> = {}
  for (const k in next) if (next[k] != null && next[k] !== '' && (cur[k] == null || cur[k] === '')) d[k] = next[k]
  return d
}
const money = (n: number) => n.toLocaleString('vi-VN')

/** "Bệnh viện Mẫu" → "BVMau"; "Trung tâm Y tế huyện X" → "TTYTX" */
export function makeShort(name: string) {
  let s = name
    .replace(/bệnh\s*viện/gi, 'BV ')
    .replace(/trung\s*tâm\s*y\s*tế/gi, 'TTYT ')
    .replace(/đa\s*khoa/gi, 'DK ')
    .replace(/\b(huyện|thị\s*xã|thành\s*phố|tỉnh|quận|khu\s*vực)\b/gi, ' ')
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  return (
    s
      .split(/[^A-Za-z0-9]+/)
      .filter(Boolean)
      .map(w => (w === w.toUpperCase() ? w : w[0].toUpperCase() + w.slice(1)))
      .join('')
      .slice(0, 30) || 'KH'
  )
}

export async function uniqueShort(base: string) {
  for (let i = 1; ; i++) {
    const s = i === 1 ? base : `${base}${i}`
    if (!(await prisma.hospital.findUnique({ where: { shortName: s } }))) return s
  }
}

function categoryOf(pkg?: string) {
  if (!pkg) return undefined
  if (/thuốc|dược\s*liệu/i.test(pkg)) return 'Thuốc'
  if (/vật\s*tư/i.test(pkg)) return 'Vật tư y tế'
  if (/hóa\s*chất|sinh\s*phẩm/i.test(pkg)) return 'Hóa chất'
  if (/thiết\s*bị/i.test(pkg)) return 'Thiết bị'
  return undefined
}

/** Tỉnh từ địa chỉ: "..., tỉnh Thái Nguyên" → "Thái Nguyên"; "...- Thị xã A- Nghệ An" → "Nghệ An" */
export function provinceOf(address?: string | null): string | undefined {
  if (!address) return undefined
  const m = address.match(/(?:tỉnh|thành\s*phố|TP\.?)\s+([^,;-]+?)\s*(?:,\s*Việt\s*Nam)?\s*$/iu)
  if (m) return m[1].trim()
  const last = address.split(/[,;]|\s[-–]\s?|-(?=\s*\p{Lu})/u).map(x => x.trim()).filter(Boolean).filter(x => !/^Việt\s*Nam$/i.test(x)).pop()
  return last && last.length <= 30 ? last.replace(/^(tỉnh|thành\s*phố|TP\.?)\s+/i, '') : undefined
}

/** Tên viết IN HOA → tìm cách viết thường của chính tên đó trong văn bản; không có thì viết hoa chữ đầu mỗi từ. */
export function properName(name: string, text = ''): string {
  if (name !== name.toLocaleUpperCase('vi')) return name
  const re = new RegExp(name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'giu')
  for (const m of text.matchAll(re)) if (m[0] !== m[0].toLocaleUpperCase('vi')) return m[0].replace(/\s+/g, ' ')
  return name.toLocaleLowerCase('vi').replace(/(^|\s)\p{L}/gu, c => c.toLocaleUpperCase('vi')).replace(/^Bệnh Viện/, 'Bệnh viện')
}

async function findOrCreateHospital(p: ParsedDoc, hint?: number | null, text = '') {
  const b = p.buyer
  let h =
    (b.taxCode && (await prisma.hospital.findFirst({ where: { taxCode: b.taxCode } }))) ||
    (b.budgetCode && (await prisma.hospital.findFirst({ where: { budgetCode: b.budgetCode } }))) ||
    null
  if (!h && b.name) {
    const key = normalizeName(b.name)
    h = (await prisma.hospital.findMany()).find(x => normalizeName(x.name) === key) ?? null
  }
  if (!h && hint) h = await prisma.hospital.findUnique({ where: { id: hint } })
  const province = provinceOf(b.address)
  const info = {
    name: b.name,
    taxCode: b.taxCode,
    budgetCode: b.budgetCode,
    address: b.address,
    bankAccount: b.bank,
    representative: b.rep,
    repTitle: b.repTitle,
    position: b.position,
    province,
  }
  if (h) {
    const d: Record<string, any> = fill(h, info)
    // Tên viết theo hợp đồng là chuẩn (VD viện được tạo trước từ file mẫu viết IN HOA)
    if (b.name && h.name !== b.name && b.name !== b.name.toLocaleUpperCase('vi') && normalizeName(h.name) === normalizeName(b.name)) d.name = b.name
    if (Object.keys(d).length) h = await prisma.hospital.update({ where: { id: h.id }, data: d })
    return { hospital: h, created: false }
  }
  if (!b.name) return { hospital: null, created: false }
  const created = await prisma.hospital.create({
    data: { ...Object.fromEntries(Object.entries(info).filter(([, v]) => v != null)), name: properName(b.name, text), shortName: await uniqueShort(makeShort(properName(b.name, text))) } as any,
  })
  return { hospital: created, created: true }
}

async function fillCompany(p: ParsedDoc) {
  const s = p.seller
  if (!s.name) return
  const cur = await prisma.company.findUnique({ where: { id: 1 } })
  const info = { name: s.name, taxCode: s.taxCode, address: s.address, phone: s.phone, email: s.email, bankAccount: s.bank, representative: s.rep, repTitle: s.repTitle, position: s.position, positionShort: s.position }
  if (!cur) await prisma.company.create({ data: { id: 1, ...info, name: s.name } })
  else if (cur.taxCode === '0100000000' || /Dược phẩm Mẫu/i.test(cur.name)) {
    // đang là dữ liệu mẫu (seed) → thay bằng thông tin thật đọc từ hợp đồng
    await prisma.company.update({ where: { id: 1 }, data: { ...info, name: s.name } })
  } else {
    // chỉ tự điền khi công ty chưa khai báo hoặc đúng là cùng công ty (cùng MST)
    if (cur.name && cur.taxCode && s.taxCode && cur.taxCode !== s.taxCode) return
    const d = fill(cur, info)
    if (Object.keys(d).length) await prisma.company.update({ where: { id: 1 }, data: d })
  }
}

/** Lưu file gốc: cùng tên với file cũ của bản ghi → ghi đè, khác → thêm mới. */
async function storeFile(dir: string, f: InFile, oldKey?: string | null) {
  const name = safeName(f.name)
  if (oldKey && path.posix.basename(oldKey) === name) {
    await saveFile(oldKey, f.buf)
    return { key: oldKey, fileName: name }
  }
  return saveFileUnique(dir, name, f.buf)
}

/** Ghi danh mục: cùng mã (hoặc cùng tên nếu không có mã) → cập nhật; mới → thêm. Không xóa dòng đã có hóa đơn. */
async function upsertItems(contractId: number, appendixId: number, rows: CatalogRow[]) {
  const existing = await prisma.catalogItem.findMany({ where: { contractId } })
  let added = 0, updated = 0
  for (const r of rows) {
    const data = {
      itemCode: r.itemCode ?? null,
      itemName: r.itemName,
      activeIngr: r.activeIngr ?? null,
      specification: r.specification ?? null,
      route: r.route ?? null,
      dosageForm: r.dosageForm ?? null,
      packing: r.packing ?? null,
      expiry: r.expiry ?? null,
      regNumber: r.regNumber ?? null,
      manufacturer: r.manufacturer ?? null,
      country: r.country ?? null,
      unit: r.unit ?? null,
      quantity: r.quantity ?? null,
      unitPrice: r.unitPrice,
    }
    const same = existing.find(e =>
      r.itemCode && e.itemCode ? e.itemCode.replace(/\s/g, '') === r.itemCode : normalizeName(e.itemName) === normalizeName(r.itemName) && (!r.unit || !e.unit || e.unit === r.unit),
    )
    if (same) {
      await prisma.catalogItem.update({ where: { id: same.id }, data: { ...data, appendixId } })
      updated++
    } else {
      await prisma.catalogItem.create({ data: { ...data, contractId, appendixId } })
      added++
    }
  }
  return { added, updated }
}

function checkTotal(p: ParsedDoc, value: number | null | undefined, warnings: string[]) {
  if (p.itemsTotal && value && Math.abs(p.itemsTotal - value) > 1) warnings.push(`Tổng tiền danh mục ${money(p.itemsTotal)} ≠ giá trị hợp đồng ${money(value)}`)
}

export async function importDocuments(files: InFile[], opts: Opts): Promise<ImportResult[]> {
  const parsed: { f: InFile; p?: ParsedDoc; text?: string; err?: string }[] = []
  for (const f of files) {
    try {
      const ex = await extractFile(f.buf, f.name)
      parsed.push({ f, p: parseDocument(ex), text: ex.text })
    } catch (e: any) {
      parsed.push({ f, err: 'Không đọc được file: ' + (e?.message ?? e) })
    }
  }
  const results: ImportResult[] = []
  const batchContracts: { id: number; number: string; value: number; hospitalId: number }[] = []

  // 1) Hợp đồng trước (để phụ lục cùng lượt gắn vào)
  for (const { f, p, text, err } of parsed) {
    if (err || !p) {
      results.push({ fileName: f.name, kind: 'UNKNOWN', status: 'error', message: err ?? 'Lỗi đọc file', warnings: [] })
      continue
    }
    if (p.kind !== 'CONTRACT') continue
    const warnings = [...p.notes]
    try {
      const { hospital, created } = await findOrCreateHospital(p, opts.hospitalId, text)
      if (!hospital) {
        results.push({ fileName: f.name, kind: p.kind, status: 'error', message: 'Không tìm thấy tên Bên mua (Chủ đầu tư) trong file', warnings })
        continue
      }
      await fillCompany(p)
      const number = p.contractNumber ?? path.parse(f.name).name
      if (!p.contractNumber) warnings.push(`Không thấy số hợp đồng trong file — tạm lấy theo tên file "${number}"`)
      if (!p.date) warnings.push('Không thấy ngày ký — bấm "Sửa" ở hợp đồng để nhập ngày')
      if (!p.value) warnings.push('Không thấy giá hợp đồng')
      const old = await prisma.contract.findUnique({ where: { hospitalId_contractNumber: { hospitalId: hospital.id, contractNumber: number } } })
      const file = await storeFile(`${hospital.shortName}/HopDong`, f, old?.fileKey)
      const data = {
        signingDate: p.date ?? old?.signingDate ?? null,
        totalValue: p.value ?? old?.totalValue ?? p.itemsTotal ?? 0,
        packageName: p.packageName ?? old?.packageName ?? null,
        category: old?.category ?? categoryOf(p.packageName) ?? null,
        contractKind: old?.contractKind ?? (p.electronic ? 'Hợp đồng điện tử' : 'Hợp đồng kinh tế'),
        buyerName: p.buyer.name ?? null,
        buyerTaxCode: p.buyer.taxCode ?? null,
        buyerAddress: p.buyer.address ?? null,
        buyerBank: p.buyer.bank ?? null,
        buyerRep: p.buyer.rep ?? null,
        buyerRepTitle: p.buyer.repTitle ?? null,
        buyerPosition: p.buyer.position ?? null,
        fileName: file.fileName,
        fileKey: file.key,
      }
      const c = old
        ? await prisma.contract.update({ where: { id: old.id }, data })
        : await prisma.contract.create({ data: { ...data, hospitalId: hospital.id, contractNumber: number } })
      // Lưu toàn văn để tra cứu (không trả về giao diện)
      await prisma.contract.update({ where: { id: c.id }, data: { extractedText: text?.slice(0, 200000) ?? null } })
      let itemsCount: number | undefined
      if (p.items.length) {
        const ap = await prisma.appendix.upsert({
          where: { contractId_appendixNumber: { contractId: c.id, appendixNumber: OWN_CATALOG } },
          update: {},
          create: { contractId: c.id, kind: 'CATALOG', appendixNumber: OWN_CATALOG, signingDate: c.signingDate, summary: 'Đọc từ file hợp đồng' },
        })
        await upsertItems(c.id, ap.id, p.items)
        itemsCount = p.items.length
        checkTotal(p, c.totalValue, warnings)
      }
      batchContracts.push({ id: c.id, number, value: c.totalValue, hospitalId: hospital.id })
      results.push({
        fileName: f.name,
        kind: p.kind,
        status: 'ok',
        message: `${old ? 'Đã cập nhật' : 'Đã tạo'} hợp đồng ${number}${created ? ` · tạo mới khách hàng "${hospital.name}" (${hospital.shortName})` : ` · khách hàng "${hospital.name}"`}`,
        warnings,
        hospitalId: hospital.id,
        hospitalName: hospital.name,
        contractId: c.id,
        contractNumber: number,
        date: ymd(c.signingDate),
        value: c.totalValue,
        itemsCount,
        itemsTotal: p.itemsTotal,
      })
    } catch (e: any) {
      results.push({ fileName: f.name, kind: p.kind, status: 'error', message: e?.message ?? String(e), warnings })
    }
  }

  // 2) Phụ lục bảng giá / phụ lục sửa đổi
  for (const { f, p } of parsed) {
    if (!p || p.kind === 'CONTRACT') continue
    const warnings = [...p.notes]
    if (p.kind === 'TEMPLATE') {
      // File 08A / BBNT đã làm → tự chuyển thành mẫu riêng của viện
      try {
        const { learnTemplate } = await import('@/lib/docs/learnTemplate')
        const r: any = await learnTemplate(f.buf, f.name, { hospitalId: opts.hospitalId })
        const what = r.docType === 'MAU_08A' ? 'mẫu 08A' : 'mẫu Biên bản nghiệm thu'
        results.push({
          fileName: f.name,
          kind: p.kind,
          status: 'ok',
          message: r.template
            ? `Đây là file ${what} → đã lưu làm ${what} riêng cho ${r.hospital?.name ?? 'mọi viện'} (tự nhận ${r.report.length} chỗ dữ liệu). Lần sau sinh file sẽ theo đúng bố cục này.${r.note ? ' ' + r.note : ''}`
            : `Đây là file ${what}. ${r.note}`,
          warnings,
          hospitalId: r.hospital?.id,
          hospitalName: r.hospital?.name,
        })
      } catch (e: any) {
        results.push({ fileName: f.name, kind: p.kind, status: 'error', message: e?.message ?? String(e), warnings })
      }
      continue
    }
    if (p.kind === 'UNKNOWN') {
      results.push({
        fileName: f.name,
        kind: p.kind,
        status: 'error',
        message: p.notes.length ? p.notes[0] : 'Không nhận ra đây là hợp đồng, bảng giá hay phụ lục (không thấy tiêu đề "HỢP ĐỒNG"/"PHỤ LỤC" hoặc bảng có cột Tên hàng + Đơn giá)',
        warnings: [],
      })
      continue
    }
    try {
      // Tìm hợp đồng để gắn
      let contract = opts.contractId ? await prisma.contract.findUnique({ where: { id: opts.contractId } }) : null
      if (!contract && p.contractNumber) {
        const list = await prisma.contract.findMany({ where: { contractNumber: p.contractNumber } })
        if (list.length === 1) contract = list[0]
      }
      if (!contract && batchContracts.length) {
        const pick =
          batchContracts.length === 1
            ? batchContracts[0]
            : batchContracts.find(b => p.itemsTotal && Math.abs(b.value - p.itemsTotal) <= 1)
        if (pick) contract = await prisma.contract.findUnique({ where: { id: pick.id } })
      }
      if (!contract && p.kind === 'CATALOG' && p.itemsTotal) {
        const list = await prisma.contract.findMany({ where: { isActive: true, totalValue: { gte: p.itemsTotal - 1, lte: p.itemsTotal + 1 } } })
        if (list.length === 1) contract = list[0]
      }
      if (!contract && opts.hospitalId) {
        contract = await prisma.contract.findFirst({ where: { hospitalId: opts.hospitalId, isActive: true }, orderBy: [{ signingDate: 'desc' }, { id: 'desc' }] })
      }
      if (!contract) {
        results.push({
          fileName: f.name,
          kind: p.kind,
          status: 'need_contract',
          message:
            `Đọc được ${p.kind === 'CATALOG' ? `${p.items.length} mặt hàng, tổng ${money(p.itemsTotal ?? 0)}` : 'phụ lục'}` +
            (p.contractNumber
              ? `, kèm theo Hợp đồng số ${p.contractNumber} — hợp đồng này chưa có trong app: đẩy file hợp đồng (có thể cùng lúc với file này), hoặc chọn hợp đồng rồi bấm "Gắn"`
              : ` nhưng chưa biết thuộc hợp đồng nào — chọn hợp đồng rồi bấm "Gắn"`),
          warnings,
          itemsCount: p.items.length,
          itemsTotal: p.itemsTotal,
        })
        continue
      }
      const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: contract.hospitalId } })
      const apNumber =
        p.appendixNumber ??
        (p.kind === 'CATALOG' ? UNNUMBERED_CATALOG : path.parse(f.name).name)
      const old = await prisma.appendix.findUnique({ where: { contractId_appendixNumber: { contractId: contract.id, appendixNumber: apNumber } } })
      const file = await storeFile(`${hospital.shortName}/PhuLuc`, f, old?.fileKey)
      const isAmend = p.kind === 'AMENDMENT'
      const data = {
        kind: p.kind === 'CATALOG' ? 'CATALOG' : 'AMENDMENT',
        signingDate: p.date ?? old?.signingDate ?? (p.kind === 'CATALOG' ? contract.signingDate : null),
        newValue: isAmend ? p.value ?? old?.newValue ?? null : null,
        buyerAddress: isAmend ? p.buyer.address ?? old?.buyerAddress ?? null : null,
        buyerBank: isAmend ? p.buyer.bank ?? old?.buyerBank ?? null : null,
        buyerRep: isAmend ? p.buyer.rep ?? old?.buyerRep ?? null : null,
        buyerRepTitle: isAmend ? p.buyer.repTitle ?? old?.buyerRepTitle ?? null : null,
        buyerPosition: isAmend ? p.buyer.position ?? old?.buyerPosition ?? null : null,
        summary: old?.summary ?? `Tự đọc từ file (${opts.user})`,
        fileName: file.fileName,
        fileKey: file.key,
      }
      const ap = old
        ? await prisma.appendix.update({ where: { id: old.id }, data })
        : await prisma.appendix.create({ data: { ...data, contractId: contract.id, appendixNumber: apNumber } })
      let msg = `${old ? 'Đã cập nhật' : 'Đã thêm'} ${p.kind === 'CATALOG' ? 'bảng giá' : 'phụ lục'} "${apNumber}" vào HĐ ${contract.contractNumber}`
      if (p.items.length) {
        const r = await upsertItems(contract.id, ap.id, p.items)
        msg += ` · ${r.added} mặt hàng mới${r.updated ? `, ${r.updated} cập nhật` : ''}`
        const effective = (await prisma.appendix.findFirst({ where: { contractId: contract.id, kind: 'AMENDMENT', newValue: { not: null } }, orderBy: { signingDate: 'desc' } }))?.newValue ?? contract.totalValue
        checkTotal(p, effective, warnings)
      }
      if (isAmend && !p.date) warnings.push('Không thấy ngày ký phụ lục — bấm "Sửa" để nhập')
      results.push({
        fileName: f.name,
        kind: p.kind,
        status: 'ok',
        message: msg,
        warnings,
        hospitalId: hospital.id,
        hospitalName: hospital.name,
        contractId: contract.id,
        contractNumber: contract.contractNumber,
        appendixId: ap.id,
        date: ymd(ap.signingDate),
        value: isAmend ? ap.newValue : p.itemsTotal,
        itemsCount: p.items.length,
        itemsTotal: p.itemsTotal,
      })
    } catch (e: any) {
      results.push({ fileName: f.name, kind: p.kind, status: 'error', message: e?.message ?? String(e), warnings })
    }
  }
  return results
}
