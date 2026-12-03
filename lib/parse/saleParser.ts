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
  customerTax?: string
  saleTotal?: number // Tổng tiền theo file Sale (nếu có cột)
  lines: SaleLine[]
}

export interface SaleParseResult {
  invoices: SaleInvoice[]
  columns: Record<string, string> // trường → tên cột đã nhận
  warnings: string[]
}

// Mỗi trường: danh sách mẫu tên cột theo thứ tự ưu tiên (file xuất từ phần mềm kế toán có rất nhiều cột na ná nhau)
const COLS: Record<string, RegExp[]> = {
  invoiceNumber: [/số\s*hóa\s*đơn\s*(điện\s*tử|gtgt|vat)/, /số\s*hóa\s*đơn/, /^số\s*hđ(\s*gtgt)?$/, /^shđ$/, /invoice\s*no/, /^số\s*(ct|chứng\s*từ)$/],
  invoiceDate: [/ngày\s*hóa\s*đơn/, /^ngày\s*hđ/, /^ngày\s*(ct|chứng\s*từ|xuất|lập|bán)?$/, /invoice\s*date/, /^ngày/],
  customer: [/^tên\s*khách\s*hàng\s*hđ$/, /^tên\s*khách(\s*hàng)?$/, /^tên\s*(đơn\s*vị|kh)$/, /đơn\s*vị\s*mua/, /^khách\s*hàng$/, /customer/],
  customerTax: [/^mst$|mã\s*số\s*thuế/],
  itemCode: [/^mã\s*(hàng|hh|sp|sản\s*phẩm|thuốc|vt|vật\s*tư|mặt\s*hàng)$/, /^mã$/, /item\s*code/],
  itemName: [/^tên\s*(mặt\s*)?hàng(\s*hóa)?$/, /^tên\s*(sản\s*phẩm|thuốc|vật\s*tư|hh|sp|mặt\s*hàng)/, /tên\s*hàng/, /^tên$/, /item\s*name/, /diễn\s*giải/],
  unit: [/^đvt$/, /đơn\s*vị\s*tính/, /^đơn\s*vị$/, /^unit$/],
  quantity: [/^số\s*lượng(\s*(xuất|bán))?$/, /số\s*lượng/, /^sl$/, /qty|quantity/],
  unitPrice: [/đơn\s*giá\s*(sau|có|gồm)\s*(thuế|vat)/, /đơn\s*giá/, /giá\s*bán/, /^giá$/, /unit\s*price/],
  amount: [/phải\s*thu/, /tổng\s*(tiền|cộng)\s*(thanh\s*toán)?/, /thành\s*tiền\s*(sau|có|gồm)\s*(thuế|vat)/, /tiền\s*thanh\s*toán|^thanh\s*toán$/, /thành\s*tiền/, /doanh\s*thu/, /amount/],
}

function detectHeader(rows: unknown[][]): { index: number; map: Record<string, number> } | null {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const row = rows[i].map(c => String(c ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase())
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
    if (map.invoiceNumber != null && map.itemName != null && map.quantity != null) return { index: i, map }
  }
  return null
}

/** "C26TGP              43212" → "43212"; "0001234" giữ nguyên */
export function cleanInvoiceNo(v: unknown): string {
  const s = String(v ?? '').trim()
  const m = s.match(/^[A-Z0-9]{1,2}\d{2}[A-Z]{1,4}[\s/-]+0*(\d+)$/i) ?? s.match(/^[A-Z0-9/-]*[A-Z][A-Z0-9/-]*\s+0*(\d{1,10})$/i)
  return m ? m[1] : s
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
      if (!name || qty == null || qty === 0 || /^tổng|^cộng/i.test(name)) continue
      // Ô gộp (merge) trong Excel: số HĐ / ngày chỉ có ở dòng đầu → kế thừa dòng trên
      const no = cleanInvoiceNo(get(r, 'invoiceNumber')) || lastNo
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
        inv = { invoiceNumber: no, invoiceDate: date, customer: String(get(r, 'customer') ?? '').trim() || undefined, customerTax: String(get(r, 'customerTax') ?? '').trim() || undefined, lines: [] }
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
