'use client'
// Thanh menu bên trái: nền xanh navy, chia nhóm thu gọn được, mục đang mở là ô trắng
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { can, type SessionUser } from '@/lib/permissions'
import { NAV_GROUPS, isActive } from '@/components/nav'

export default function Sidebar({ user }: { user: SessionUser }) {
  const pathname = usePathname()
  const router = useRouter()
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  useEffect(() => { try { setClosed(JSON.parse(localStorage.getItem('nav-closed') || '{}')) } catch {} }, [])
  const toggle = (k: string) => setClosed(c => { const n = { ...c, [k]: !c[k] }; localStorage.setItem('nav-closed', JSON.stringify(n)); return n })
  const groups = NAV_GROUPS
    .map(g => ({ ...g, items: g.items.filter(n => (n.admin ? user.isAdmin : !n.mod || can(user, n.mod))).filter(n => n.href !== '/doi-mat-khau') }))
    .filter(g => g.items.length)

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.replace('/login')
    router.refresh()
  }

  return (
    <aside className="w-[260px] flex-shrink-0 h-full flex flex-col no-print text-white" style={{ background: 'linear-gradient(180deg, #0d2340 0%, #11345a 55%, #154b63 100%)' }}>
      <div className="px-5 py-5 flex items-center gap-3 border-b border-white/10">
        <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center font-extrabold tracking-tight">HĐ</div>
        <div className="leading-tight">
          <p className="font-extrabold text-[13px] uppercase tracking-normal whitespace-nowrap">Hợp đồng &amp; Nhân sự</p>
          <p className="text-[11px] text-blue-100/70">08A · BBNT · Chấm công GP</p>
        </div>
      </div>
      <nav className="flex-1 px-3 py-4 space-y-4 overflow-y-auto">
        {groups.map(g => (
          <div key={g.key}>
            <button onClick={() => toggle(g.key)} className="w-full flex items-center gap-2 px-2 py-1.5 text-[15px] font-bold text-white/95 hover:text-white">
              <span>{g.icon}</span><span className="flex-1 text-left">{g.label}</span>
              <span className={'text-xs text-white/60 transition-transform ' + (closed[g.key] ? '-rotate-90' : '')}>▼</span>
            </button>
            {!closed[g.key] && (
              <div className="mt-1 ml-3 pl-2 border-l border-white/15 space-y-0.5">
                {g.items.map(n => {
                  const active = isActive(n.href, pathname)
                  return (
                    <Link key={n.href} href={n.href}
                      className={'flex items-center gap-2.5 px-3 py-2 rounded-xl text-[14px] transition-all ' + (active ? 'bg-white text-[#0f2a47] font-bold shadow-md' : 'text-blue-50/85 hover:bg-white/10 hover:text-white')}>
                      <span className="w-5 text-center">{n.icon}</span>{n.label}
                    </Link>
                  )
                })}
              </div>
            )}
          </div>
        ))}
      </nav>
      <div className="px-5 py-4 border-t border-white/10">
        <p className="font-bold truncate">{user.fullName || user.phone}</p>
        <p className="text-xs text-blue-100/70 mb-2">{user.phone} · {user.isAdmin ? 'Quản trị' : 'Tài khoản con'}</p>
        <div className="flex gap-2">
          <Link href="/doi-mat-khau" className="px-2.5 py-1 rounded-lg border border-white/30 text-xs font-semibold hover:bg-white/10">Đổi mật khẩu</Link>
          <button onClick={logout} className="px-2.5 py-1 rounded-lg border border-white/30 text-xs font-semibold hover:bg-white/10">Đăng xuất</button>
        </div>
      </div>
    </aside>
  )
}
