// Đọc file Excel/CSV dữ liệu Sale → danh sách hóa đơn, mỗi hóa đơn gồm các dòng hàng.
// Tự nhận cột theo tên tiêu đề (không cần đúng thứ tự cột).
import * as XLSX from 'xlsx'
import { parseDateVN, parseMoneyVN, parseQty, isoDay } from '@/lib/format'

export interface SaleLine {
  itemCode?: string
  itemName: string
  unit?: string
  quantity: number
  unitPrice?: number
  amount?: number
}

export interface SaleInvoice {
  invoiceNumber: string
  invoiceDate: string // yyyy-mm-dd
  customer?: string
  saleTotal?: number // Tổng tiền theo file Sale (nếu có cột)
  lines: SaleLine[]
}

export interface SaleParseResult {
  invoices: SaleInvoice[]
  columns: Record<string, string> // trường → tên cột đã nhận
  warnings: string[]
}

const COLS: Record<string, RegExp> = {
  invoiceNumber: /(số|so)\s*(hóa|hoá|hoa)\s*đơn|^số\s*hđ$|^shđ$|invoice\s*no|ký\s*hiệu.*số|^số\s*chứng\s*từ/i,
  invoiceDate: /ngày\s*(hóa|hoá|hoa)\s*đơn|ngày\s*hđ|^ngày(\s*chứng\s*từ|\s*xuất)?$|invoice\s*date/i,
  customer: /khách\s*hàng|tên\s*kh|đơn\s*vị\s*mua|customer/i,
  itemCode: /^mã(\s*(hàng|hh|sp|sản\s*phẩm|thuốc|vt))?$|item\s*code/i,
  itemName: /tên\s*(hàng|sản\s*phẩm|thuốc|vật\s*tư|hh|sp)|^tên$|diễn\s*giải|item\s*name/i,
  unit: /đvt|đơn\s*vị\s*tính|^đơn\s*vị$|unit/i,
  quantity: /số\s*lượng|^sl$|qty|quantity/i,
  unitPrice: /đơn\s*giá|unit\s*price|^giá$/i,
  amount: /tổng\s*(tiền|cộng)|thành\s*tiền\s*(sau|có|gồm)\s*(thuế|vat)|thanh\s*toán|thành\s*tiền|amount/i,
}

function detectHeader(rows: unknown[][]): { index: number; map: Record<string, number> } | null {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const row = rows[i].map(c => String(c ?? '').trim())
    const map: Record<string, number> = {}
    for (const [field, re] of Object.entries(COLS)) {
      // Cột "thành tiền" có thể có nhiều — lấy cột cuối cùng khớp (thường là tổng sau thuế)
      const hits = row.map((c, j) => (re.test(c) ? j : -1)).filter(j => j >= 0 && !Object.values(map).includes(j))
      if (hits.length) map[field] = field === 'amount' ? hits[hits.length - 1] : hits[0]
    }
    if (map.invoiceNumber != null && map.itemName != null && map.quantity != null) return { index: i, map }
  }
  return null
}

export function parseSaleFile(buf: Buffer): SaleParseResult {
  const wb = XLSX.read(buf, { type: 'buffer', cellDates: false })
  const warnings: string[] = []
  for (const sheetName of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1, raw: true, defval: '' })
    const header = detectHeader(rows)
    if (!header) continue
    const { index, map } = header
    const headRow = rows[index].map(c => String(c ?? '').trim())
    const columns = Object.fromEntries(Object.entries(map).map(([k, j]) => [k, headRow[j]]))
    const get = (r: unknown[], f: string) => (map[f] != null ? r[map[f]] : undefined)

    const byNo = new Map<string, SaleInvoice>()
    let lastNo = '', lastDate: string | undefined
    for (const r of rows.slice(index + 1)) {
      const name = String(get(r, 'itemName') ?? '').trim()
      const qty = parseQty(get(r, 'quantity'))
      if (!name || qty == null || /^tổng|^cộng/i.test(name)) continue
      // Ô gộp (merge) trong Excel: số HĐ / ngày chỉ có ở dòng đầu → kế thừa dòng trên
      const no = String(get(r, 'invoiceNumber') ?? '').trim() || lastNo
      const d = parseDateVN(get(r, 'invoiceDate'))
      const date = d ? isoDay(d) : lastDate
      if (!no) continue
      lastNo = no
      lastDate = date
      if (!date) {
        warnings.push(`Hóa đơn ${no}: không đọc được ngày hóa đơn.`)
        continue
      }
      let inv = byNo.get(no)
      if (!inv) {
        inv = { invoiceNumber: no, invoiceDate: date, customer: String(get(r, 'customer') ?? '').trim() || undefined, lines: [] }
        byNo.set(no, inv)
      }
      const amount = parseMoneyVN(get(r, 'amount')) ?? undefined
      inv.lines.push({
        itemCode: String(get(r, 'itemCode') ?? '').trim() || undefined,
        itemName: name,
        unit: String(get(r, 'unit') ?? '').trim() || undefined,
        quantity: qty,
        unitPrice: parseMoneyVN(get(r, 'unitPrice')) ?? undefined,
        amount,
      })
      if (amount != null) inv.saleTotal = (inv.saleTotal ?? 0) + amount
    }
    if (byNo.size) return { invoices: [...byNo.values()], columns, warnings }
  }
  return {
    invoices: [],
    columns: {},
    warnings: [
      'Không nhận ra bảng dữ liệu. File cần có dòng tiêu đề gồm ít nhất các cột: "Số hóa đơn", "Ngày hóa đơn", "Tên hàng", "Số lượng".',
    ],
  }
}

/** So khớp tên hàng: bỏ dấu, viết thường, bỏ ký tự thừa. */
export function normalizeName(s: string): string {
  return s
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd')
    .toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim()
}
