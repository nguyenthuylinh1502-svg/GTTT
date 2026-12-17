'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Plus, Pencil, Trash2, MapPin } from 'lucide-react'
import { api, useApi, Alert, RefreshButton, Empty, Field, Modal, PageHeader } from '@/components/ui'
import { cmpProvince, groupBy, provinceOf, uniq } from '@/components/group'

type H = Record<string, any> & { id?: number; _count?: { contracts: number; invoices: number; documents: number } }

const FIELDS: [string, string, string?][] = [
  ['name', 'Tên khách hàng / Đơn vị sử dụng ngân sách *', 'VD: Bệnh viện Đa khoa huyện A'],
  ['shortName', 'Tên viết tắt (không dấu) *', 'Dùng đặt tên thư mục, VD: BVDKHuyenA'],
  ['province', 'Tỉnh / Thành phố', 'Dùng để nhóm khách hàng, hợp đồng, file theo tỉnh'],
  ['budgetCode', 'Mã đơn vị (Mục 2 mẫu 08A)'],
  ['sourceCode', 'Mã nguồn'],
  ['ctmtqgCode', 'Mã CTMTQG, Dự án ODA'],
  ['taxCode', 'Mã số thuế'],
  ['address', 'Địa chỉ'],
  ['bankAccount', 'Tài khoản', 'VD: 3716.2.1017236.00000, Tại: KBNN khu vực VII - ...'],
  ['repTitle', 'Xưng hô người đại diện', 'Ông / Bà'],
  ['representative', 'Người đại diện'],
  ['position', 'Chức vụ'],
]

export default function HospitalsPage() {
  const { data: list, reload, loading, error: loadErr } = useApi<H[]>('/api/hospitals', [])
  const [edit, setEdit] = useState<H | null>(null)
  const [error, setError] = useState('')
  const [province, setProvince] = useState('')
  const provinces = uniq(list.map(h => provinceOf(h))).sort(cmpProvince)
  const groups = groupBy(list.filter(h => !province || provinceOf(h) === province), h => provinceOf(h), cmpProvince)

  async function save() {
    setError('')
    try {
      if (edit!.id) await api(`/api/hospitals/${edit!.id}`, { method: 'PATCH', body: edit })
      else await api('/api/hospitals', { body: edit })
      setEdit(null)
      reload()
    } catch (e: any) {
      setError(e.message)
    }
  }
  async function remove(h: H) {
    if (!confirm(`Xóa khách hàng ${h.name}?`)) return
    try {
      await api(`/api/hospitals/${h.id}`, { method: 'DELETE' })
      reload()
    } catch (e: any) {
      alert(e.message)
    }
  }

  return (
    <div>
      <PageHeader title="Khách hàng" desc="Thông tin bên mua mặc định. Nếu hợp đồng / phụ lục ghi khác (đổi địa chỉ, thêm số tài khoản…) thì mẫu sẽ lấy theo hợp đồng và phụ lục gần nhất.">
        <select className="input !w-auto" value={province} onChange={e => setProvince(e.target.value)}>
          <option value="">Tất cả tỉnh ({list.length})</option>
          {provinces.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <RefreshButton onClick={reload} loading={loading} />
        <button className="btn-primary" onClick={() => { setError(''); setEdit({ bbntMode: 'DAY', province: province || undefined }) }}><Plus size={16} /> Thêm khách hàng</button>
      </PageHeader>
      <Alert>{loadErr}</Alert>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr><th className="p-3">Tên</th><th>Viết tắt</th><th>Mã đơn vị</th><th>BBNT</th><th>Hợp đồng</th><th>Hóa đơn</th><th>File đã sinh</th><th /></tr>
          </thead>
          <tbody>
            {groups.map(([prov, hs]) => [
              <tr key={'p-' + prov} className="border-t bg-slate-100">
                <td colSpan={8} className="px-3 py-2 font-semibold">
                  <span className="inline-flex items-center gap-1.5"><MapPin size={15} className="text-brand-link" /> {prov}</span>
                  <span className="ml-2 text-xs font-normal text-slate-500">{hs.length} khách hàng · {hs.reduce((n, h) => n + (h._count?.contracts ?? 0), 0)} hợp đồng</span>
                </td>
              </tr>,
              ...hs.map(h => (
              <tr key={h.id} className="border-t">
                <td className="p-3 pl-6 font-medium">{h.name}</td>
                <td>{h.shortName}</td>
                <td>{h.budgetCode}</td>
                <td>{h.bbntMode === 'MONTH' ? <span className="badge-amber">Theo tháng</span> : <span className="badge-blue">Theo ngày</span>}</td>
                <td><Link className="text-brand-link hover:underline" href={`/hop-dong?hospitalId=${h.id}`}>{h._count?.contracts}</Link></td>
                <td>{h._count?.invoices}</td>
                <td>{h._count?.documents}</td>
                <td className="p-3 text-right whitespace-nowrap space-x-1">
                  <button className="btn-secondary !px-2 !py-1" onClick={() => { setError(''); setEdit(h) }}><Pencil size={14} /></button>
                  <button className="btn-danger !px-2 !py-1" onClick={() => remove(h)}><Trash2 size={14} /></button>
                </td>
              </tr>
              )),
            ])}
          </tbody>
        </table>
        {!list.length && <Empty>Chưa có khách hàng. Bấm “Thêm khách hàng”.</Empty>}
      </div>

      {edit && (
        <Modal title={edit.id ? `Sửa: ${edit.name}` : 'Thêm khách hàng'} onClose={() => setEdit(null)}>
          <div className="grid grid-cols-2 gap-3">
            {FIELDS.map(([k, label, hint]) => (
              <Field key={k} label={label} hint={hint} className={['name', 'address', 'bankAccount'].includes(k) ? 'col-span-2' : ''}>
                <input className="input" value={edit[k] ?? ''} onChange={e => setEdit({ ...edit, [k]: e.target.value })} />
              </Field>
            ))}
            <Field label="Biên bản nghiệm thu (BBNT) lập" className="col-span-2" hint="Ảnh hưởng Mục 5 của mẫu 08A: “…nghiệm thu hàng hóa ngày 13/03/2026” hoặc “…tháng 03/2026”.">
              <select className="input" value={edit.bbntMode ?? 'DAY'} onChange={e => setEdit({ ...edit, bbntMode: e.target.value })}>
                <option value="DAY">Theo ngày (mỗi ngày hóa đơn 1 biên bản)</option>
                <option value="MONTH">Theo tháng (gộp cả tháng 1 biên bản)</option>
              </select>
            </Field>
            <div className="col-span-2"><Alert>{error}</Alert></div>
            <div className="col-span-2 flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setEdit(null)}>Hủy</button>
              <button className="btn-primary" onClick={save}>Lưu</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
