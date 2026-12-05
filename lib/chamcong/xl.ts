// Tiện ích đọc Excel cho chấm công: chuẩn hóa chữ, tìm dòng tiêu đề, đọc ngày/giờ kiểu Việt Nam.
import * as XLSX from 'xlsx'

export type Row = unknown[]

/** Bỏ dấu, chữ thường, gộp khoảng trắng: "Mã  Nhân viên" → "ma nhan vien" */
export function norm(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function readBook(buf: Buffer) {
  return XLSX.read(buf, { type: 'buffer', cellDates: false, cellStyles: false })
}

/** Mảng các dòng, giữ giá trị gốc (số serial ngày giữ nguyên là số) */
export function rows(ws: XLSX.WorkSheet | undefined): Row[] {
  if (!ws || !ws['!ref']) return []
  return XLSX.utils.sheet_to_json<Row>(ws, { header: 1, raw: true, defval: '', blankrows: true })
}

/** Dòng có nhiều ô khớp nhất với các mẫu tiêu đề (trong 30 dòng đầu) */
export function findHeader(rs: Row[], patterns: RegExp[], minHits = 2, maxScan = 30): number {
  let best = -1
  let bestHits = minHits - 1
  for (let i = 0; i < Math.min(rs.length, maxScan); i++) {
    const cells = rs[i].map(norm)
    const hits = patterns.filter(p => cells.some(c => p.test(c))).length
    if (hits > bestHits) { best = i; bestHits = hits }
  }
  return best
}

/** Vị trí cột đầu tiên khớp mẫu (theo thứ tự ưu tiên các mẫu) */
export function col(header: Row, ...patterns: RegExp[]): number {
  const cells = header.map(norm)
  for (const p of patterns) {
    const i = cells.findIndex(c => p.test(c))
    if (i >= 0) return i
  }
  return -1
}

export const str = (v: unknown) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim())

/** Mã NV: "123" → "000123"; giữ nguyên mã có chữ (VD "TTS001") */
export function empCode(v: unknown): string {
  const s = str(v).replace(/\.0+$/, '')
  if (/^\d+$/.test(s)) return s.padStart(6, '0')
  return s.toUpperCase()
}

function fromSerial(n: number): Date {
  const ms = Math.round((n - 25569) * 86400 * 1000)
  const d = new Date(ms)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds())
}

/**
 * Đọc ngày: số serial Excel, Date, "dd/mm/yyyy", "dd-mm-yyyy", "yyyy-mm-dd", "d/m/yy", "dd/mm" (lấy năm mặc định).
 * Trả về Date giờ địa phương 00:00 (hoặc kèm giờ nếu có).
 */
export function parseDate(v: unknown, defYear?: number): Date | null {
  if (v == null || v === '') return null
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v
  if (typeof v === 'number') return v > 20000 && v < 80000 ? fromSerial(v) : null
  const s = String(v).trim()
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))
  // "08:00:06 02/11/2026" hoặc "02/11/2026 08:00"
  const t = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/)
  m = s.match(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{2,4})/)
  if (m) {
    let y = +m[3]
    if (y < 100) y += 2000
    return new Date(y, +m[2] - 1, +m[1], t ? +t[1] : 0, t ? +t[2] : 0, t && t[3] ? +t[3] : 0)
  }
  m = s.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/)
  if (m && defYear) return new Date(defYear, +m[2] - 1, +m[1])
  return null
}

/** "02/11, 03/11, 04/11" → [2,3,4] (chỉ lấy ngày thuộc tháng đang tính) */
export function dayList(v: unknown, month: number): number[] {
  const out: number[] = []
  for (const m of String(v ?? '').matchAll(/(\d{1,2})\s*\/\s*(\d{1,2})/g)) if (+m[2] === month) out.push(+m[1])
  return out
}

export const pad2 = (n: number) => String(n).padStart(2, '0')
export const ymd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
export const hm = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
export const minutes = (d: Date) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60
