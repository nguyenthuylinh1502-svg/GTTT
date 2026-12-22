// Quy tắc chấm công bổ sung, có NGÀY BẮT ĐẦU HIỆU LỰC: áp dụng từ ngày đó về sau, cho mọi tháng
// (không cần nhập lại mỗi tháng). Quy tắc đang dùng từ trước giữ nguyên — đây chỉ là phần thay đổi / thêm mới.
// Mỗi quy tắc có PHẠM VI: tất cả / 1 nhóm / 1 tỉnh / vài mã NV.
// Dùng chung cho máy tính công, API, trang web và file xuất kiểm tra.
// Thêm loại quy tắc mới: khai báo ở RULE_CHANGE_KEYS + xử lý trong engine.ts (key trùng tên tham số DEFAULT_RULES thì tự áp dụng).

export type RuleChangeKind = 'time' | 'num' | 'bool' | 'days' | 'text'

export const RULE_CHANGE_KEYS: { key: string; label: string; kind: RuleChangeKind; hint: string }[] = [
  { key: 'amLatest', label: 'Sáng: check trước (giờ)', kind: 'time', hint: 'VD 09:00 — từ ngày hiệu lực, buổi sáng cần có call trước giờ này' },
  { key: 'pmFrom', label: 'Chiều: check từ (giờ)', kind: 'time', hint: 'VD 13:30' },
  { key: 'pmTo', label: 'Chiều: check đến (giờ)', kind: 'time', hint: 'VD 15:30' },
  { key: 'minCallsDay', label: 'Số call tối thiểu / ngày', kind: 'num', hint: 'Chỉ để đánh ⚠ thiếu call, không tự trừ công' },
  { key: 'minCallsSat', label: 'Số call thứ 7', kind: 'num', hint: '' },
  { key: 'minCallsSpecial', label: 'Số call ngày họp nhóm / đào tạo / giao ban', kind: 'num', hint: '' },
  { key: 'roleplayCalls', label: '1 roleplay = số call', kind: 'num', hint: '' },
  { key: 'minCallsAffectsWork', label: 'Thiếu call thì trừ công', kind: 'bool', hint: 'Có = máy tự bỏ buổi ít call hơn khi không đủ số call; Không = chỉ đánh ⚠ (đang dùng)' },
  { key: 'countExpired', label: 'Tính cả call "Hết hạn duyệt" / "Duyệt chậm-Hủy"', kind: 'bool', hint: 'Có = call hết hạn duyệt / duyệt chậm vẫn tính công; Không = chỉ tính call Đã duyệt / Đã đánh giá (đang dùng)' },
  { key: 'vpnrNeedReason', label: 'Call VP / nhà riêng phải có lý do mới tính', kind: 'bool', hint: 'Có = call VP / nhà riêng không thấy họp / đào tạo / roleplay / giao ban thì không tính; Không = vẫn tính, chỉ ghi chú (đang dùng)' },
  { key: 'excludeProspect', label: 'Call "Khách hàng khai phá" không tính', kind: 'bool', hint: 'Có = call ở tổ chức "Khách hàng khai phá" không tính công: không dùng để xét giờ check sáng / chiều, không đếm vào số call; Không = vẫn tính như call khách hàng' },
  { key: 'newHireOfficeDays', label: 'NV mới: số ngày đầu check tại VP vẫn tính', kind: 'num', hint: 'Đang dùng: 3 ngày' },
  { key: 'holiday', label: 'Ngày nghỉ lễ (Tết, Giỗ Tổ, nghỉ bù…)', kind: 'days', hint: 'Ngày hiệu lực = ngày nghỉ đầu tiên; "Giá trị" = số ngày nghỉ liền (để trống = 1 ngày)' },
  { key: 'meetingDay', label: 'Ngày họp / đào tạo chung', kind: 'days', hint: 'Ngày hiệu lực = ngày họp; "Giá trị" = số ngày liền. Ngày đó chỉ cần số call ngày họp, call VP / nhà riêng tính là đi họp; vẫn xét giờ check. Chọn phạm vi nếu chỉ 1 nhóm / tỉnh họp' },
  { key: 'note', label: 'Quy tắc khác (máy chưa tự áp dụng)', kind: 'text', hint: 'Loại quy tắc máy chưa có: ghi nội dung ở ô Ghi chú rồi nhắn người lập trình để thêm vào máy. Trong lúc chờ, ô bị ảnh hưởng thì sửa tay' },
]

export const RULE_CHANGE_LABEL = Object.fromEntries(RULE_CHANGE_KEYS.map(k => [k.key, k.label]))

/** Quy tắc bổ sung đã chuẩn hóa: from = 'YYYY-MM-DD'; scope: null = tất cả | "group:…" | "province:…" | "emp:NV1, NV2" */
export interface RuleChange { id?: number; from: string; key: string; value: string; note?: string | null; scope?: string | null }

