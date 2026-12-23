// Nhóm lý do "không đủ công" — gom các lý do chi tiết của máy thành vài nhóm lớn (user yêu cầu 23/12/2026).
// Dùng chung cho: ô trên web (rê chuột / bộ lọc), comment + sheet "Lý do" khi xuất Excel, email gửi NV.

/** Nhóm lý do của 1 buổi bị Ro */
export type ReasonGroup = 'nocall' | 'time' | 'notcount' | 'leave' | 'other'

export const REASON_GROUPS: { key: ReasonGroup; label: string; hint: string }[] = [
  { key: 'nocall', label: 'Không có call', hint: 'cả buổi không có call nào' },
  { key: 'time', label: 'Sai giờ check', hint: 'sáng check sau giờ quy định; chiều không có call trong khung giờ' },
  { key: 'notcount', label: 'Call không được tính', hint: 'có call nhưng bị hủy, quá hạn duyệt (hết hạn duyệt / duyệt chậm-hủy), khách hàng khai phá, di chuyển / thể thao / bếp ăn' },
  { key: 'leave', label: 'Nghỉ', hint: 'đơn nghỉ không lương, nghỉ phép khi chưa có phép, call team ghi nghỉ, ngày lễ khi thử việc' },
  { key: 'other', label: 'Khác', hint: 'đào tạo thứ 7 không đạt, thiếu số call (khi bật trừ công)…' },
]
export const RG_LABEL = Object.fromEntries(REASON_GROUPS.map(g => [g.key, g.label])) as Record<ReasonGroup, string>

/** Nhóm lý do của từng buổi bị Ro trong ô ngày */
export interface CellReasons { am?: ReasonGroup; pm?: ReasonGroup }

/** Nhóm lý do NV không đưa vào bảng */
export type DropGroup = 'Không có call' | 'Thực tập sinh (mã TTS)' | 'Đã nghỉ việc'
export const DROP_GROUPS: DropGroup[] = ['Không có call', 'Thực tập sinh (mã TTS)', 'Đã nghỉ việc']

/** Dòng tóm tắt nhóm lý do của 1 ô, VD "Lý do: sáng Sai giờ check · chiều Không có call" */
export function reasonLine(rg: CellReasons | undefined, v: string): string {
  if (!rg || (!rg.am && !rg.pm)) return ''
  const L = (k?: ReasonGroup) => (k ? RG_LABEL[k] ?? k : '')
  if (/\/2$/.test(v)) return `Lý do: ${L(rg.am ?? rg.pm)}` // thứ 7 nửa ngày
  if (rg.am && rg.pm) return rg.am === rg.pm ? `Lý do: ${L(rg.am)} (cả ngày)` : `Lý do: sáng ${L(rg.am)} · chiều ${L(rg.pm)}`
  return rg.am ? `Lý do: sáng ${L(rg.am)}` : `Lý do: chiều ${L(rg.pm)}`
}

/** Các nhóm lý do (không trùng) của 1 ô — để lọc / đếm */
export const cellGroups = (rg: CellReasons | undefined): ReasonGroup[] => [...new Set([rg?.am, rg?.pm].filter(Boolean) as ReasonGroup[])]
