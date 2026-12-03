// Nhận dạng file (hợp đồng / bảng giá phụ lục / phụ lục sửa đổi) và nhặt dữ liệu.
// Viết theo mẫu hợp đồng điện tử thực tế:
//   "Hợp đồng số: HD...", "I. Chủ đầu tư (sau đây gọi là Bên A)", "Tên chủ đầu tư: ...",
//   "Mã số thuế: ... Mã đơn vị QHNS: ...", "Tài khoản số: ..., \n Tại: KBNN ...",
//   "Đại diện hợp pháp: X - Chức vụ: Y", "II. Nhà thầu (sau đây gọi là Bên B)", "Giá hợp đồng: 126.218.700 đồng"
import { parseDateVN, parseMoneyVN, parseQty } from '@/lib/format'
import type { Extracted } from './extract'

export interface Party {
  name?: string
  taxCode?: string
  budgetCode?: string
  address?: string
  bank?: string
  phone?: string
  email?: string
  rep?: string
  repTitle?: string
  position?: string
}

export interface CatalogRow {
  itemCode?: string
  itemName: string
  activeIngr?: string
  specification?: string
  route?: string
  dosageForm?: string
  packing?: string
  expiry?: string
  regNumber?: string
  manufacturer?: string
  country?: string
  unit?: string
  quantity?: number
  unitPrice: number
  amount?: number
}

export type DocKind = 'CONTRACT' | 'CATALOG' | 'AMENDMENT' | 'TEMPLATE' | 'UNKNOWN'

export interface ParsedDoc {
  kind: DocKind
  contractNumber?: string // số HĐ (HĐ) hoặc số HĐ được nhắc tới (phụ lục)
  appendixNumber?: string
  date?: Date
  dateSource?: string
  value?: number // HĐ: giá HĐ; PL sửa đổi: giá trị mới
  packageName?: string
  buyer: Party
  seller: Party
  items: CatalogRow[]
  itemsTotal?: number
  notes: string[]
  electronic?: boolean
}

const clean = (s?: string | null) =>
  s?.replace(/\s+/g, ' ').replace(/^[\s:.\-–,;]+|[\s:;,\-–]+$/g, '').trim() || undefined

const LABEL = /^(I+\.|[IV]+\.|Tên|Mã|Địa\s*chỉ|Tài\s*khoản|Số\s*tài\s*khoản|Đại\s*diện|Chức\s*vụ|Số\s*điện\s*thoại|Điện\s*thoại|E-?mail|Fax|Website|Hai\s*bên|Điều\s*\d|Chúng\s*tôi|Bên\s|BÊN\s|Nhà\s*thầu|Chủ\s*đầu\s*tư|Giấy|Theo)/i

const lines = (t: string) => t.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean)

// ─── Số, ngày, giá trị ──────────────────────────────────────────────────────

function findContractNumber(text: string): string | undefined {
  const res = [
    /Hợp\s*đồng\s*(?:kinh\s*tế\s*|điện\s*tử\s*|mua\s*bán\s*|cung\s*(?:cấp|ứng)[^\n:]{0,30})?số\s*[:.]?\s*([A-Za-z0-9Đđ][\w\/\-.Đđ]{3,})/i,
    /^Số\s*[:.]\s*([A-Za-z0-9Đđ][\w\/\-.Đđ]*(?:H[ĐD]|HĐKT|HDKT)[\w\/\-.Đđ]*)/im,
    /^Số\s*[:.]\s*([A-Za-z0-9Đđ][\w\/\-.Đđ]{3,})/im,
  ]
  for (const re of res) {
    const m = text.match(re)
    if (m) return clean(m[1])?.replace(/[.,;]+$/, '')
  }
  return undefined
}

function findAppendixNumber(text: string): string | undefined {
  const m = text.slice(0, 2500).match(/PHỤ\s*LỤC(?:\s*HỢP\s*ĐỒNG)?\s*(?:SỐ|số)\s*[:.]?\s*([A-Za-z0-9Đđ][\w\/\-.Đđ]*)/i)
  return clean(m?.[1])
}

