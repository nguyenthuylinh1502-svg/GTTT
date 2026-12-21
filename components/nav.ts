// Menu chia nhóm — dùng chung cho thanh bên (Sidebar), thanh tiêu đề (TopBar) và chip trên banner đầu trang
import type { ModuleKey } from '@/lib/permissions'

export interface NavItem { href: string; icon: string; label: string; mod?: ModuleKey; admin?: boolean }
export interface NavGroup { key: string; icon: string; label: string; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  {
    key: 'hop-dong', icon: '📂', label: 'Hợp đồng & Biểu mẫu',
    items: [
      { href: '/', icon: '📊', label: 'Tổng quan' },
      { href: '/khach-hang', icon: '🏥', label: 'Khách hàng', mod: 'KHACH_HANG' },
      { href: '/hop-dong', icon: '📄', label: 'Hợp đồng & Phụ lục', mod: 'HOP_DONG' },
      { href: '/sale', icon: '💵', label: 'Dữ liệu Sale & Tiền về', mod: 'SALE' },
      { href: '/luy-ke', icon: '📈', label: 'Lũy kế', mod: 'SALE' },
      { href: '/sinh-mau', icon: '🪄', label: 'Sinh mẫu 08A / BBNT', mod: 'SINH_MAU' },
      { href: '/de-nghi-thanh-toan', icon: '🧾', label: 'Đề nghị thanh toán', mod: 'DE_NGHI_TT' },
      { href: '/kho-file', icon: '🗂️', label: 'Kho file đã sinh', mod: 'KHO_FILE' },
      { href: '/quy-tac', icon: '📘', label: 'Quy tắc & Mẫu riêng', mod: 'QUY_TAC' },
    ],
  },
  {
    key: 'nhan-su', icon: '🗓️', label: 'Nhân sự GP',
    items: [{ href: '/cham-cong', icon: '✅', label: 'Chấm công GP', mod: 'CHAM_CONG' }],
  },
  {
    key: 'quan-tri', icon: '⚙️', label: 'Quản trị',
    items: [
      { href: '/cai-dat', icon: '🏢', label: 'Thông tin công ty', admin: true },
      { href: '/sao-luu', icon: '💾', label: 'Sao lưu dữ liệu', admin: true },
      { href: '/tai-khoan', icon: '👥', label: 'Tài khoản & Quyền', admin: true },
      { href: '/doi-mat-khau', icon: '🔑', label: 'Đổi mật khẩu' },
    ],
  },
]

export function isActive(href: string, pathname: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/')
}

/** Mục menu + nhóm của trang hiện tại */
export function findNav(pathname: string): { group?: NavGroup; item?: NavItem } {
  for (const group of NAV_GROUPS) for (const item of group.items) if (isActive(item.href, pathname)) return { group, item }
  return {}
}
