// Đọc file Sale (bảng kê hóa đơn bán hàng: .xml Excel 2003 / .xlsx / .xls / .csv) cho Đề nghị thanh toán.
// Gom theo khách → theo số hóa đơn điện tử; cộng Phải thu / Đã thu / Còn phải thu của các dòng hàng.
// Nhận cột theo tên tiêu đề, không theo vị trí.
import * as XLSX from 'xlsx'
import { isoDay, parseDateVN, parseMoneyVN } from '@/lib/format'
import { foldTone } from './shared'

export interface DnttInvoice {
  raw: string // số HĐ như trong file
  display: string // "C26TXX| 12345" — cách ghi trên giấy đề nghị
  date: string // yyyy-mm-dd
  phaiThu: number
  daThu: number
  conPhaiThu: number
  note?: string // diễn giải (dòng đầu)
}

export interface DnttCustomerData {
  code: string
  name: string
  province: string // cột "Tỉnh" (giá trị gặp nhiều nhất trong các dòng của khách); '' nếu file không có
  invoices: DnttInvoice[]
}

export interface DnttParseResult {
  customers: DnttCustomerData[]
  columns: Record<string, string>
  hasRemaining: boolean // file có cột "Còn phải thu"
  warnings: string[]
}

// "Số hoá đơn" (dấu kiểu cũ) cũng nhận như "Số hóa đơn"
const norm = (c: unknown) => foldTone(String(c ?? '')).replace(/\s+/g, ' ').trim().toLowerCase()

// Mỗi trường: mẫu tên cột theo thứ tự ưu tiên
const COLS: Record<string, RegExp[]> = {
  invoice: [/^số\s*hóa\s*đơn\s*điện\s*tử$/, /số\s*hóa\s*đơn\s*(điện\s*tử|gtgt|vat)/, /^số\s*hóa\s*đơn$/, /^số\s*hđ(\s*đt|\s*gtgt)?$/, /invoice\s*no/],
  date: [/^ngày\s*hóa\s*đơn$/, /^ngày\s*hđ$/, /^ngày\s*ct$/, /^ngày\s*chứng\s*từ$/, /^ngày$/],
  codeHd: [/^mã\s*khách\s*hàng\s*hđ$/],
  code: [/^mã\s*khách(\s*hàng)?$/, /^mã\s*kh$/],
  nameHd: [/^tên\s*khách\s*hàng\s*hđ$/],
  name: [/^tên\s*khách(\s*hàng)?$/, /^tên\s*kh$/, /^khách\s*hàng$/, /đơn\s*vị\s*mua/],
  remaining: [/^còn\s*phải\s*thu$/, /còn\s*phải\s*thu/, /^còn\s*nợ$/],
  receivable: [/^phải\s*thu$/, /^tổng\s*(tiền\s*)?thanh\s*toán$/, /^tổng\s*cộng$/, /thành\s*tiền\s*(sau|có|gồm)\s*(thuế|vat)/],
  paid: [/^đã\s*thu$/, /^đã\s*thanh\s*toán$/],
  note: [/^diễn\s*giải$/],
  province: [/^tỉnh$/, /^tỉnh\s*\/\s*thành(\s*phố)?$/, /^tỉnh\s*thành$/, /^tỉnh\s*\(/],
}

function detectHeader(rows: unknown[][]) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const row = rows[i].map(norm)
    const map: Record<string, number> = {}
    const used = new Set<number>()
    for (const [field, pats] of Object.entries(COLS)) {
      for (const re of pats) {
        const j = row.findIndex((c, k) => c && !used.has(k) && re.test(c))
        if (j >= 0) {
          map[field] = j
          used.add(j)
          break
        }
      }
    }
    if (map.invoice != null && map.date != null && (map.code != null || map.codeHd != null) && (map.remaining != null || map.receivable != null)) return { index: i, map }
  }
  return null
}