/** Ngày ký: bỏ qua các dòng "Căn cứ ..." (ngày của luật, nghị định) và các mốc hiệu lực. */
function findDate(text: string): { date?: Date; source?: string } {
  const ls = lines(text)
  const DATE = /ngày\s*\d{1,2}\s*tháng\s*\d{1,2}\s*năm\s*\d{4}|\b\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4}\b/i
  const skip = (l: string) =>
    /căn\s*cứ|luật|nghị\s*định|thông\s*tư|quyết\s*định|thông\s*báo|thỏa\s*thuận\s*khung|đến\s*(hết\s*)?ngày|kể\s*từ|hiệu\s*lực|thời\s*(gian|hạn)|hạn\s*dùng|bảo\s*hành/i.test(l)
  // Ưu tiên câu "Hôm nay, ngày ..." / "ký ngày ..." / "ngày ký"
  for (const l of ls) {
    if (/hôm\s*nay|ký\s*ngày|ngày\s*ký|lập\s*ngày|,\s*ngày\s*\d/i.test(l) && !skip(l)) {
      const m = l.match(DATE)
      const d = m && parseDateVN(m[0])
      if (d) return { date: d, source: 'trong nội dung' }
    }
  }
  for (const l of ls.slice(0, 40)) {
    if (skip(l)) continue
    const m = l.match(DATE)
    const d = m && parseDateVN(m[0])
    if (d && d.getFullYear() >= 2015) return { date: d, source: 'trong nội dung' }
  }
  return {}
}

function findMoneyAfter(text: string, labels: RegExp[]): number | undefined {
  for (const re of labels) {
    const m = text.match(re)
    if (!m) continue
    const v = parseMoneyVN(m[1].match(/\d[\d.,\s]*\d/)?.[0].replace(/\s+(?=\d{3}\b)/g, '') ?? '')
    if (v && v >= 1000) return v
  }
  return undefined
}

// ─── Hai bên ────────────────────────────────────────────────────────────────

const BUYER_HEAD = /(?:^|\n)\s*(?:[IV]+\.\s*|\d\.\s*)?(?:Chủ\s*đầu\s*tư|Bên\s*mua|BÊN\s*MUA|Bên\s*A\b|BÊN\s*A\b|Bên\s*giao\s*thầu|Đơn\s*vị\s*mua)/i
const SELLER_HEAD = /(?:^|\n)\s*(?:[IV]+\.\s*|\d\.\s*)?(?:Nhà\s*thầu|NHÀ\s*THẦU|Bên\s*bán|BÊN\s*BÁN|Bên\s*B\b|BÊN\s*B\b|Bên\s*nhận\s*thầu|Đơn\s*vị\s*cung\s*(?:cấp|ứng))/i

function blocks(text: string): { buyer: string; seller: string } {
  const b = text.search(BUYER_HEAD)
  const s = text.search(SELLER_HEAD)
  if (b < 0 && s < 0) return { buyer: '', seller: '' }
  const end = (from: number) => {
    const rest = text.slice(from + 5)
    const stop = rest.search(/\n\s*(Hai\s*bên|Điều\s*1\b|Chúng\s*tôi\s*thỏa|Sau\s*khi\s*bàn|Hôm\s*nay)/i)
    return from + 5 + (stop >= 0 ? stop : 1500)
  }
  if (b >= 0 && s > b) return { buyer: text.slice(b, s), seller: text.slice(s, end(s)) }
  if (s >= 0 && b > s) return { seller: text.slice(s, b), buyer: text.slice(b, end(b)) }
  return { buyer: b >= 0 ? text.slice(b, end(b)) : '', seller: s >= 0 ? text.slice(s, end(s)) : '' }
}

