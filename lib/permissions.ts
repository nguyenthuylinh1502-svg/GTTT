// Danh sách chức năng có thể phân quyền. Dùng chung cho server và giao diện.
export const MODULES = {
  KHACH_HANG: 'Khách hàng',
  HOP_DONG:   'Hợp đồng & Phụ lục',
  SALE:       'Dữ liệu Sale & Tiền về',
  SINH_MAU:   'Sinh mẫu 08A / BBNT',
  DE_NGHI_TT: 'Đề nghị thanh toán',
  KHO_FILE:   'Kho file đã sinh',
  QUY_TAC:    'Quy tắc lũy kế & Mẫu riêng',
  CHAM_CONG:  'Chấm công GP',
} as const

export type ModuleKey = keyof typeof MODULES
export type Level = 'view' | 'edit'
export type PermissionMap = Partial<Record<ModuleKey, Level>>

export interface SessionUser {
  id: number
  phone: string
  fullName: string | null
  isAdmin: boolean
  permissions: PermissionMap
  mustChangePw: boolean
}

export function parsePermissions(json: string | null | undefined): PermissionMap {
  try {
    const raw = JSON.parse(json || '{}')
    const out: PermissionMap = {}
    for (const k of Object.keys(MODULES) as ModuleKey[]) {
      if (raw[k] === 'view' || raw[k] === 'edit') out[k] = raw[k]
    }
    return out
  } catch {
    return {}
  }
}

export function can(user: Pick<SessionUser, 'isAdmin' | 'permissions'> | null, mod: ModuleKey, level: Level = 'view'): boolean {
  if (!user) return false
  if (user.isAdmin) return true
  const p = user.permissions[mod]
  return level === 'view' ? p === 'view' || p === 'edit' : p === 'edit'
}

export function normalizePhone(s: string): string {
  return String(s ?? '').replace(/[^\d]/g, '')
}

export function isValidPhone(s: string): boolean {
  return /^0\d{9,10}$/.test(s)
}
