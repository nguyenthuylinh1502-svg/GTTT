'use client'
// Thanh tiêu đề trắng phía trên: tên trang đang mở
import { usePathname } from 'next/navigation'
import { findNav } from '@/components/nav'

export default function TopBar() {
  const { item } = findNav(usePathname())
  return (
    <div className="h-14 flex-shrink-0 bg-white border-b border-slate-200 flex items-center px-6 no-print">
      <h1 className="text-lg font-bold text-brand-ink">{item?.label ?? 'Trang'}</h1>
    </div>
  )
}
