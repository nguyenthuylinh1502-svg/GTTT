'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { FilePlus2 } from 'lucide-react'
import { api, useApi, Alert, Empty, Field, Modal, PageHeader, dmy, money } from '@/components/ui'
import { DocUpload, ItemsEditor, ParsedWarnings, SourceText, partyFields } from '@/components/DocUpload'

export default function ContractsPage() {
  const sp = useSearchParams()
  const [hospitalId, setHospitalId] = useState(sp.get('hospitalId') ?? '')
  const { data: hospitals } = useApi<any[]>('/api/hospitals', [])
  const { data: list, reload, error: loadErr } = useApi<any[]>(`/api/contracts${hospitalId ? `?hospitalId=${hospitalId}` : ''}`, [])
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<any>(null)
  const [error, setError] = useState('')

  function onParsed(r: any) {
    const b = r.buyer ?? {}
    setForm({
      parsed: r,
      hospitalId: hospitalId || '',
      contractNumber: r.number ?? '',
      signingDate: r.date ?? '',
      totalValue: r.value ?? '',
      contractKind: 'Hợp đồng kinh tế',
      category: '',
      buyerName: b.name ?? '',
      buyerTaxCode: b.taxCode ?? '',
      buyerAddress: b.address ?? '',
      buyerBank: b.bank ?? '',
      buyerRepTitle: b.repTitle ?? '',
      buyerRep: b.rep ?? '',
      buyerPosition: b.position ?? '',
      items: r.items ?? [],
      tempKey: r.tempKey,
    })
  }
  async function save() {
    setError('')
    try {
      const { parsed, ...body } = form
      const c = await api('/api/contracts', { body })
      window.location.href = `/hop-dong/${c.id}`
    } catch (e: any) {
      setError(e.message)
    }
  }
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value })

  return (
    <div className="p-6">
      <PageHeader title="Hợp đồng & Phụ lục" desc="Mỗi khách hàng có hợp đồng, 1 phụ lục danh mục hàng hóa (đơn giá, ĐVT) và 0 – nhiều phụ lục sửa đổi (đổi giá trị, địa chỉ, tài khoản…).">
        <button className="btn-primary" onClick={() => { setForm(null); setError(''); setOpen(true) }}><FilePlus2 size={16} /> Tải hợp đồng mới</button>
      </PageHeader>
      <div className="mb-4 max-w-xs">
        <select className="input" value={hospitalId} onChange={e => setHospitalId(e.target.value)}>
          <option value="">— Tất cả khách hàng —</option>
          {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </div>
      <Alert>{loadErr}</Alert>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr><th className="p-3">Số hợp đồng</th><th>Khách hàng</th><th>Ngày ký</th><th className="text-right">Giá trị</th><th>Danh mục</th><th>Phụ lục</th><th>Mặt hàng</th><th>Hóa đơn</th><th>Trạng thái</th></tr>
          </thead>
          <tbody>
            {list.map(c => (
              <tr key={c.id} className="border-t hover:bg-slate-50">
                <td className="p-3"><Link className="text-blue-600 font-medium hover:underline" href={`/hop-dong/${c.id}`}>{c.contractNumber}</Link></td>
                <td>{c.hospital.name}</td>
                <td>{dmy(c.signingDate)}</td>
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
        {!list.length && <Empty>Chưa có hợp đồng.</Empty>}
      </div>

      {open && (
        <Modal title="Tải hợp đồng mới" onClose={() => setOpen(false)} wide>
          {!form ? (
            <DocUpload kind="contract" onParsed={onParsed} />
          ) : (
            <div className="space-y-4">
              <p className="text-sm">File: <b>{form.parsed.fileName}</b></p>
              <ParsedWarnings r={form.parsed} />
              <div className="grid grid-cols-4 gap-3">
                <Field label="Khách hàng *" className="col-span-2">
                  <select className="input" value={form.hospitalId} onChange={set('hospitalId')}>
                    <option value="">— Chọn —</option>
                    {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                  </select>
                </Field>
                <Field label="Loại" hint="In ở câu “Căn cứ …”"><input className="input" value={form.contractKind} onChange={set('contractKind')} /></Field>
                <Field label="Danh mục" hint="Thuốc / Vật tư… (áp quy tắc lũy kế)"><input className="input" value={form.category} onChange={set('category')} /></Field>
                <Field label="Số hợp đồng *" className="col-span-2"><input className="input" value={form.contractNumber} onChange={set('contractNumber')} /></Field>
                <Field label="Ngày ký *"><input type="date" className="input" value={form.signingDate} onChange={set('signingDate')} /></Field>
                <Field label="Giá trị hợp đồng (đồng) *"><input className="input" inputMode="numeric" value={form.totalValue} onChange={set('totalValue')} /></Field>
                <Field label="Tên bên mua (theo HĐ)" className="col-span-2" hint="Để trống = lấy tên khách hàng"><input className="input" value={form.buyerName} onChange={set('buyerName')} /></Field>
                <Field label="MST bên mua"><input className="input" value={form.buyerTaxCode} onChange={set('buyerTaxCode')} /></Field>
                <div />
                {partyFields.map(([k, l]) => (
                  <Field key={k} label={l} className={k === 'buyerAddress' || k === 'buyerBank' ? 'col-span-2' : ''}><input className="input" value={form[k]} onChange={set(k)} /></Field>
                ))}
              </div>
              <div>
                <p className="label">Danh mục hàng hóa đọc được trong file ({form.items.length} dòng) — có thể bỏ trống và tải phụ lục danh mục sau</p>
                <ItemsEditor items={form.items} onChange={items => setForm({ ...form, items })} />
              </div>
              <SourceText text={form.parsed.text} />
              <Alert>{error}</Alert>
              <div className="flex justify-end gap-2">
                <button className="btn-secondary" onClick={() => setForm(null)}>Chọn file khác</button>
                <button className="btn-primary" onClick={save}>Lưu hợp đồng</button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