/** "C26TXX              12345" → "C26TXX| 12345" (ký hiệu | số); đã có "|" hoặc chỉ có số thì giữ nguyên */
export function displayInvoiceNo(raw: string): string {
  const s = raw.replace(/\s+/g, ' ').trim()
  if (s.includes('|')) return s.replace(/\s*\|\s*/, '| ')
  const m = s.match(/^([A-Z0-9]{3,12})[\s/-]+(\d{1,10})$/i)
  return m ? `${m[1].toUpperCase()}| ${m[2]}` : s
}

const money = (v: unknown) => {
  if (typeof v === 'number') return v
  const s = String(v ?? '').trim()
  if (!s) return 0
  const neg = /^-|^\(.*\)$/.test(s)
  const n = parseMoneyVN(s) ?? 0
  return neg ? -n : n
}

export function parseDnttSale(buf: Buffer): DnttParseResult {
  const wb = XLSX.read(buf, { type: 'buffer', cellDates: false })
  const warnings: string[] = []
  for (const sheetName of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1, raw: true, defval: '' })
    const header = detectHeader(rows)
    if (!header) continue
    const { index, map } = header
    const head = rows[index].map(c => String(c ?? '').trim())
    const columns = Object.fromEntries(Object.entries(map).map(([k, j]) => [k, head[j]]))
    const get = (r: unknown[], f: string) => (map[f] != null ? r[map[f]] : undefined)

    type Acc = DnttInvoice & { order: number }
    const customers = new Map<string, { code: string; name: string; prov: Map<string, number>; inv: Map<string, Acc> }>()
    let order = 0
    for (const r of rows.slice(index + 1)) {
      const raw = String(get(r, 'invoice') ?? '').replace(/\s+/g, ' ').trim()
      const code = String(get(r, 'codeHd') ?? '').trim() || String(get(r, 'code') ?? '').trim()
      if (!raw || !code || /^(tổng|cộng)/i.test(raw)) continue
      const d = parseDateVN(get(r, 'date'))
      if (!d) {
        warnings.push(`Hóa đơn ${raw}: không đọc được ngày.`)
        continue
      }
      const name = String(get(r, 'nameHd') ?? '').trim() || String(get(r, 'name') ?? '').trim()
      let c = customers.get(code)
      if (!c) customers.set(code, (c = { code, name, prov: new Map(), inv: new Map() }))
      if (!c.name && name) c.name = name
      const prov = String(get(r, 'province') ?? '').replace(/\s+/g, ' ').trim()
      if (prov) c.prov.set(prov, (c.prov.get(prov) ?? 0) + 1)
      let inv = c.inv.get(raw)
      if (!inv) {
        const note = String(get(r, 'note') ?? '').trim() || undefined
        c.inv.set(raw, (inv = { raw, display: displayInvoiceNo(raw), date: isoDay(d), phaiThu: 0, daThu: 0, conPhaiThu: 0, note, order: order++ }))
      }
      const date = isoDay(d)
      if (date < inv.date) inv.date = date
      const pt = money(get(r, 'receivable'))
      const dt = money(get(r, 'paid'))
      inv.phaiThu += pt
      inv.daThu += dt
      inv.conPhaiThu += map.remaining != null ? money(get(r, 'remaining')) : pt - dt
    }
    if (!customers.size) continue
    const round = (n: number) => Math.round(n)
    return {
      customers: [...customers.values()].map(c => ({
        code: c.code,
        name: c.name,
        province: [...c.prov.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '',
        invoices: [...c.inv.values()]
          .sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order)
          .map(({ order: _o, ...i }) => ({ ...i, phaiThu: round(i.phaiThu), daThu: round(i.daThu), conPhaiThu: round(i.conPhaiThu) })),
      })),
      columns,
      hasRemaining: map.remaining != null,
      warnings,
    }
  }
  return {
    customers: [],
    columns: {},
    hasRemaining: false,
    warnings: ['Không nhận ra bảng dữ liệu. File Sale cần có dòng tiêu đề gồm các cột: "Số hóa đơn điện tử" (hoặc "Số hóa đơn"), "Ngày ct" (hoặc "Ngày hóa đơn"), "Mã khách", "Phải thu" / "Còn phải thu".'],
  }
}

export { periodText, periodShort, dateWords } from './shared'
