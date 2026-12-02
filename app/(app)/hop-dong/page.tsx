'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useApi, Alert, CardHead, Empty, PageHeader, dmy, money } from '@/components/ui'
import { ImportDocs } from '@/components/ImportDocs'

export default function ContractsPage() {
  const sp = useSearchParams()
  const [hospitalId, setHospitalId] = useState(sp.get('hospitalId') ?? '')
  const hs = useApi<any[]>('/api/hospitals', [])
  const { data: list, reload, loading, error: loadErr } = useApi<any[]>(`/api/contracts${hospitalId ? `?hospitalId=${hospitalId}` : ''}`, [])

  return (
    <div className="p-6 space-y-6">
      <PageHeader title="Hợp đồng & Phụ lục" desc="Kéo thả file hợp đồng, bảng giá, phụ lục (PDF / Word / Excel) — hệ thống tự đọc và lưu. Tải lại cùng file sẽ cập nhật, không bị trùng." />

      <div className="card">
        <CardHead title="Tải file hợp đồng / phụ lục" />
        <ImportDocs hospitalId={hospitalId ? Number(hospitalId) : undefined} onDone={() => { reload(); hs.reload() }} />
      </div>

      <div className="card p-0 overflow-x-auto">
        <div className="p-4 pb-0">
          <CardHead title={`Danh sách hợp đồng (${list.length})`} onReload={() => { reload(); hs.reload() }} loading={loading}>
            <select className="input !py-1 max-w-xs" value={hospitalId} onChange={e => setHospitalId(e.target.value)}>
              <option value="">— Tất cả khách hàng —</option>
              {hs.data.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </CardHead>
        </div>
        <Alert>{loadErr}</Alert>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr><th className="p-3">Số hợp đồng</th><th>Khách hàng</th><th>Ngày ký</th><th className="text-right">Giá trị</th><th>Danh mục</th><th>Phụ lục</th><th>Mặt hàng</th><th>Hóa đơn</th><th>Trạng thái</th></tr>
          </thead>
          <tbody>
            {list.map(c => (
              <tr key={c.id} className="border-t hover:bg-slate-50">
                <td className="p-3"><Link className="text-blue-600 font-medium hover:underline" href={`/hop-dong/${c.id}`}>{c.contractNumber}</Link></td>
                <td>{c.hospital.name}</td>
                <td>{c.signingDate ? dmy(c.signingDate) : <span className="badge-amber">thiếu ngày</span>}</td>
                <td className="text-right">{money(c.totalValue)}</td>
                <td>{c.category}</td>
                <td>{c._count.appendices}</td>
                <td>{c._count.items || <span className="badge-red">0</span>}</td>
                <td>{c._count.invoices}</td>
                <td>{c.isActive ? <span className="badge-green">Đang dùng</span> : <span className="badge-slate">Ngừng</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <Empty>Chưa có hợp đồng — kéo thả file vào ô phía trên.</Empty>}
      </div>
    </div>
  )
}
