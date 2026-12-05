'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Building2, FileText, FileStack, FolderOpen, Settings, TrendingUp, BookOpen, Users, LogOut, KeyRound, LayoutDashboard, Wand2, Sigma, DatabaseBackup, CalendarCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { can, type ModuleKey, type SessionUser } from '@/lib/permissions'

const NAV: { href: string; icon: any; label: string; mod?: ModuleKey; admin?: boolean }[] = [
  { href: '/', icon: LayoutDashboard, label: 'Tổng quan' },
  { href: '/khach-hang', icon: Building2, label: 'Khách hàng', mod: 'KHACH_HANG' },
  { href: '/hop-dong', icon: FileText, label: 'Hợp đồng & Phụ lục', mod: 'HOP_DONG' },
  { href: '/sale', icon: TrendingUp, label: 'Dữ liệu Sale & Tiền về', mod: 'SALE' },
  { href: '/luy-ke', icon: Sigma, label: 'Lũy kế', mod: 'SALE' },
  { href: '/sinh-mau', icon: Wand2, label: 'Sinh mẫu 08A / BBNT', mod: 'SINH_MAU' },
  { href: '/kho-file', icon: FolderOpen, label: 'Kho file đã sinh', mod: 'KHO_FILE' },
  { href: '/quy-tac', icon: BookOpen, label: 'Quy tắc & Mẫu riêng', mod: 'QUY_TAC' },
  { href: '/cham-cong', icon: CalendarCheck, label: 'Chấm công GP', mod: 'CHAM_CONG' },
  { href: '/cai-dat', icon: Settings, label: 'Thông tin công ty', admin: true },
  { href: '/sao-luu', icon: DatabaseBackup, label: 'Sao lưu dữ liệu', admin: true },
  { href: '/tai-khoan', icon: Users, label: 'Tài khoản & Phân quyền', admin: true },
]

export default function Sidebar({ user }: { user: SessionUser }) {
  const pathname = usePathname()
  const router = useRouter()
  const items = NAV.filter(n => (n.admin ? user.isAdmin : !n.mod || can(user, n.mod)))

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.replace('/login')
    router.refresh()
  }

  return (
    <aside className="w-64 flex-shrink-0 h-full flex flex-col no-print" style={{ background: 'linear-gradient(180deg, #0f172a 0%, #1e293b 100%)' }}>
      <div className="px-5 py-4 border-b border-white/10 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-blue-500 flex items-center justify-center">
          <FileStack size={16} className="text-white" />
        </div>
        <div className="leading-tight">
          <p className="font-bold text-white text-sm">Hợp đồng & Biểu mẫu</p>
          <p className="text-xs text-slate-400">08A · BBNT</p>
        </div>
      </div>
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {items.map(({ href, icon: Icon, label }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href)
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                active ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white hover:bg-white/5',
              )}
            >
              <Icon size={16} />
              {label}
            </Link>
          )
        })}
      </nav>
      <div className="px-3 py-3 border-t border-white/10 space-y-1">
        <div className="px-3 text-xs text-slate-400">
          <p className="text-slate-200 font-medium truncate">{user.fullName || user.phone}</p>
          <p>{user.phone} · {user.isAdmin ? 'Admin' : 'Tài khoản con'}</p>
        </div>
        <Link href="/doi-mat-khau" className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-slate-400 hover:text-white hover:bg-white/5">
          <KeyRound size={15} /> Đổi mật khẩu
        </Link>
        <button onClick={logout} className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-slate-400 hover:text-white hover:bg-white/5">
          <LogOut size={15} /> Đăng xuất
        </button>
      </div>
    </aside>
  )
}