export type ScopeType = 'all' | 'group' | 'province' | 'emp'
export const SCOPE_TYPES: { t: ScopeType; label: string; placeholder: string }[] = [
  { t: 'all', label: 'Tất cả nhân viên', placeholder: '' },
  { t: 'group', label: 'Một nhóm', placeholder: 'Tên nhóm như trong file call team' },
  { t: 'province', label: 'Một tỉnh', placeholder: 'VD Hà Nội' },
  { t: 'emp', label: 'Một vài nhân viên', placeholder: 'Mã NV, cách nhau dấu phẩy' },
]

/** "group:Nhóm A" → { t: 'group', v: 'Nhóm A' }; rỗng → tất cả */
export function parseScope(scope: string | null | undefined): { t: ScopeType; v: string } {
  const m = (scope ?? '').match(/^(group|province|emp):(.*)$/s)
  return m && m[2].trim() ? { t: m[1] as ScopeType, v: m[2].trim() } : { t: 'all', v: '' }
}
export function makeScope(t: ScopeType, v: string): string | null {
  const x = v.replace(/\s+/g, ' ').trim()
  return t === 'all' || !x ? null : `${t}:${x}`
}
export function scopeLabel(scope: string | null | undefined): string {
  const s = parseScope(scope)
  return s.t === 'all' ? 'Tất cả' : s.t === 'group' ? `Nhóm ${s.v}` : s.t === 'province' ? `Tỉnh ${s.v}` : `NV ${s.v}`
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim()
const empCodes = (v: string) => v.split(/[\s,;]+/).map(x => x.trim().toUpperCase()).filter(Boolean)

/** Quy tắc có áp dụng cho nhân viên này không */
export function appliesTo(c: RuleChange, emp: { code: string; group: string; province: string }): boolean {
  const s = parseScope(c.scope)
  if (s.t === 'all') return true
  if (s.t === 'emp') return empCodes(s.v).includes(emp.code.toUpperCase())
  const want = fold(s.v)
  if (s.t === 'province') return fold(emp.province) === want
  const g = fold(emp.group)
  return g === want || g.replace(/^nhom\s+/, '') === want.replace(/^nhom\s+/, '')
}

/** Kiểm tra giá trị theo loại; trả về lỗi (tiếng Việt) hoặc null */
export function checkRuleChange(key: string, value: string, scope?: string | null): string | null {
  const def = RULE_CHANGE_KEYS.find(k => k.key === key)
  if (!def) return 'Chọn loại quy tắc'
  const v = value.trim()
  if (def.kind === 'time' && !/^\d{1,2}:\d{2}$/.test(v)) return 'Giờ phải có dạng 09:30'
  if (def.kind === 'num' && (v === '' || isNaN(Number(v)) || Number(v) < 0)) return 'Nhập một số'
  if (def.kind === 'bool' && v !== 'true' && v !== 'false') return 'Chọn Có hoặc Không'
  if (def.kind === 'days' && v !== '' && (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 31)) return 'Số ngày từ 1 đến 31'
  if (scope && (scope.length > 300 || parseScope(scope).t === 'all')) return 'Phạm vi áp dụng không hợp lệ'
  return null
}

/** Giá trị hiển thị: Có / Không, "3 ngày"… */
export function valueLabel(c: Pick<RuleChange, 'key' | 'value'>): string {
  const def = RULE_CHANGE_KEYS.find(k => k.key === c.key)
  if (def?.kind === 'bool') return c.value === 'true' ? 'Có' : 'Không'
  if (def?.kind === 'days') return `${Number(c.value) > 1 ? c.value : 1} ngày`
  return c.value
}

const ymdLocal = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** Các ngày (số ngày trong tháng) sinh ra từ quy tắc dạng "ngày" (holiday | meetingDay) */
export function ruleDays(changes: RuleChange[], key: string, month: number, year: number): number[] {
  const out: number[] = []
  for (const c of changes) {
    if (c.key !== key) continue
    const [y, m, d] = c.from.split('-').map(Number)
    const n = Math.max(1, Number(c.value) || 1)
    for (let i = 0; i < n; i++) {
      const dt = new Date(y, m - 1, d + i)
      if (dt.getFullYear() === year && dt.getMonth() + 1 === month) out.push(dt.getDate())
    }
  }
  return out
}

/** Ngày nghỉ lễ (số ngày trong tháng) sinh ra từ các quy tắc "holiday" */
export const holidayDays = (changes: RuleChange[], month: number, year: number) => ruleDays(changes, 'holiday', month, year)

/** Tham số quy tắc cho 1 ngày: quy tắc tháng + mọi thay đổi có ngày hiệu lực ≤ ngày đó (theo thứ tự ngày) */
export function rulesForDay<R extends Record<string, unknown>>(base: R, changes: RuleChange[], year: number, month: number, day: number): R {
  const today = ymdLocal(year, month, day)
  const active = changes.filter(c => c.key in base && c.from <= today).sort((a, b) => a.from.localeCompare(b.from) || (a.id ?? 0) - (b.id ?? 0))
  if (!active.length) return base
  const r: Record<string, unknown> = { ...base }
  for (const c of active) r[c.key] = typeof base[c.key] === 'number' ? Number(c.value) : typeof base[c.key] === 'boolean' ? c.value === 'true' : c.value.trim()
  return r as R
}
