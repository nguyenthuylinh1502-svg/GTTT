// Hàm dùng chung cho máy chủ và giao diện (không kéo theo thư viện Word/Excel).

export const DNTT_TAGS: [string, string][] = [
  ['{ngay_lap}', 'Ngày lập: "ngày 16 tháng 12 năm 2026"'],
  ['{khach_hang} / {khach_hang_hoa}', 'Tên khách (thường / IN HOA)'],
  ['{so_hop_dong}', 'Số hợp đồng'],
  ['{ngay_hop_dong} / {ngay_hop_dong_so}', 'Ngày ký HĐ: "ngày 02 tháng 01 năm 2026" / "02/01/2026"'],
  ['{ky}', 'Kỳ: "tháng 09 và tháng 10/2026"'],
  ['{tong}', 'Tổng tiền: "12.345.600"'],
  ['{bang_chu}', 'Tổng tiền bằng chữ: "Một trăm … đồng"'],
  ['{#hoa_don}…{/hoa_don}', 'Lặp dòng bảng hóa đơn; bên trong: {stt} {so_hd} {ngay_hd} {so_tien} {dien_giai}'],
]

const pad = (n: number) => String(n).padStart(2, '0')

/** Kỳ từ các ngày hóa đơn: "tháng 07/2026" | "tháng 09 và tháng 10/2026" | "tháng 12/2025 và tháng 01/2026" */
export function periodText(dates: string[]): string {
  const months = [...new Set(dates.map(d => d.slice(0, 7)))].sort()
  if (!months.length) return ''
  const years = new Set(months.map(m => m.slice(0, 4)))
  const one = (ym: string, withYear: boolean) => `tháng ${ym.slice(5, 7)}${withYear ? '/' + ym.slice(0, 4) : ''}`
  const parts = months.map((m, i) => one(m, years.size > 1 || i === months.length - 1))
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} và ${parts[parts.length - 1]}`
}

/** Phần tên file: "T09-10.2026" | "T07.2026" | "T12.2025-01.2026" */
export function periodShort(dates: string[]): string {
  const months = [...new Set(dates.map(d => d.slice(0, 7)))].sort()
  if (!months.length) return ''
  const first = months[0], last = months[months.length - 1]
  if (first === last) return `T${first.slice(5)}.${first.slice(0, 4)}`
  if (first.slice(0, 4) === last.slice(0, 4)) return `T${first.slice(5)}-${last.slice(5)}.${last.slice(0, 4)}`
  return `T${first.slice(5)}.${first.slice(0, 4)}-${last.slice(5)}.${last.slice(0, 4)}`
}

/** "2026-12-16" → "ngày 16 tháng 12 năm 2026" */
export function dateWords(ymd: string | null | undefined): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return 'ngày … tháng … năm …'
  const [y, m, d] = ymd.split('-')
  return `ngày ${pad(+d)} tháng ${pad(+m)} năm ${y}`
}
