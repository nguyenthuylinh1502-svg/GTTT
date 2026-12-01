'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, Building2 as Hospital, FileText, FileStack,
  ClipboardList, FolderOpen, Settings, ChevronRight,
  TrendingUp, BookOpen,
} from 'lucide-react'
import { cn } from '@/lib/utils'

const NAV = [
  { href: '/',             icon: LayoutDashboard, label: 'Tổng quan'           },
  { href: '/hospitals',    icon: Hospital,        label: 'Bệnh viện / Khách hàng' },
  { href: '/contracts',    icon: FileText,        label: 'Hợp đồng & Phụ lục'  },
  { href: '/sale-batches', icon: TrendingUp,      label: 'Dữ liệu Sale'         },
  { href: '/generate',     icon: ClipboardList,   label: 'Sinh biểu mẫu'        },
  { href: '/explorer',     icon: FolderOpen,      label: 'Kho kết quả'          },
  { href: '/note-rules',   icon: BookOpen,        label: 'Quy tắc (File Note)'  },
]

export default function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="w-60 flex-shrink-0 h-full flex flex-col"
      style={{ background: 'linear-gradient(180deg, #0f172a 0%, #1e293b 100%)' }}>
      {/* Logo */}
      <div className="px-5 py-4 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-blue-500 flex items-center justify-center flex-shrink-0">
            <FileStack size={16} className="text-white" />
          </div>
          <div className="leading-tight">
            <p className="font-bold text-white text-sm">MedContract</p>
            <p className="text-xs text-slate-400">Quản lý HĐ Y tế</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-2 mb-2">Menu chính</p>
        {NAV.map(({ href, icon: Icon, label }) => {
          const active = href === '/'
            ? pathname === '/'
            : pathname.startsWith(href)
          return (
            <Link key={href} href={href}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all group',
                active
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/30'
                  : 'text-slate-400 hover:bg-white/8 hover:text-white'
              )}>
              <Icon size={16} className="flex-shrink-0" />
              <span className="flex-1 text-xs">{label}</span>
              {active && <ChevronRight size={12} className="opacity-60" />}
            </Link>
          )
        })}
      </nav>

      <div className="px-5 py-3 border-t border-white/10 text-xs text-slate-500">
        v1.0 · Medical CM
      </div>
    </aside>
  )
}
