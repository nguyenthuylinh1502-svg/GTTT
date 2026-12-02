import Link from 'next/link'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

export default async function Dashboard() {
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
    ['Khách hàng', hospitals],
    ['Hợp đồng đang dùng', contracts],
    ['Hóa đơn', invoices],
    ['File đã sinh', docs],
  ] as const
  return (
    <div className="p-6 space-y-6">
      <h1 className="text-xl font-bold">Tổng quan</h1>
      <div className="grid grid-cols-4 gap-4">
        {stat.map(([l, v]) => (
          <div key={l} className="card">
            <p className="text-xs text-slate-500 uppercase">{l}</p>
            <p className="text-2xl font-bold mt-1">{v}</p>
          </div>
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
                <Link href={s.href} className="hover:text-blue-600 hover:underline">{s.text}</Link>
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
                  <a className="text-blue-600 hover:underline truncate" href={`/api/documents/${d.id}`}>{d.hospital.shortName} / {d.fileName}</a>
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
