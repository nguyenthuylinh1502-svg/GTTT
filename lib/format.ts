// Định dạng số, ngày, và đọc số tiền thành chữ tiếng Việt.

export const fmtMoney = (n: number | null | undefined) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Math.round(n ?? 0))

export const fmtQty = (n: number | null | undefined) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(n ?? 0)

const pad = (n: number) => String(n).padStart(2, '0')

/** 13/03/2026 */
export const fmtDate = (d: Date | string | null | undefined) => {
  if (!d) return ''
  const x = new Date(d)
  return `${pad(x.getDate())}/${pad(x.getMonth() + 1)}/${x.getFullYear()}`
}

/** "ngày 27 tháng 02 năm 2026" */
export const fmtDateLong = (d: Date | string | null | undefined) => {
  if (!d) return 'ngày … tháng … năm …'
  const x = new Date(d)
  return `ngày ${pad(x.getDate())} tháng ${pad(x.getMonth() + 1)} năm ${x.getFullYear()}`
}

/** "2026-03-13" theo giờ địa phương (không lệch múi giờ như toISOString) */
export const isoDay = (d: Date | string) => {
  const x = new Date(d)
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`
}

/** Đọc "dd/mm/yyyy", "dd-mm-yyyy", "yyyy-mm-dd", số serial Excel hoặc Date → Date (giờ địa phương). */
export function parseDateVN(v: unknown): Date | null {
  if (v == null || v === '') return null
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v
  if (typeof v === 'number') {
    // Excel serial date
    const ms = Math.round((v - 25569) * 86400 * 1000)
    const d = new Date(ms)
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  }
  const s = String(v).trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return new Date(+m[1], +m[2] - 1, +m[3])
  m = s.match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})/)
  if (m) return new Date(+m[3], +m[2] - 1, +m[1])
  m = s.match(/ngày\s*(\d{1,2})\s*tháng\s*(\d{1,2})\s*năm\s*(\d{4})/i)
  if (m) return new Date(+m[3], +m[2] - 1, +m[1])
  return null
}

/** "126.218.700" | "126,218,700" | "126 218 700 đồng" → 126218700 (tiền VN không có số lẻ) */
export function parseMoneyVN(v: unknown): number | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') return v
  const digits = String(v).replace(/[^\d]/g, '')
  return digits ? Number(digits) : null
}

/** Số lượng: chấp nhận "1.5", "1,5", "200" */
export function parseQty(v: unknown): number | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') return v
  let s = String(v).trim().replace(/\s/g, '')
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '') // 1.200 = một nghìn hai trăm
  else if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '') // 1,200 (kiểu Excel tiếng Anh)
  else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, '') // 1,200.5
  else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '') // 1.200,5
  s = s.replace(',', '.')
  const n = Number(s)
  return isNaN(n) ? null : n
}

// ─── Số thành chữ ──────────────────────────────────────────────────────────
const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín']

function readTriple(n: number, full: boolean): string {
  const h = Math.floor(n / 100)
  const t = Math.floor((n % 100) / 10)
  const u = n % 10
  const out: string[] = []
  if (full || h > 0) out.push(DIGITS[h], 'trăm')
  if (t === 0) {
    if (u > 0 && (full || h > 0)) out.push('lẻ')
  } else if (t === 1) {
    out.push('mười')
  } else {
    out.push(DIGITS[t], 'mươi')
  }
  if (u > 0) {
    if (u === 1 && t >= 2) out.push('mốt')
    else if (u === 5 && t >= 1) out.push('lăm')
    else if (u === 4 && t >= 2) out.push('tư')
    else out.push(DIGITS[u])
  }
  return out.join(' ')
}

/** 1140000 → "Một triệu, một trăm bốn mươi nghìn đồng" */
export function moneyToWords(amount: number): string {
  let n = Math.round(Math.abs(amount))
  if (n === 0) return 'Không đồng'
  const units = ['', 'nghìn', 'triệu', 'tỷ']
  const groups: number[] = []
  while (n > 0) {
    groups.push(n % 1000)
    n = Math.floor(n / 1000)
  }
  const parts: string[] = []
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i]
    if (g === 0) continue
    // "tỷ" lặp lại cho số rất lớn: nhóm 4 = nghìn tỷ, 5 = triệu tỷ
    const unit = i < 4 ? units[i] : [units[i % 3 || 3], 'tỷ'].join(' ')
    const text = readTriple(g, i !== groups.length - 1)
    parts.push(unit ? `${text} ${unit}` : text)
  }
  const s = parts.join(', ') + ' đồng'
  return (amount < 0 ? 'Âm ' : '') + s.charAt(0).toUpperCase() + s.slice(1)
}
