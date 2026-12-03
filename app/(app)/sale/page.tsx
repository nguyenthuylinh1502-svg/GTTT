'use client'
import { Fragment, useState } from 'react'
import { Upload, Trash2, Plus, ChevronDown, ChevronRight } from 'lucide-react'
import { api, useApi, Alert, MonthPicker, RefreshButton, Empty, Field, PageHeader, dmy, money } from '@/components/ui'

function thisMonth() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function SalePage() {
  const { data: hospitals } = useApi<any[]>('/api/hospitals', [])
  const [tab, setTab] = useState<'upload' | 'invoices' | 'payments' | 'files'>('upload')

  return (
    <div className="p-6">
      <PageHeader title="Dữ liệu Sale & Tiền về" desc="Tải file Excel bán hàng: hệ thống nhóm theo số hóa đơn, lấy SỐ LƯỢNG từ file Sale; tên hàng, ĐVT, đơn giá lấy từ danh mục phụ lục của hợp đồng." />
      <div className="flex gap-1 mb-4 border-b">
        {([['upload', 'Tải file Sale'], ['invoices', 'Hóa đơn đã nhập'], ['payments', 'Tiền về tài khoản'], ['files', 'File Sale gốc']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={'px-4 py-2 text-sm font-medium border-b-2 -mb-px ' + (tab === k ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500')}>{l}</button>
        ))}
      </div>
      {tab === 'upload' && <UploadTab hospitals={hospitals} onDone={() => setTab('invoices')} />}
      {tab === 'invoices' && <InvoicesTab hospitals={hospitals} />}
      {tab === 'payments' && <PaymentsTab hospitals={hospitals} />}
      {tab === 'files' && <FilesTab />}
    </div>
  )
}

function UploadTab({ hospitals, onDone }: { hospitals: any[]; onDone: () => void }) {
  const [hospitalId, setHospitalId] = useState('')
  const { data: contracts } = useApi<any[]>(hospitalId ? `/api/contracts?hospitalId=${hospitalId}` : null, [])
  const [contractId, setContractId] = useState('')
  const [preview, setPreview] = useState<any>(null)
  const [overwrite, setOverwrite] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setError('')
    setMsg('')
    setBusy(true)
    const form = new FormData()
    form.append('file', f)
    if (hospitalId) form.append('hospitalId', hospitalId)
    if (contractId) form.append('contractId', contractId)
    try {
      setPreview(await api('/api/sales/parse', { form }))
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  function setInv(i: number, patch: any) {
    setPreview({ ...preview, invoices: preview.invoices.map((x: any, j: number) => (j === i ? { ...x, ...patch } : x)) })
  }
  async function commit() {
    setError('')
    try {
      const r = await api('/api/sales/commit', { body: { hospitalId: hospitalId || null, tempKey: preview.tempKey, invoices: preview.invoices.filter((i: any) => !i.skip), overwrite } })
      setMsg(`Đã lưu: ${r.created} hóa đơn mới, ${r.replaced} hóa đơn ghi đè, ${r.skipped} bỏ qua.`)
      setPreview(null)
      setTimeout(onDone, 1500)
    } catch (e: any) {
      setError(e.message)
    }
  }

  const selected = preview?.invoices.filter((i: any) => !i.skip) ?? []
  return (
    <div className="space-y-4">
      <div className="card grid grid-cols-3 gap-3 items-end">
        <Field label="Khách hàng" hint="Để “Tự nhận”: lấy theo cột Tên khách / MST trong file">
          <select className="input" value={hospitalId} onChange={e => { setHospitalId(e.target.value); setContractId(''); setPreview(null) }}>
            <option value="">Tự nhận theo file</option>
            {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </Field>
        <Field label="Hợp đồng" hint="Để “Tự chọn”: mỗi hóa đơn gán vào HĐ có nhiều mặt hàng khớp nhất">
          <select className="input" value={contractId} onChange={e => setContractId(e.target.value)} disabled={!hospitalId}>
            <option value="">Tự chọn theo mặt hàng</option>
            {contracts.map(c => <option key={c.id} value={c.id}>{c.contractNumber}</option>)}
          </select>
        </Field>
        <label className={'btn-primary justify-center cursor-pointer ' + (busy ? 'opacity-50 pointer-events-none' : '')}>
          <Upload size={16} /> {busy ? 'Đang đọc…' : 'Chọn file Excel Sale'}
          <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={pick} />
        </label>
        <p className="col-span-3 text-xs text-slate-500">Chọn thẳng file Excel xuất từ phần mềm bán hàng — hệ thống tự nhận cột (Số hóa đơn / Ngày ct / Tên mặt hàng / Số lượng / Phải thu…), tự nhận viện, tự chọn hợp đồng theo mặt hàng, lấy đơn giá & ĐVT theo bảng giá hợp đồng.</p>
      </div>
      <Alert>{error}</Alert>
      {msg && <Alert kind="ok">{msg}</Alert>}

      {preview && (
        <div className="card space-y-3">
          <div className="flex justify-between items-center">
            <p className="text-sm">File <b>{preview.fileName}</b> — {preview.invoices.length} hóa đơn. Cột nhận được: {Object.entries(preview.columns).map(([k, v]) => `${v}`).join(', ')}</p>
          </div>
          {preview.warnings.length > 0 && <Alert kind="warn">{preview.warnings.map((w: string) => <p key={w}>{w}</p>)}</Alert>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500 bg-slate-50">
                <tr><th className="p-2">Lưu</th><th /><th>Số HĐ</th><th>Ngày</th><th>Khách hàng</th><th>Hợp đồng</th><th className="text-right">Tiền theo Sale</th><th className="text-right">SL × giá danh mục</th><th>Ghi chú</th></tr>
              </thead>
              <tbody>
                {preview.invoices.map((inv: any, i: number) => (
                  <Fragment key={inv.invoiceNumber}>
                    <tr className="border-t">
                      <td className="p-2"><input type="checkbox" checked={!inv.skip} disabled={!inv.contractId} onChange={e => setInv(i, { skip: !e.target.checked })} /></td>
                      <td><button onClick={() => setOpen({ ...open, [inv.invoiceNumber]: !open[inv.invoiceNumber] })}>{open[inv.invoiceNumber] ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button></td>
                      <td className="font-medium">{inv.invoiceNumber}</td>
                      <td>{dmy(inv.invoiceDate + 'T00:00:00')}</td>
                      <td className="text-xs">{inv.hospitalName ?? <span className="text-red-600">{inv.customer}</span>}</td>
                      <td>
                        {inv.contractId ? (
                          <select className="input !py-1 !text-xs" value={inv.contractId} onChange={e => setInv(i, { contractId: Number(e.target.value) })}>
                            {preview.contracts.filter((c: any) => c.hospitalId === inv.hospitalId).map((c: any) => <option key={c.id} value={c.id}>{c.contractNumber}</option>)}
                          </select>
                        ) : <span className="text-xs text-red-600">—</span>}
                      </td>
                      <td className="text-right">
                        <input className="input !py-1 !text-xs text-right w-32" value={inv.total} onChange={e => setInv(i, { total: e.target.value })} />
                      </td>
                      <td className={'text-right ' + (Math.abs(inv.computedTotal - inv.total) >= 1 ? 'text-red-600 font-semibold' : 'text-slate-500')}>{money(inv.computedTotal)}</td>
                      <td className="text-xs space-x-1">
                        {inv.problem && <span className="badge-red">{inv.problem}</span>}
                        {inv.exists && <span className="badge-amber">Đã có trong hệ thống</span>}
                        {inv.unmatched > 0 && <span className="badge-red">{inv.unmatched} dòng không khớp danh mục</span>}
                        {Math.abs(inv.computedTotal - inv.total) >= 1 && <span className="badge-red">Lệch tiền</span>}
                      </td>
                    </tr>
                    {open[inv.invoiceNumber] && (
                      <tr className="bg-slate-50">
                        <td colSpan={9} className="p-2">
                          <table className="w-full text-xs">
                            <thead className="text-slate-500 text-left"><tr><th>Tên trong file Sale</th><th>→ Tên theo danh mục</th><th>ĐVT</th><th className="text-right">SL</th><th className="text-right">Đơn giá</th><th className="text-right">Thành tiền</th></tr></thead>
                            <tbody>
                              {inv.lines.map((l: any, j: number) => (
                                <tr key={j} className={l.catalogItemId ? '' : 'text-red-600'}>
                                  <td>{l.saleName}</td><td>{l.catalogItemId ? l.itemName : '(không khớp — dùng tên trong Sale)'}</td><td>{l.unit}</td>
                                  <td className="text-right">{l.quantity}</td><td className="text-right">{money(l.unitPrice)}</td><td className="text-right">{money(l.amount)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">“Tiền theo Sale” là số in vào 08A (Mục 5, Mục 8) và BBNT. Cột đỏ “Lệch tiền”: tổng SL × đơn giá danh mục khác số tiền trong file Sale — kiểm tra lại đơn giá trong phụ lục.</p>
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={overwrite} onChange={e => setOverwrite(e.target.checked)} /> Ghi đè hóa đơn đã có trong hệ thống</label>
            <button className="btn-primary" onClick={commit} disabled={!selected.length}>Lưu {selected.length} hóa đơn</button>
          </div>
        </div>
      )}
    </div>
  )
}

function InvoicesTab({ hospitals }: { hospitals: any[] }) {
  const [hospitalId, setHospitalId] = useState('')
  const [month, setMonth] = useState('')
  const q = new URLSearchParams({ ...(hospitalId && { hospitalId }), ...(month && { month }) }).toString()
  const { data: list, reload, loading, error } = useApi<any[]>(`/api/sales/invoices?${q}`, [])
  const [open, setOpen] = useState<number | null>(null)
  async function del(id: number) {
    if (!confirm('Xóa hóa đơn này? (Các file 08A/BBNT đã sinh vẫn giữ nguyên)')) return
    try {
      await api(`/api/sales/invoices/${id}`, { method: 'DELETE' })
      reload()
    } catch (e: any) {
      alert(e.message)
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <RefreshButton onClick={reload} loading={loading} />
        <select className="input max-w-xs" value={hospitalId} onChange={e => setHospitalId(e.target.value)}>
          <option value="">— Tất cả khách hàng —</option>
          {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <MonthPicker allowEmpty value={month} onChange={setMonth} />
      </div>
      <Alert>{error}</Alert>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-3">Số HĐ</th><th>Ngày</th><th>Khách hàng</th><th>Hợp đồng</th><th>Số dòng</th><th className="text-right">Thành tiền</th><th /></tr></thead>
          <tbody>
            {list.map(i => (
              <Fragment key={i.id}>
                <tr className="border-t hover:bg-slate-50 cursor-pointer" onClick={() => setOpen(open === i.id ? null : i.id)}>
                  <td className="p-3 font-medium">{i.invoiceNumber}</td><td>{dmy(i.invoiceDate)}</td><td>{i.hospital.shortName}</td><td>{i.contract?.contractNumber}</td>
                  <td>{i.lines.length}</td><td className="text-right">{money(i.totalAmount)}</td>
                  <td className="p-3 text-right"><button className="btn-danger !px-2 !py-1" onClick={e => { e.stopPropagation(); del(i.id) }}><Trash2 size={14} /></button></td>
                </tr>
                {open === i.id && (
                  <tr className="bg-slate-50"><td colSpan={7} className="px-6 py-2">
                    <table className="w-full text-xs"><tbody>
                      {i.lines.map((l: any) => (
                        <tr key={l.id} className={l.catalogItemId ? '' : 'text-red-600'}><td>{l.itemName}</td><td>{l.unit}</td><td className="text-right">{l.quantity}</td><td className="text-right">{money(l.unitPrice)}</td><td className="text-right">{money(l.amount)}</td></tr>
                      ))}
                    </tbody></table>
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {!list.length && <Empty>Không có hóa đơn.</Empty>}
      </div>
    </div>
  )
}

function PaymentsTab({ hospitals }: { hospitals: any[] }) {
  const { data: list, reload, loading } = useApi<any[]>('/api/payments', [])
  const [f, setF] = useState<any>({ hospitalId: '', contractId: '', paidDate: '', amount: '', note: '' })
  const { data: contracts } = useApi<any[]>(f.hospitalId ? `/api/contracts?hospitalId=${f.hospitalId}` : null, [])
  const [error, setError] = useState('')
  async function add() {
    setError('')
    try {
      await api('/api/payments', { body: f })
      setF({ ...f, paidDate: '', amount: '', note: '' })
      reload()
    } catch (e: any) {
      setError(e.message)
    }
  }
  return (
    <div className="space-y-3">
      <div className="card">
        <div className="float-right"><RefreshButton onClick={reload} loading={loading} /></div>
        <p className="text-sm text-slate-600 mb-3">Dùng cho viện tính lũy kế Mục 6 “theo tiền về”: lũy kế = tổng tiền đã về đến hết tháng của mẫu 08A.</p>
        <div className="grid grid-cols-6 gap-3 items-end">
          <Field label="Khách hàng *" className="col-span-2">
            <select className="input" value={f.hospitalId} onChange={e => setF({ ...f, hospitalId: e.target.value, contractId: '' })}>
              <option value="">— Chọn —</option>
              {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </Field>
          <Field label="Hợp đồng">
            <select className="input" value={f.contractId} onChange={e => setF({ ...f, contractId: e.target.value })}>
              <option value="">(chung)</option>
              {contracts.map(c => <option key={c.id} value={c.id}>{c.contractNumber}</option>)}
            </select>
          </Field>
          <Field label="Ngày tiền về *"><input type="date" className="input" value={f.paidDate} onChange={e => setF({ ...f, paidDate: e.target.value })} /></Field>
          <Field label="Số tiền *"><input className="input" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></Field>
          <button className="btn-primary justify-center" onClick={add}><Plus size={16} /> Thêm</button>
          <Field label="Ghi chú" className="col-span-6"><input className="input" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
        </div>
        <div className="mt-2"><Alert>{error}</Alert></div>
      </div>
      <div className="card p-0">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-3">Ngày</th><th>Khách hàng</th><th>Hợp đồng</th><th className="text-right">Số tiền</th><th>Ghi chú</th><th /></tr></thead>
          <tbody>
            {list.map(p => (
              <tr key={p.id} className="border-t">
                <td className="p-3">{dmy(p.paidDate)}</td><td>{p.hospital.shortName}</td><td>{p.contract?.contractNumber ?? '(chung)'}</td><td className="text-right">{money(p.amount)}</td><td>{p.note}</td>
                <td className="p-3 text-right"><button className="btn-danger !px-2 !py-1" onClick={() => confirm('Xóa?') && api(`/api/payments/${p.id}`, { method: 'DELETE' }).then(reload)}><Trash2 size={14} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <Empty>Chưa có khoản tiền về.</Empty>}
      </div>
    </div>
  )
}

function FilesTab() {
  const { data: list, reload, loading } = useApi<any[]>('/api/sales/uploads', [])
  return (
    <div className="card p-0">
      <div className="float-right p-3"><RefreshButton onClick={reload} loading={loading} /></div>
      <p className="text-sm text-slate-600 p-3">Có thể xóa file Sale gốc sau khi đã nhập: hóa đơn đã nhập và các file 08A / BBNT đã sinh vẫn giữ nguyên.</p>
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-3">File</th><th>Ngày tải</th><th>Người tải</th><th>Số hóa đơn</th><th /></tr></thead>
        <tbody>
          {list.map(u => (
            <tr key={u.id} className="border-t">
              <td className="p-3">{u.fileDeleted ? <span className="text-slate-400 line-through">{u.fileName}</span> : <a className="text-blue-600 hover:underline" href={`/api/sales/uploads/${u.id}`}>{u.fileName}</a>}</td>
              <td>{new Date(u.createdAt).toLocaleString('vi-VN')}</td><td>{u.uploadedBy}</td><td>{u._count.invoices}</td>
              <td className="p-3 text-right">
                {!u.fileDeleted && <button className="btn-danger" onClick={() => confirm('Xóa file gốc? Dữ liệu hóa đơn vẫn giữ.') && api(`/api/sales/uploads/${u.id}`, { method: 'DELETE' }).then(reload)}><Trash2 size={14} /> Xóa file gốc</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.length && <Empty>Chưa tải file nào.</Empty>}
    </div>
  )
}