/** Lấy giá trị sau nhãn; nối thêm dòng tiếp theo nếu dòng đó không phải nhãn mới (VD tài khoản 2 dòng). */
function field(ls: string[], re: RegExp, opts: { join?: boolean } = {}): string | undefined {
  for (let i = 0; i < ls.length; i++) {
    const m = ls[i].match(re)
    if (!m) continue
    let v = m[1] ?? ''
    if (opts.join) {
      let j = i + 1
      const cont = (l: string) => /^Tại\b/i.test(l) || (/^[-–(]/.test(l) && !/^[-–]\s*(Chức|Mã\s*số|Điện|Đại|E-?mail|Fax)/i.test(l))
      while (j < ls.length && j <= i + 2 && (cont(ls[j]) || (!LABEL.test(ls[j]) && /[,\-–]$|chi\s*nhánh$|Thái$/i.test(v.trim())))) {
        const nx = ls[j].replace(/^[-–]\s*/, '')
        v = v.replace(/[,\s]+$/, '') + (/^Tại\b/i.test(ls[j]) || /^[-–]/.test(ls[j]) ? ', ' : ' ') + nx
        j++
      }
    }
    return clean(v)
  }
  return undefined
}

function parseParty(block: string, role: 'buyer' | 'seller'): Party {
  if (!block) return {}
  const ls = lines(block)
  const head = ls[0] ?? ''
  const cut = (v?: string) => clean(v?.split(/\s+[-–]\s*(?:Chức\s*vụ|Email|E-mail|Mã\s*đơn\s*vị|Fax)|\s{2,}Chức\s*vụ|\s+Chức\s*vụ\s*:/i)[0])
  let name =
    field(ls, /^Tên\s*(?:chủ\s*đầu\s*tư|nhà\s*thầu|đơn\s*vị|doanh\s*nghiệp|công\s*ty|bệnh\s*viện)?\s*:\s*(.+)$/i) ??
    field(ls, /^Tên\s*(?:chủ\s*đầu\s*tư|nhà\s*thầu|đơn\s*vị|bên\s*mua|bên\s*bán)\s+(.{4,})$/i) ??
    clean(head.split(/[:)]\s*/).slice(1).join(' ').replace(/\(.*?\)/g, ''))
  if (name && /sau\s*đây/i.test(name)) name = undefined
  const repLine = field(ls, /^(?:Đại\s*diện(?:\s*hợp\s*pháp|\s*theo\s*pháp\s*luật)?(?:\s*là)?|Người\s*đại\s*diện|Do)\s*(?:(?:ông|bà)(?:\s*\/\s*(?:ông|bà))?)?\s*:\s*(.+)$/i) ?? field(ls, /^Đại\s*diện\s*(?:là\s*)?((?:Ông|Bà)\s.+)$/i)
  let rep = cut(repLine)
  let repTitle: string | undefined
  const t = rep?.match(/^(Ông|Bà)\s+(.+)$/i)
  if (t) {
    repTitle = t[1][0].toUpperCase() + t[1].slice(1).toLowerCase()
    rep = clean(t[2])
  }
  const position = field(ls, /Chức\s*vụ\s*:?\s*(.+)$/i)
  const phoneLine = field(ls, /(?:Số\s*)?điện\s*thoại\s*:?\s*(.+)$/i)
  const email = block.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0]
  return {
    name: name ? name.replace(/\s*\(.*$/, '') : undefined,
    taxCode: block.match(/Mã\s*số\s*thuế\s*:?\s*([\d][\d\s-]{7,15}\d)/i)?.[1].replace(/\s/g, ''),
    budgetCode: role === 'buyer' ? block.match(/Mã\s*(?:số\s*)?(?:đơn\s*vị\s*)?(?:QHNS|quan\s*hệ\s*ngân\s*sách|ĐVQHNS|đơn\s*vị\s*sử\s*dụng\s*ngân\s*sách)\s*:?\s*(\d{5,})/i)?.[1] : undefined,
    address: field(ls, /^(?:Địa\s*chỉ|Trụ\s*sở)\s*:?\s*(.+)$/i, { join: true }),
    bank: field(ls, /^(?:Số\s*)?Tài\s*khoản(?:\s*số)?\s*:?\s*(.+)$/i, { join: true }),
    phone: cut(phoneLine),
    email,
    rep,
    repTitle,
    position,
  }
}

// ─── Bảng danh mục / bảng giá ────────────────────────────────────────────────

