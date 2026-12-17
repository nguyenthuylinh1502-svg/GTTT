// Quy tắc chấm công bổ sung, có NGÀY BẮT ĐẦU HIỆU LỰC: áp dụng từ ngày đó về sau, cho mọi tháng
// (không cần nhập lại mỗi tháng). Quy tắc đang dùng từ trước giữ nguyên — đây chỉ là phần thay đổi / thêm mới.
// Dùng chung cho máy tính công, API, trang web và file xuất kiểm tra.

export type RuleChangeKind = 'time' | 'num' | 'days' | 'text'

export const RULE_CHANGE_KEYS: { key: string; label: string; kind: RuleChangeKind; hint: string }[] = [
  { key: 'amLatest', label: 'Sáng: check trước (giờ)', kind: 'time', hint: 'VD 09:00 — từ ngày hiệu lực, buổi sáng cần có call trước giờ này' },
  { key: 'pmFrom', label: 'Chiều: check từ (giờ)', kind: 'time', hint: 'VD 13:30' },
  { key: 'pmTo', label: 'Chiều: check đến (giờ)', kind: 'time', hint: 'VD 15:30' },
  { key: 'minCallsDay', label: 'Số call tối thiểu / ngày', kind: 'num', hint: 'Chỉ để đánh ⚠ thiếu call, không tự trừ công' },
  { key: 'minCallsSat', label: 'Số call thứ 7', kind: 'num', hint: '' },
  { key: 'minCallsSpecial', label: 'Số call ngày họp nhóm / đào tạo / giao ban', kind: 'num', hint: '' },
  { key: 'roleplayCalls', label: '1 roleplay = số call', kind: 'num', hint: '' },
  { key: 'holiday', label: 'Ngày nghỉ lễ (Tết, Giỗ Tổ, nghỉ bù…)', kind: 'days', hint: 'Ngày hiệu lực = ngày nghỉ đầu tiên; "Giá trị" = số ngày nghỉ liền (để trống = 1 ngày)' },
  { key: 'note', label: 'Quy tắc khác (chỉ ghi lại — máy không tự áp dụng)', kind: 'text', hint: 'Ghi nội dung ở ô Ghi chú. Hiện trong hướng dẫn và file xuất; ô bị ảnh hưởng thì sửa tay' },
]

export const RULE_CHANGE_LABEL = Object.fromEntries(RULE_CHANGE_KEYS.map(k => [k.key, k.label]))

/** Quy tắc bổ sung đã chuẩn hóa: from = 'YYYY-MM-DD' */
export interface RuleChange { id?: number; from: string; key: string; value: string; note?: string | null }

/** Kiểm tra giá trị theo loại; trả về lỗi (tiếng Việt) hoặc null */
export function checkRuleChange(key: string, value: string): string | null {
  const def = RULE_CHANGE_KEYS.find(k => k.key === key)
  if (!def) return 'Chọn loại quy tắc'
  const v = value.trim()
  if (def.kind === 'time' && !/^\d{1,2}:\d{2}$/.test(v)) return 'Giờ phải có dạng 09:30'
  if (def.kind === 'num' && (v === '' || isNaN(Number(v)) || Number(v) < 0)) return 'Nhập một số'
  if (def.kind === 'days' && v !== '' && (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 31)) return 'Số ngày nghỉ từ 1 đến 31'
  return null
}

const ymdLocal = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** Ngày nghỉ lễ (số ngày trong tháng) sinh ra từ các quy tắc "holiday" */
export function holidayDays(changes: RuleChange[], month: number, year: number): number[] {
  const out: number[] = []
  for (const c of changes) {
    if (c.key !== 'holiday') continue
    const [y, m, d] = c.from.split('-').map(Number)
    const n = Math.max(1, Number(c.value) || 1)
    for (let i = 0; i < n; i++) {
      const dt = new Date(y, m - 1, d + i)
      if (dt.getFullYear() === year && dt.getMonth() + 1 === month) out.push(dt.getDate())
    }
  }
  return out
}

/** Tham số quy tắc cho 1 ngày: quy tắc tháng + mọi thay đổi có ngày hiệu lực ≤ ngày đó (theo thứ tự ngày) */
export function rulesForDay<R extends Record<string, unknown>>(base: R, changes: RuleChange[], year: number, month: number, day: number): R {
  const today = ymdLocal(year, month, day)
  const active = changes.filter(c => c.key in base && c.from <= today).sort((a, b) => a.from.localeCompare(b.from) || (a.id ?? 0) - (b.id ?? 0))
  if (!active.length) return base
  const r: Record<string, unknown> = { ...base }
  for (const c of active) r[c.key] = typeof base[c.key] === 'number' ? Number(c.value) : c.value.trim()
  return r as R
}
