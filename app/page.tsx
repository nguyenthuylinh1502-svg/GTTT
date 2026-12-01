// app/page.tsx — Dashboard
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { Building2 as Hospital, FileText, TrendingUp, FileCheck, ArrowRight, AlertTriangle } from 'lucide-react'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const [hospitals, contracts, batches, snapshots] = await Promise.all([
    prisma.hospital.count(),
    prisma.contract.count(),
    prisma.saleBatch.count({ where: { isFileDeleted: false } }),
    prisma.generatedDocumentSnapshot.count(),
  ])

  const recentSnapshots = await prisma.generatedDocumentSnapshot.findMany({
    take:    6,
    orderBy: { createdAt: 'desc' },
    include: { hospital: { select: { name: true } } },
  })

  const deletedBatches = await prisma.saleBatch.count({ where: { isFileDeleted: true } })

  const stats = [
    { label: 'Bệnh viện',   value: hospitals, icon: Hospital,   color: 'bg-violet-500', href: '/hospitals'    },
    { label: 'Hợp đồng',    value: contracts, icon: FileText,   color: 'bg-blue-500',   href: '/contracts'    },
    { label: 'Đợt Sale',    value: batches,   icon: TrendingUp, color: 'bg-amber-500',  href: '/sale-batches' },
    { label: 'Biểu mẫu đã tạo', value: snapshots, icon: FileCheck, color: 'bg-green-500', href: '/explorer'  },
  ]

  const docTypeLabel: Record<string, string> = {
    MAU_08A: 'Mẫu 08A', BBNT: 'BBNT', BBBG: 'BBBG',
  }

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Tổng quan hệ thống</h1>
        <p className="text-slate-500 text-sm mt-1">Quản lý hợp đồng & sinh biểu mẫu y tế tự động</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {stats.map(s => (
          <Link key={s.label} href={s.href}
            className="card hover:shadow-md transition-shadow flex flex-col gap-3">
            <div className={`w-10 h-10 rounded-xl ${s.color} flex items-center justify-center`}>
              <s.icon size={20} className="text-white" />
            </div>
            <div>
              <p className="text-2xl font-bold">{s.value}</p>
              <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
            </div>
          </Link>
        ))}
      </div>

      {/* Warning: đợt Sale đã xóa file (nhưng snapshot vẫn còn) */}
      {deletedBatches > 0 && (
        <div className="mb-5 flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm">
          <AlertTriangle size={16} className="text-amber-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-800">
              {deletedBatches} đợt Sale đã được xóa file gốc
            </p>
            <p className="text-amber-700 text-xs mt-0.5">
              Toàn bộ Snapshot biểu mẫu đã tạo từ các đợt này vẫn được giữ nguyên và không bị ảnh hưởng.
            </p>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-5 gap-6">
        {/* Recent snapshots */}
        <div className="lg:col-span-3 card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold">Biểu mẫu tạo gần đây</h2>
            <Link href="/explorer" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
              Xem kho <ArrowRight size={12} />
            </Link>
          </div>
          <div className="space-y-2">
            {recentSnapshots.length === 0 && (
              <p className="text-sm text-slate-400 text-center py-8">Chưa có biểu mẫu nào được tạo</p>
            )}
            {recentSnapshots.map(s => {
              const dtColor = s.documentType === 'MAU_08A' ? 'badge-blue' :
                              s.documentType === 'BBNT'    ? 'badge-green' : 'badge-amber'
              return (
                <div key={s.id} className="flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 transition-colors">
                  <div>
                    <p className="font-medium text-sm text-slate-800">{s.fileName}</p>
                    <p className="text-xs text-slate-400">{s.hospital.name}</p>
                  </div>
                  <div className="ml-auto flex items-center gap-2 flex-shrink-0">
                    <span className={dtColor}>{docTypeLabel[s.documentType] ?? s.documentType}</span>
                    {s.fileUrl && (
                      <a href={s.fileUrl} download
                        className="p-1 rounded hover:bg-blue-50 text-slate-400 hover:text-blue-600">
                        <FileCheck size={14} />
                      </a>
                    )}
                    <span className="text-xs text-slate-300">
                      {new Date(s.createdAt).toLocaleDateString('vi-VN')}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Quick actions */}
        <div className="lg:col-span-2 card">
          <h2 className="font-semibold mb-4">Thao tác nhanh</h2>
          <div className="space-y-2">
            {[
              { href: '/hospitals',    label: 'Thêm bệnh viện mới',   icon: Hospital   },
              { href: '/contracts',    label: 'Nhập hợp đồng & PL',   icon: FileText   },
              { href: '/sale-batches', label: 'Upload dữ liệu Sale',   icon: TrendingUp },
              { href: '/generate',     label: 'Sinh biểu mẫu ngay',   icon: FileCheck  },
              { href: '/note-rules',   label: 'Cấu hình quy tắc',     icon: AlertTriangle },
            ].map(a => (
              <Link key={a.href} href={a.href}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-blue-50 hover:text-blue-700 text-slate-600 transition-colors text-sm">
                <a.icon size={15} />
                {a.label}
                <ArrowRight size={13} className="ml-auto" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
