'use client'
// Thanh menu bên trái: chia nhóm thu gọn được, mục đang mở nổi bật; màu theo giao diện đang chọn
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { can, type SessionUser } from '@/lib/permissions'
import { NAV_GROUPS, isActive } from '@/components/nav'
import { THEMES, THEME_STORAGE, DEFAULT_THEME, applyTheme } from '@/components/theme'

export default function Sidebar({ user }: { user: SessionUser }) {
  const pathname = usePathname()
  const router = useRouter()
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const [theme, setTheme] = useState<string>(DEFAULT_THEME)
  useEffect(() => {
    try { setClosed(JSON.parse(localStorage.getItem('nav-closed') || '{}')) } catch {}
    try { setTheme(localStorage.getItem(THEME_STORAGE) || DEFAULT_THEME) } catch {}
  }, [])
  const toggle = (k: string) => setClosed(c => { const n = { ...c, [k]: !c[k] }; localStorage.setItem('nav-closed', JSON.stringify(n)); return n })
  const pick = (k: string) => { applyTheme(k); setTheme(k) }
  const groups = NAV_GROUPS
    .map(g => ({ ...g, items: g.items.filter(n => (n.admin ? user.isAdmin : !n.mod || can(user, n.mod))).filter(n => n.href !== '/doi-mat-khau') }))
    .filter(g => g.items.length)

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.replace('/login')
    router.refresh()
  }

  return (
    <aside className="side w-[260px] flex-shrink-0 h-full flex flex-col no-print">
      <div className="px-5 py-5 flex items-center gap-3 border-b side-line">
        <div className="side-logo w-10 h-10 rounded-xl flex items-center justify-center font-extrabold tracking-tight">HĐ</div>
        <div className="leading-tight">
          <p className="font-extrabold text-[13px] uppercase tracking-normal whitespace-nowrap">Hợp đồng &amp; Nhân sự</p>
          <p className="text-[11px] side-muted">08A · BBNT · Đề nghị TT · Chấm công</p>
        </div>
      </div>
      <nav className="flex-1 px-3 py-4 space-y-4 overflow-y-auto">
        {groups.map(g => (
          <div key={g.key}>
            <button onClick={() => toggle(g.key)} className="side-group w-full flex items-center gap-2 px-2 py-1.5 text-[15px] font-bold">
              <span>{g.icon}</span><span className="flex-1 text-left">{g.label}</span>
              <span className={'text-xs side-muted transition-transform ' + (closed[g.key] ? '-rotate-90' : '')}>▼</span>
            </button>
            {!closed[g.key] && (
              <div className="mt-1 ml-3 pl-2 border-l side-line space-y-0.5">
                {g.items.map(n => (
                  <Link key={n.href} href={n.href}
                    className={'side-item flex items-center gap-2.5 px-3 py-2 rounded-xl text-[14px] transition-all ' + (isActive(n.href, pathname) ? 'active' : '')}>
                    <span className="w-5 text-center">{n.icon}</span>{n.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      <div className="px-5 py-3 border-t side-line">
        <p className="text-[11px] font-bold uppercase tracking-wide side-muted mb-1.5">Giao diện</p>
        <div className="flex gap-2">
          {THEMES.map(t => (
            <button key={t.key} onClick={() => pick(t.key)} title={t.label} aria-label={'Giao diện ' + t.label}
              className={'w-7 h-7 rounded-full border-2 transition-transform hover:scale-110 ' + (theme === t.key ? 'border-amber-400 scale-110' : 'border-white/40')}
              style={{ background: `linear-gradient(135deg, ${t.swatch[0]} 50%, ${t.swatch[1]} 50%)`, boxShadow: '0 0 0 1px rgba(0,0,0,.15)' }} />
          ))}
        </div>
      </div>
      <div className="px-5 py-4 border-t side-line">
        <p className="font-bold truncate">{user.fullName || user.phone}</p>
        <p className="text-xs side-muted mb-2">{user.phone} · {user.isAdmin ? 'Quản trị' : 'Tài khoản con'}</p>
        <div className="flex gap-2">
          <Link href="/doi-mat-khau" className="side-btn">Đổi mật khẩu</Link>
          <button onClick={logout} className="side-btn">Đăng xuất</button>
        </div>
      </div>
    </aside>
  )
}