const COL: [keyof CatalogRow, RegExp][] = [
  ['itemCode', /^(mã|mã\s*(thuốc|hàng|hh|vtyt|sp|số|danh\s*mục|hàng\s*hóa))$/i],
  ['activeIngr', /hoạt\s*chất|thành\s*phần/i],
  ['itemName', /tên\s*(thuốc|hàng|sản\s*phẩm|vật\s*tư|hóa\s*chất|thương\s*mại|danh\s*mục|thiết\s*bị|hàng\s*hóa)|danh\s*mục\s*hàng|^tên$|^tên\s*gọi/i],
  ['specification', /nồng\s*độ|hàm\s*lượng|thông\s*số|đặc\s*tính/i],
  ['route', /đường\s*dùng/i],
  ['dosageForm', /dạng\s*bào\s*chế/i],
  ['packing', /quy\s*cách/i],
  ['expiry', /hạn\s*dùng|tuổi\s*thọ/i],
  ['regNumber', /sđk|gpnk|số\s*đăng\s*ký|giấy\s*phép/i],
  ['manufacturer', /cơ\s*sở\s*sản\s*xuất|nhà\s*sản\s*xuất|hãng\s*(sản\s*xuất|sx)/i],
  ['country', /nước/i],
  ['unit', /đơn\s*vị\s*tính|^đvt$|^đơn\s*vị$/i],
  ['quantity', /số\s*lượng|^sl$|khối\s*lượng/i],
  ['unitPrice', /đơn\s*giá|^giá\s*(trúng\s*thầu|bán)/i],
  ['amount', /thành\s*tiền|giá\s*trị/i],
]

/** Số lượng × đơn giá phải ≈ thành tiền; lệch (do đọc sai dấu phân cách) → tính lại từ thành tiền */
function fixQty(q: number | null, price: number, amount: number | null): number | undefined {
  if (amount && price) {
    const byAmount = amount / price
    if (q == null || Math.abs(q * price - amount) > Math.max(1, amount * 0.001)) {
      if (Math.abs(byAmount - Math.round(byAmount)) < 0.01) return Math.round(byAmount)
    }
  }
  return q ?? undefined
}

function tableRows(rows: string[][]): CatalogRow[] {
  // Dòng tiêu đề: có cột tên và cột đơn giá (xét cả tiêu đề 2 dòng gộp)
  let hi = -1
  let head: string[] = []
  const ok = (r: string[]) => r.some(c => COL[2][1].test(c)) && r.some(c => COL[13][1].test(c))
  // Ưu tiên 1 dòng tiêu đề đầy đủ; chỉ ghép 2 dòng khi không có dòng nào đủ (tránh ghép nhầm dòng tên bảng)
  for (let i = 0; i < Math.min(rows.length, 15) && hi < 0; i++) if (ok(rows[i])) (hi = i), (head = rows[i])
  for (let i = 0; i < Math.min(rows.length, 15) && hi < 0; i++) {
    const merged = rows[i].map((c, j) => [c, rows[i + 1]?.[j] ?? ''].join(' ').trim())
    if (ok(merged)) (hi = i + 1), (head = merged)
  }
  if (hi < 0) return []
  const idx: Partial<Record<keyof CatalogRow, number>> = {}
  head.forEach((h, j) => {
    for (const [k, re] of COL) {
      if (idx[k] == null && re.test(h) && !(k === 'itemName' && COL[1][1].test(h)) && !(k === 'amount' && /đơn\s*giá/i.test(h))) {
        idx[k] = j
        break
      }
    }
  })
  if (idx.itemName == null || idx.unitPrice == null) return []
  const get = (r: string[], k: keyof CatalogRow) => (idx[k] != null ? clean(r[idx[k]!]) : undefined)
  const out: CatalogRow[] = []
  for (const r of rows.slice(hi + 1)) {
    const name = get(r, 'itemName')
    const price = parseMoneyVN(get(r, 'unitPrice'))
    if (!name || !price || /^\(?\d+\)?$/.test(name) || /^(tổng|cộng)/i.test(name)) continue
    out.push({
      itemCode: get(r, 'itemCode')?.replace(/\s+/g, ''),
      itemName: name,
      activeIngr: get(r, 'activeIngr'),
      specification: get(r, 'specification'),
      route: get(r, 'route'),
      dosageForm: get(r, 'dosageForm'),
      packing: get(r, 'packing'),
      expiry: get(r, 'expiry'),
      regNumber: get(r, 'regNumber'),
      manufacturer: get(r, 'manufacturer'),
      country: get(r, 'country'),
      unit: get(r, 'unit'),
      quantity: fixQty(parseQty(get(r, 'quantity')), price, parseMoneyVN(get(r, 'amount'))),
      unitPrice: price,
      amount: parseMoneyVN(get(r, 'amount')) ?? undefined,
    })
  }
  return out
}

