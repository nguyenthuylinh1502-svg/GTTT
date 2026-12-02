'use client'
import { useState } from 'react'
import Link from 'next/link'
import { FilePlus2, Download, Trash2, Save, Plus } from 'lucide-react'
import { api, useApi, Alert, Empty, Field, Modal, PageHeader, dmy, money, ymd } from '@/components/ui'
import { DocUpload, ItemsEditor, ParsedWarnings, SourceText, partyFields } from '@/components/DocUpload'

export default function ContractDetail({ params }: { params: { id: string } }) {
  const { data: c, reload, error: loadErr } = useApi<any>(`/api/contracts/${params.id}`, null)
  const [edit, setEdit] = useState<any>(null)
  const [ap, setAp] = useState<any>(null) // form phụ lục mới
  const [apOpen, setApOpen] = useState(false)
  const [newItem, setNewItem] = useState<any>(null)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  if (loadErr) return <div className="p-6"><Alert>{loadErr}</Alert></div>
  if (!c) return <div className="p-6 text-slate-400">Đang tải…</div>

  const form = edit ?? {
    contractNumber: c.contractNumber, contractKind: c.contractKind, category: c.category ?? '', signingDate: ymd(c.signingDate), totalValue: c.totalValue,
    buyerName: c.buyerName ?? '', buyerTaxCode: c.buyerTaxCode ?? '', buyerAddress: c.buyerAddress ?? '', buyerBank: c.buyerBank ?? '',
    buyerRepTitle: c.buyerRepTitle ?? '', buyerRep: c.buyerRep ?? '', buyerPosition: c.buyerPosition ?? '', isActive: c.isActive,
  }
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setEdit({ ...form, [k]: e.target.value })

  async function run(fn: () => Promise<any>, ok?: string) {
    setError('')
    setMsg('')
    try {
      await fn()
      if (ok) setMsg(ok)
      reload()
      return true
    } catch (e: any) {
      setError(e.message)
      return false
    }
  }

  function onApParsed(r: any) {
    const b = r.buyer ?? {}
    setAp({
      parsed: r, kind: r.items?.length ? 'CATALOG' : 'AMENDMENT', appendixNumber: r.number ?? '', signingDate: r.date ?? '', newValue: r.value ?? '',
      buyerAddress: '', buyerBank: '', buyerRepTitle: '', buyerRep: '', buyerPosition: '', summary: '', items: r.items ?? [], tempKey: r.tempKey,
      detectedBuyer: b,
    })
  }
  const apSet = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setAp({ ...ap, [k]: e.target.value })

  const catalogTotal = c.items.reduce((s: number, i: any) => s + (i.quantity ?? 0) * i.unitPrice, 0)

  return (
    <div className="p-6 space-y-6">
      <PageHeader title={`Hợp đồng ${c.contractNumber}`} desc={`${c.hospital.name} · ký ${dmy(c.signingDate)}`}>
        <Link href="/hop-dong" className="btn-secondary">← Danh sách</Link>
        {c.fileName && <a className="btn-secondary" href={`/api/contracts/${c.id}/file`} target="_blank"><Download size={16} /> File gốc</a>}
        <button className="btn-danger" onClick={() => confirm('Xóa hợp đồng này?') && run(() => api(`/api/contracts/${c.id}`, { method: 'DELETE' })).then(ok => ok && (window.location.href = '/hop-dong'))}><Trash2 size={14} /> Xóa</button>
      </PageHeader>
      <Alert>{error}</Alert>
      {msg && <Alert kind="ok">{msg}</Alert>}

      <div className="card">
        <h2 className="font-semibold mb-3">Thông tin hợp đồng</h2>
        <div className="grid grid-cols-4 gap-3">
          <Field label="Số hợp đồng" className="col-span-2"><input className="input" value={form.contractNumber} onChange={set('contractNumber')} /></Field>
          <Field label="Ngày ký"><input type="date" className="input" value={form.signingDate} onChange={set('signingDate')} /></Field>
          <Field label="Giá trị HĐ đã ký (đồng)"><input className="input" value={form.totalValue} onChange={set('totalValue')} /></Field>
          <Field label="Loại (in ở câu Căn cứ)"><input className="input" value={form.contractKind} onChange={set('contractKind')} /></Field>
          <Field label="Danh mục"><input className="input" value={form.category} onChange={set('category')} /></Field>
          <Field label="Tên bên mua (theo HĐ)" className="col-span-2" hint="Để trống = tên khách hàng"><input className="input" value={form.buyerName} onChange={set('buyerName')} /></Field>
          <Field label="MST bên mua"><input className="input" value={form.buyerTaxCode} onChange={set('buyerTaxCode')} /></Field>
          <Field label="Trạng thái">
            <select className="input" value={String(form.isActive)} onChange={e => setEdit({ ...form, isActive: e.target.value === 'true' })}>
              <option value="true">Đang dùng</option>
              <option value="false">Ngừng sử dụng</option>
            </select>
          </Field>
          {partyFields.map(([k, l]) => (
            <Field key={k} label={l} className={k === 'buyerAddress' || k === 'buyerBank' ? 'col-span-2' : ''}><input className="input" value={form[k]} onChange={set(k)} /></Field>
          ))}
        </div>
        {edit && (
          <button className="btn-primary mt-3" onClick={() => run(() => api(`/api/contracts/${c.id}`, { method: 'PATCH', body: edit }), 'Đã lưu hợp đồng.').then(ok => ok && setEdit(null))}>
            <Save size={16} /> Lưu thay đổi
          </button>
        )}
      </div>

      <div className="card">
        <div className="flex justify-between items-center mb-3">
          <h2 className="font-semibold">Phụ lục ({c.appendices.length})</h2>
          <button className="btn-primary" onClick={() => { setAp(null); setApOpen(true) }}><FilePlus2 size={16} /> Tải phụ lục</button>
        </div>
        {!c.appendices.length ? <Empty>Chưa có phụ lục.</Empty> : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="py-2">Số</th><th>Loại</th><th>Ngày ký</th><th className="text-right">Giá trị HĐ sau PL</th><th>Thay đổi bên mua</th><th>Mặt hàng</th><th /></tr></thead>
            <tbody>
              {c.appendices.map((a: any) => (
                <tr key={a.id} className="border-t">
                  <td className="py-2 font-medium">{a.appendixNumber}</td>
                  <td>{a.kind === 'CATALOG' ? <span className="badge-blue">Danh mục hàng hóa</span> : <span className="badge-amber">Sửa đổi</span>}</td>
                  <td>{dmy(a.signingDate)}</td>
                  <td className="text-right">{a.newValue != null ? money(a.newValue) : <span className="text-slate-400">không đổi</span>}</td>
                  <td className="text-xs text-slate-600">{[a.buyerAddress && 'địa chỉ', a.buyerBank && 'tài khoản', a.buyerRep && 'đại diện', a.buyerPosition && 'chức vụ'].filter(Boolean).join(', ')}</td>
                  <td>{a._count.items}</td>
                  <td className="text-right whitespace-nowrap space-x-1">
                    {a.fileName && <a className="btn-secondary !px-2 !py-1" href={`/api/appendices/${a.id}/file`} target="_blank"><Download size={14} /></a>}
                    <button className="btn-danger !px-2 !py-1" onClick={() => confirm(`Xóa phụ lục ${a.appendixNumber}?`) && run(() => api(`/api/appendices/${a.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <div className="flex justify-between items-center mb-1">
          <h2 className="font-semibold">Danh mục hàng hóa ({c.items.length} mặt hàng)</h2>
          <button className="btn-secondary" onClick={() => setNewItem({ itemName: '', unitPrice: '' })}><Plus size={14} /> Thêm mặt hàng</button>
        </div>
        <p className="text-xs text-slate-500 mb-3">BBNT lấy Tên hàng, ĐVT, Đơn giá ở đây; chỉ lấy Số lượng từ file Sale. Tổng giá trị theo SL trúng thầu: {money(catalogTotal)} đ</p>
        {!c.items.length ? <Empty>Chưa có mặt hàng. Tải phụ lục danh mục hàng hóa (Word có bảng) hoặc thêm tay.</Empty> : (
          <div className="overflow-x-auto max-h-[480px]">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-500 sticky top-0 bg-white"><tr><th className="py-2">#</th><th>Mã</th><th>Tên hàng</th><th>Quy cách</th><th>ĐVT</th><th className="text-right">SL trúng thầu</th><th className="text-right">Đơn giá</th><th /></tr></thead>
              <tbody>
                {c.items.map((i: any, n: number) => (
                  <tr key={i.id} className="border-t">
                    <td className="py-1.5 text-slate-400">{n + 1}</td><td>{i.itemCode}</td><td>{i.itemName}</td><td>{i.specification}</td><td>{i.unit}</td>
                    <td className="text-right">{i.quantity != null ? money(i.quantity) : ''}</td><td className="text-right">{money(i.unitPrice)}</td>
                    <td className="text-right"><button className="btn-danger !px-1.5 !py-0.5" onClick={() => confirm(`Xóa "${i.itemName}"?`) && run(() => api(`/api/catalog/${i.id}`, { method: 'DELETE' }))}><Trash2 size={12} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {newItem && (
        <Modal title="Thêm mặt hàng" onClose={() => setNewItem(null)}>
          <div className="grid grid-cols-2 gap-3">
            {[['itemName', 'Tên hàng *'], ['itemCode', 'Mã'], ['specification', 'Quy cách'], ['unit', 'ĐVT'], ['quantity', 'SL trúng thầu'], ['unitPrice', 'Đơn giá *']].map(([k, l]) => (
              <Field key={k} label={l}><input className="input" value={newItem[k] ?? ''} onChange={e => setNewItem({ ...newItem, [k]: e.target.value })} /></Field>
            ))}
            <div className="col-span-2 flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setNewItem(null)}>Hủy</button>
              <button className="btn-primary" onClick={() => run(() => api(`/api/contracts/${c.id}/items`, { body: newItem })).then(ok => ok && setNewItem(null))}>Thêm</button>
            </div>
          </div>
        </Modal>
      )}

      {apOpen && (
        <Modal title="Tải phụ lục" onClose={() => setApOpen(false)} wide>
          {!ap ? (
            <div className="space-y-3">
              <DocUpload kind="appendix" onParsed={onApParsed} />
              <button className="btn-secondary" onClick={() => onApParsed({ warnings: [], items: [] })}>Nhập tay (không có file)</button>
            </div>
          ) : (
            <div className="space-y-4">
              {ap.parsed.fileName && <p className="text-sm">File: <b>{ap.parsed.fileName}</b></p>}
              {ap.parsed.fileName && <ParsedWarnings r={ap.parsed} />}
              <div className="grid grid-cols-4 gap-3">
                <Field label="Loại phụ lục *" className="col-span-2">
                  <select className="input" value={ap.kind} onChange={apSet('kind')}>
                    <option value="CATALOG">Phụ lục danh mục hàng hóa (bảng giá, ĐVT)</option>
                    <option value="AMENDMENT">Phụ lục sửa đổi (giá trị / thông tin bên mua)</option>
                  </select>
                </Field>
                <Field label="Số phụ lục *"><input className="input" value={ap.appendixNumber} onChange={apSet('appendixNumber')} /></Field>
                <Field label="Ngày ký *"><input type="date" className="input" value={ap.signingDate} onChange={apSet('signingDate')} /></Field>
                {ap.kind === 'AMENDMENT' && (
                  <>
                    <Field label="Giá trị HĐ sau phụ lục (đồng)" className="col-span-2" hint="Để trống nếu phụ lục không thay đổi giá trị hợp đồng"><input className="input" value={ap.newValue} onChange={apSet('newValue')} /></Field>
                    <Field label="Tóm tắt nội dung" className="col-span-2"><input className="input" value={ap.summary} onChange={apSet('summary')} /></Field>
                    <p className="col-span-4 text-xs text-slate-500">Chỉ điền ô nào phụ lục THAY ĐỔI so với hợp đồng (ô trống = giữ nguyên). {ap.detectedBuyer?.address && <>Đọc được trong file: địa chỉ “{ap.detectedBuyer.address}”{ap.detectedBuyer.bank && <>, tài khoản “{ap.detectedBuyer.bank}”</>}.</>}</p>
                    {partyFields.map(([k, l]) => (
                      <Field key={k} label={l + ' (mới)'} className={k === 'buyerAddress' || k === 'buyerBank' ? 'col-span-2' : ''}><input className="input" value={ap[k]} onChange={apSet(k)} /></Field>
                    ))}
                  </>
                )}
              </div>
              <div>
                <p className="label">Mặt hàng trong phụ lục ({ap.items.length} dòng)</p>
                <ItemsEditor items={ap.items} onChange={items => setAp({ ...ap, items })} />
              </div>
              <SourceText text={ap.parsed.text} />
              <Alert>{error}</Alert>
              <div className="flex justify-end gap-2">
                <button className="btn-secondary" onClick={() => setAp(null)}>Chọn file khác</button>
                <button className="btn-primary" onClick={() => {
                  const { parsed, detectedBuyer, ...body } = ap
                  run(() => api('/api/appendices', { body: { ...body, contractId: c.id } }), 'Đã lưu phụ lục.').then(ok => ok && setApOpen(false))
                }}>Lưu phụ lục</button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
