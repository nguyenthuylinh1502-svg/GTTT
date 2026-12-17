'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { MapPin } from 'lucide-react'
import { useApi, Alert, CardHead, Empty, PageHeader, dmy, money } from '@/components/ui'
import { ImportDocs } from '@/components/ImportDocs'
import { isBasisAppendix } from '@/lib/appendix'
import { NO_YEAR, cmpProvince, cmpYear, groupBy, provinceOf, uniq } from '@/components/group'

const yearOf = (c: any) => (c.signingDate ? String(new Date(c.signingDate).getFullYear()) : NO_YEAR)
const COLS = 9

export default function ContractsPage() {
  const sp = useSearchParams()
  const [hospitalId, setHospitalId] = useState(sp.get('hospitalId') ?? '')
  const [province, setProvince] = useState('')
  const [year, setYear] = useState('')
  const [q, setQ] = useState('')
  const hs = useApi<any[]>('/api/hospitals', [])
  const { data: all, reload, loading, error: loadErr } = useApi<any[]>('/api/contracts', [])

  const provinces = uniq(all.map(c => provinceOf(c.hospital))).sort(cmpProvince)
  const years = uniq(all.map(yearOf)).sort(cmpYear)
  const hospitalsInProvince = hs.data.filter(h => !province || provinceOf(h) === province)
  const list = all.filter(c =>
    (!province || provinceOf(c.hospital) === province) &&
    (!year || yearOf(c) === year) &&
    (!hospitalId || String(c.hospital.id) === hospitalId) &&
    (!q || `${c.contractNumber} ${c.hospital.name} ${c.category ?? ''}`.toLowerCase().includes(q.toLowerCase())),
  )
  const byProvince = groupBy(list, c => provinceOf(c.hospital), cmpProvince)

  return (
    <div className="space-y-6">
      <PageHeader title="Hợp đồng & Phụ lục" desc="Kéo thả file hợp đồng, bảng giá, phụ lục (PDF / Word / Excel) — hệ thống tự đọc và lưu. Tải lại cùng file sẽ cập nhật, không bị trùng." />

      <div className="card">
        <CardHead title="Tải file hợp đồng / phụ lục" />
        <ImportDocs hospitalId={hospitalId ? Number(hospitalId) : undefined} onDone={() => { reload(); hs.reload() }} />
      </div>

      <div className="card p-0 overflow-x-auto">
        <div className="p-4 pb-2">
          <CardHead title={`Danh sách hợp đồng (${list.length}${list.length !== all.length ? ` / ${all.length}` : ''})`} onReload={() => { reload(); hs.reload() }} loading={loading} />
          <div className="flex flex-wrap gap-2">
            <select className="input !py-1 !w-auto" value={province} onChange={e => { setProvince(e.target.value); setHospitalId('') }}>
              <option value="">Tất cả tỉnh</option>
              {provinces.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <select className="input !py-1 !w-auto" value={year} onChange={e => setYear(e.target.value)}>
              <option value="">Tất cả năm ký</option>
              {years.map(y => <option key={y} value={y}>{y === NO_YEAR ? NO_YEAR : `Năm ${y}`}</option>)}
            </select>
            <select className="input !py-1 max-w-xs" value={hospitalId} onChange={e => setHospitalId(e.target.value)}>
              <option value="">Tất cả khách hàng</option>
              {hospitalsInProvince.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            <input className="input !py-1 max-w-xs" placeholder="Tìm số HĐ / khách hàng…" value={q} onChange={e => setQ(e.target.value)} />
          </div>
        </div>
        <Alert>{loadErr}</Alert>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr><th className="p-3">Số hợp đồng</th><th>Khách hàng</th><th>Ngày ký</th><th className="text-right pr-4">Giá trị</th><th>Danh mục</th><th>Phụ lục (ghi vào Căn cứ)</th><th>Mặt hàng</th><th>Hóa đơn</th><th>Trạng thái</th></tr>
          </thead>
          <tbody>
            {byProvince.map(([prov, cs]) => (
              <ProvinceRows key={prov} prov={prov} cs={cs} />
            ))}
          </tbody>
        </table>
        {!all.length && <Empty>Chưa có hợp đồng — kéo thả file vào ô phía trên.</Empty>}
        {!!all.length && !list.length && <Empty>Không có hợp đồng nào khớp bộ lọc.</Empty>}
      </div>
    </div>
  )
}

function ProvinceRows({ prov, cs }: { prov: string; cs: any[] }) {
  const nHosp = uniq(cs.map(c => String(c.hospital.id))).length
  return (
    <>
      <tr className="border-t bg-slate-100">
        <td colSpan={COLS} className="px-3 py-2 font-semibold">
          <span className="inline-flex items-center gap-1.5"><MapPin size={15} className="text-brand-link" /> {prov}</span>
          <span className="ml-2 text-xs font-normal text-slate-500">{nHosp} khách hàng · {cs.length} hợp đồng</span>
        </td>
      </tr>
      {groupBy(cs, yearOf, cmpYear).map(([y, ys]) => (
        <YearRows key={y} y={y} cs={ys} />
      ))}
    </>
  )
}

function YearRows({ y, cs }: { y: string; cs: any[] }) {
  const total = cs.reduce((s, c) => s + (c.totalValue ?? 0), 0)
  return (
    <>
      <tr className="border-t">
        <td colSpan={COLS} className="px-3 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
          {y === NO_YEAR ? 'Chưa có ngày ký' : `Năm ${y}`} · {cs.length} hợp đồng · tổng {money(total)} đ
        </td>
      </tr>
      {cs.map(c => {
        const basis = (c.appendices ?? []).filter(isBasisAppendix)
        return (
          <tr key={c.id} className="border-t hover:bg-slate-50 align-top">
            <td className="p-3 pl-6"><Link className="text-brand-link font-medium hover:underline" href={`/hop-dong/${c.id}`}>{c.contractNumber}</Link></td>
            <td className="py-3">{c.hospital.name}</td>
            <td className="py-3">{c.signingDate ? dmy(c.signingDate) : <span className="badge-amber">thiếu ngày</span>}</td>
            <td className="py-3 text-right pr-4">{money(c.totalValue)}</td>
            <td className="py-3">{c.category}</td>
            <td className="py-3">
              {basis.length
                ? <div className="flex flex-wrap gap-1">{basis.map((a: any) => <span key={a.id} className="badge-blue" title={a.kind === 'CATALOG' ? 'Phụ lục danh mục / bảng giá' : 'Phụ lục sửa đổi'}>PL {a.appendixNumber}{a.signingDate ? ` · ${dmy(a.signingDate)}` : ' · thiếu ngày'}</span>)}</div>
                : <span className="text-xs text-slate-400">chưa có</span>}
            </td>
            <td className="py-3">{c._count.items || <span className="badge-red">0</span>}</td>
            <td className="py-3">{c._count.invoices}</td>
            <td className="py-3">{c.isActive ? <span className="badge-green">Đang dùng</span> : <span className="badge-slate">Ngừng</span>}</td>
          </tr>
        )
      })}
    </>
  )
}
