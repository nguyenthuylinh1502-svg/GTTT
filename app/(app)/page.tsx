import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { PageHeader } from '@/components/ui'
import { DOC_MODULES, getCurrentUser } from '@/lib/auth'
import { can } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

export default async function Dashboard() {
  // Người chỉ có quyền Chấm công: không hiện số liệu / tên khách hàng của phần hồ sơ
  const user = await getCurrentUser()
  if (!user || !DOC_MODULES.some(m => can(user, m))) {
    return (
      <div className="space-y-6">
        <PageHeader title="Trang chủ" desc="Bạn được cấp các chức năng ở thanh bên trái." />
        {user && can(user, 'CHAM_CONG') && (
          <Link href="/cham-cong" className="card !p-4 inline-flex items-center gap-3 hover:border-brand/40">🗓️ <span className="font-semibold">Mở Chấm công GP</span></Link>
        )}
      </div>
    )
  }
  const [company, hospitals, contracts, invoices, docs, recent] = await Promise.all([
    prisma.company.findUnique({ where: { id: 1 } }),
    prisma.hospital.count(),
    prisma.contract.count({ where: { isActive: true } }),
    prisma.invoice.count(),
    prisma.generatedDocument.count(),
    prisma.generatedDocument.findMany({ orderBy: { createdAt: 'desc' }, take: 8, include: { hospital: { select: { shortName: true } } } }),
  ])
  const steps = [
    { done: !!company?.name, href: '/cai-dat', text: 'Nhập thông tin công ty mình (bên bán) — 1 lần' },
    { done: hospitals > 0, href: '/khach-hang', text: 'Thêm khách hàng (bệnh viện): mã đơn vị, BBNT theo ngày hay theo tháng' },
    { done: contracts > 0, href: '/hop-dong', text: 'Tải file Hợp đồng + Phụ lục (PDF/Word) — hệ thống tự đọc số, ngày, giá trị, danh mục hàng' },
    { done: invoices > 0, href: '/sale', text: 'Tải file Excel dữ liệu Sale — tự nhóm theo hóa đơn, lấy số lượng' },
    { done: docs > 0, href: '/sinh-mau', text: 'Sinh Mẫu 08A (theo tháng) và BBNT (theo ngày / tháng)' },
  ]
  const stat = [
    ['🏥', 'Khách hàng', hospitals, '/khach-hang'],
    ['📄', 'Hợp đồng đang dùng', contracts, '/hop-dong'],
    ['🧾', 'Hóa đơn', invoices, '/sale'],
    ['🗂️', 'File đã sinh', docs, '/kho-file'],
  ] as const
  return (
    <div className="space-y-6">
      <PageHeader title="Báo cáo tổng quan" desc={`${company?.name ? company.name + ' · ' : ''}Hợp đồng, phụ lục, dữ liệu Sale → Mẫu 08A & Biên bản nghiệm thu · Chấm công GP`} />
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {stat.map(([icon, l, v, href]) => (
          <Link key={l} href={href} className="card !p-4 flex items-center gap-4 hover:border-brand/40 transition-colors">
            <span className="w-12 h-12 rounded-2xl bg-brand-soft flex items-center justify-center text-2xl">{icon}</span>
            <span>
              <span className="block text-xs font-bold text-slate-500 uppercase tracking-wide">{l}</span>
              <span className="block text-[28px] leading-tight font-extrabold text-brand-ink">{v.toLocaleString('vi-VN')}</span>
            </span>
          </Link>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-6">
        <div className="card">
          <h2 className="font-semibold mb-3">Các bước sử dụng</h2>
          <ol className="space-y-2 text-sm">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3 items-start">
                <span className={'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ' + (s.done ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500')}>
                  {s.done ? '✓' : i + 1}
                </span>
                <Link href={s.href} className="hover:text-brand-link hover:underline">{s.text}</Link>
              </li>
            ))}
          </ol>
        </div>
        <div className="card">
          <h2 className="font-semibold mb-3">File sinh gần đây</h2>
          {recent.length === 0 ? (
            <p className="text-sm text-slate-400">Chưa có file nào.</p>
          ) : (
            <ul className="text-sm divide-y">
              {recent.map(d => (
                <li key={d.id} className="py-1.5 flex justify-between gap-2">
                  <a className="text-brand-link hover:underline truncate" href={`/api/documents/${d.id}`}>{d.hospital.shortName} / {d.fileName}</a>
                  <span className="text-slate-400 text-xs whitespace-nowrap">{d.createdAt.toLocaleString('vi-VN')}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