// ─── Hàm chính ──────────────────────────────────────────────────────────────

export function parseDocument(ex: Extracted): ParsedDoc {
  const text = ex.text
  const head = text.slice(0, 1500)
  const items = ex.tables.flatMap(tableRows)
  const notes: string[] = []
  if (ex.scanned) notes.push('File PDF là ảnh scan, không có lớp chữ — không đọc tự động được.')

  const { buyer: bBlock, seller: sBlock } = blocks(text)
  const contractNumber = findContractNumber(text)
  const isAppendixTitle = /PHỤ\s*LỤC/i.test(head.slice(0, 400))
  const isAmendment = isAppendixTitle && /(sửa\s*đổi|bổ\s*sung|điều\s*chỉnh|thay\s*đổi)/i.test(text.slice(0, 3000)) && items.length === 0
  const isContract = !isAppendixTitle && /HỢP\s*ĐỒNG/i.test(head) && (!!bBlock || !!contractNumber)

  let kind: DocKind = 'UNKNOWN'
  // File 08A / Biên bản nghiệm thu đã làm (không phải HĐ) → dùng làm mẫu
  const title = text.slice(0, 800)
  if (/BIÊN\s*BẢN\s*(BÀN\s*GIAO|NGHIỆM\s*THU|GIAO\s*NHẬN)|BẢNG\s*XÁC\s*ĐỊNH\s*GIÁ\s*TRỊ|Mẫu\s*số\s*08|ĐỀ\s*NGHỊ\s*THANH\s*TOÁN/iu.test(title)) kind = 'TEMPLATE'
  else if (isContract) kind = 'CONTRACT'
  else if (isAmendment) kind = 'AMENDMENT'
  else if (items.length) kind = 'CATALOG'
  else if (isAppendixTitle) kind = 'AMENDMENT'

  let { date, source } = findDate(text)
  if (!date && ex.signedDate && kind !== 'CATALOG') {
    date = ex.signedDate
    source = 'theo ngày ký số của file PDF'
  }
  const itemsTotal = items.length ? items.reduce((s, i) => s + (i.amount ?? (i.quantity ?? 0) * i.unitPrice), 0) : undefined

  const value =
    kind === 'AMENDMENT'
      ? findMoneyAfter(text, [/(?:giá\s*trị\s*hợp\s*đồng|giá\s*hợp\s*đồng)[^:\n]{0,60}(?:thành|sau\s*(?:khi\s*)?điều\s*chỉnh|mới)[^:\d]{0,20}:?\s*([\d][\d.,\s]*)/i, /tổng\s*giá\s*trị[^:\n]{0,60}:\s*([\d][\d.,\s]*)/i])
      : findMoneyAfter(text, [
          /giá\s*hợp\s*đồng\s*:?\s*([\d][\d.,\s]*)/i,
          /giá\s*trị\s*(?:của\s*)?hợp\s*đồng[^:\d\n]{0,60}:?\s*([\d][\d.,\s]*)/i,
          /tổng\s*giá\s*trị[^:\d\n]{0,60}:?\s*([\d][\d.,\s]*)/i,
          /tổng\s*cộng[^:\d\n]{0,30}:?\s*([\d][\d.,\s]*)/i,
        ])

  return {
    kind,
    contractNumber,
    appendixNumber: kind === 'AMENDMENT' ? findAppendixNumber(text) : undefined,
    date,
    dateSource: source,
    value: value ?? (kind === 'CATALOG' ? itemsTotal : undefined),
    packageName: clean(text.match(/Gói\s*thầu\s*(?:số\s*\d+)?\s*:\s*([^\n]+)/i)?.[1] ?? text.slice(0, 600).match(/\n\s*(Gói\s*thầu[^\n]{3,80})/i)?.[1]),
    buyer: parseParty(bBlock, 'buyer'),
    seller: parseParty(sBlock, 'seller'),
    items,
    itemsTotal,
    notes,
    electronic: /HỢP\s*ĐỒNG\s*ĐIỆN\s*TỬ/i.test(head) || !!ex.signedDate,
  }
}
