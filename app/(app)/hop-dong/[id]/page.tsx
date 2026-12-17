'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Download, Trash2, Save, Plus, Pencil } from 'lucide-react'
import { api, useApi, Alert, CardHead, Empty, Field, Modal, PageHeader, dmy, money, ymd } from '@/components/ui'
import { ImportDocs } from '@/components/ImportDocs'
import { isBasisAppendix } from '@/lib/appendix'

const PARTY: [string, string][] = [
  ['buyerAddress', 'Địa chỉ bên mua'],
  ['buyerBank', 'Tài khoản bên mua'],
  ['buyerRepTitle', 'Ông/Bà'],
  ['buyerRep', 'Người đại diện'],
  ['buyerPosition', 'Chức vụ'],
]

export default function ContractDetail({ params }: { params: { id: string } }) {
  const id = params.id
  // Mỗi mục tải riêng → bấm làm mới mục nào chỉ tải lại mục đó
  const info = useApi<any>(`/api/contracts/${id}`, null)
  const items = useApi<any[]>(`/api/contracts/${id}/items`, [])
  const [edit, setEdit] = useState<any>(null)
  const [apEdit, setApEdit] = useState<any>(null)
  const [newItem, setNewItem] = useState<any>(null)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  const c = info.data
  if (info.error && !c) return <div className="p-6"><Alert>{info.error}</Alert></div>
  if (!c) return <div className="p-6 text-slate-400">Đang tải…</div>

  async function run(fn: () => Promise<any>, ok: string | undefined, after: (() => void)[]) {
    setError('')
    setMsg('')
    try {
      await fn()
      if (ok) setMsg(ok)
      after.forEach(f => f())
      return true
    } catch (e: any) {
      setError(e.message)
      return false
    }
  }
  const startEdit = () =>
    setEdit({
      contractNumber: c.contractNumber, contractKind: c.contractKind, category: c.category ?? '', packageName: c.packageName ?? '', signingDate: ymd(c.signingDate), totalValue: c.totalValue, openingCumulative: c.openingCumulative ?? '',
      buyerName: c.buyerName ?? '', buyerTaxCode: c.buyerTaxCode ?? '', buyerAddress: c.buyerAddress ?? '', buyerBank: c.buyerBank ?? '',
      buyerRepTitle: c.buyerRepTitle ?? '', buyerRep: c.buyerRep ?? '', buyerPosition: c.buyerPosition ?? '', isActive: c.isActive,
    })
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setEdit({ ...edit, [k]: e.target.value })
  const catalogTotal = items.data.reduce((s, i) => s + (i.quantity ?? 0) * i.unitPrice, 0)
  const effValue = [...c.appendices].reverse().find((a: any) => a.newValue != null)?.newValue ?? c.totalValue

  const view: [string, React.ReactNode][] = [
    ['Số hợp đồng', c.contractNumber],
    ['Ngày ký', c.signingDate ? dmy(c.signingDate) : <span className="badge-amber">Chưa có — bấm Sửa để nhập</span>],
    ['Giá trị HĐ đã ký', `${money(c.totalValue)} đ`],
    ['Mốc lũy kế', c.openingCumulative ? `${money(c.openingCumulative)} đ${c.cumulativeBaseDate ? ` tính đến ${dmy(c.cumulativeBaseDate)}` : ''}${c.cumulativeNote ? ` · ${c.cumulativeNote}` : ''} — tháng sau cộng tiếp (xem mục Lũy kế)` : <span className="text-slate-400">0 — đẩy file 08A đã làm để tự lấy, hoặc nhập ở mục Lũy kế</span>],
    ['Gói thầu', c.packageName],
    ['Loại (in ở câu Căn cứ)', c.contractKind],
    ['Danh mục (áp quy tắc lũy kế)', c.category],
    ['Bên mua', `${c.buyerName ?? c.hospital.name}${c.buyerTaxCode ? ` · MST ${c.buyerTaxCode}` : ''}`],
    ['Địa chỉ', c.buyerAddress],
    ['Tài khoản', c.buyerBank],
    ['Đại diện', [c.buyerRepTitle, c.buyerRep].filter(Boolean).join(' ') + (c.buyerPosition ? ` — ${c.buyerPosition}` : '')],
    ['Trạng thái', c.isActive ? <span className="badge-green">Đang dùng</span> : <span className="badge-slate">Ngừng</span>],
  ]

  return (
    <div className="space-y-6">
      <PageHeader title={`Hợp đồng ${c.contractNumber}`} desc={`${c.hospital.name}${c.signingDate ? ` · ký ${dmy(c.signingDate)}` : ''}`}>
        <Link href="/hop-dong" className="btn-secondary">← Danh sách</Link>
        {c.fileName && <a className="btn-secondary" href={`/api/contracts/${c.id}/file`} target="_blank"><Download size={16} /> File gốc</a>}
        <button className="btn-danger" onClick={() => confirm('Xóa hợp đồng này?') && run(() => api(`/api/contracts/${c.id}`, { method: 'DELETE' }), undefined, []).then(ok => ok && (window.location.href = '/hop-dong'))}><Trash2 size={14} /> Xóa</button>
      </PageHeader>
      <Alert>{error}</Alert>
      {msg && <Alert kind="ok">{msg}</Alert>}

      {/* ── Thông tin HĐ ── */}
      <div className="card">
        <CardHead title="Thông tin hợp đồng" onReload={info.reload} loading={info.loading}>
          {!edit && <button className="btn-secondary !py-1" onClick={startEdit}><Pencil size={14} /> Sửa</button>}
        </CardHead>
        {!edit ? (
          <dl className="grid grid-cols-[200px_1fr] gap-x-4 gap-y-1.5 text-sm">
            {view.map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd>{v || <span className="text-slate-300">—</span>}</dd></div>
            ))}
          </dl>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-3">
              <Field label="Số hợp đồng" className="col-span-2"><input className="input" value={edit.contractNumber} onChange={set('contractNumber')} /></Field>
              <Field label="Ngày ký"><input type="date" className="input" value={edit.signingDate} onChange={set('signingDate')} /></Field>
              <Field label="Giá trị HĐ đã ký (đồng)"><input className="input" value={edit.totalValue} onChange={set('totalValue')} /></Field>
              <Field label="Gói thầu" className="col-span-2"><input className="input" value={edit.packageName} onChange={set('packageName')} /></Field>
              <Field label="Mốc lũy kế (đồng)" className="col-span-2" hint="Tổng tiền các đợt đã giao / đã thanh toán của HĐ này TRƯỚC các hóa đơn có trong app — cộng vào Mục 6 mẫu 08A"><input className="input" inputMode="numeric" value={edit.openingCumulative} onChange={set('openingCumulative')} /></Field>
              <Field label="Loại (in ở câu Căn cứ)"><input className="input" value={edit.contractKind} onChange={set('contractKind')} /></Field>
              <Field label="Danh mục"><input className="input" value={edit.category} onChange={set('category')} /></Field>
              <Field label="Tên bên mua (theo HĐ)" className="col-span-2"><input className="input" value={edit.buyerName} onChange={set('buyerName')} /></Field>
              <Field label="MST bên mua"><input className="input" value={edit.buyerTaxCode} onChange={set('buyerTaxCode')} /></Field>
              <Field label="Trạng thái">
                <select className="input" value={String(edit.isActive)} onChange={e => setEdit({ ...edit, isActive: e.target.value === 'true' })}>
                  <option value="true">Đang dùng</option>
                  <option value="false">Ngừng sử dụng</option>
                </select>
              </Field>
              {PARTY.map(([k, l]) => (
                <Field key={k} label={l} className={k === 'buyerAddress' || k === 'buyerBank' ? 'col-span-2' : ''}><input className="input" value={edit[k]} onChange={set(k)} /></Field>
              ))}
            </div>
            <div className="flex gap-2 mt-3">
              <button className="btn-primary" onClick={() => run(() => api(`/api/contracts/${c.id}`, { method: 'PATCH', body: edit }), 'Đã lưu hợp đồng.', [info.reload]).then(ok => ok && setEdit(null))}><Save size={16} /> Lưu</button>
              <button className="btn-secondary" onClick={() => setEdit(null)}>Hủy</button>
            </div>
          </>
        )}
      </div>

      {/* ── Phụ lục ── */}
      <div className="card">
        <CardHead title={`Phụ lục (${c.appendices.length})`} onReload={info.reload} loading={info.loading}>
          <button className="btn-secondary" onClick={() => setApEdit({ kind: 'AMENDMENT', appendixNumber: '', signingDate: '', newValue: '', summary: '', buyerAddress: '', buyerBank: '', buyerRepTitle: '', buyerRep: '', buyerPosition: '' })}><Plus size={14} /> Thêm phụ lục nhập tay</button>
        </CardHead>
        <p className="text-xs text-slate-500 mb-3">Mỗi phụ lục (trừ bảng giá đọc kèm hợp đồng) tự thêm 1 dòng <b>“Căn cứ Phụ lục hợp đồng số … ngày …”</b> ngay dưới dòng căn cứ hợp đồng trong 08A / BBNT lập từ ngày ký phụ lục trở đi. Có phụ lục mới: kéo thả file vào ô dưới, hoặc bấm “Thêm phụ lục nhập tay”.</p>
        <ImportDocs compact contractId={c.id} onDone={() => { info.reload(); items.reload() }} />
        {!c.appendices.length ? <Empty>Chưa có phụ lục.</Empty> : (
          <table className="w-full text-sm mt-4">
            <thead className="text-left text-xs text-slate-500"><tr><th className="py-2">Số / tên</th><th>Loại</th><th>Ngày ký</th><th>Ghi vào Căn cứ</th><th className="text-right">Giá trị HĐ sau PL</th><th>Thay đổi bên mua</th><th>Mặt hàng</th><th /></tr></thead>
            <tbody>
              {c.appendices.map((a: any) => (
                <tr key={a.id} className="border-t">
                  <td className="py-2 font-medium">{a.appendixNumber}</td>
                  <td>{a.kind === 'CATALOG' ? <span className="badge-blue">Bảng giá / danh mục</span> : <span className="badge-amber">Sửa đổi</span>}</td>
                  <td>{a.signingDate ? dmy(a.signingDate) : <span className="badge-amber">thiếu</span>}</td>
                  <td>{isBasisAppendix(a) ? <span className="badge-green">Có</span> : <span className="text-xs text-slate-400">không (bảng giá kèm HĐ)</span>}</td>
                  <td className="text-right">{a.newValue != null ? money(a.newValue) : <span className="text-slate-400">không đổi</span>}</td>
                  <td className="text-xs text-slate-600">{[a.buyerAddress && 'địa chỉ', a.buyerBank && 'tài khoản', a.buyerRep && 'đại diện', a.buyerPosition && 'chức vụ'].filter(Boolean).join(', ')}</td>
                  <td>{a._count.items}</td>
                  <td className="text-right whitespace-nowrap space-x-1">
                    <button className="btn-secondary !px-2 !py-1" title="Sửa" onClick={() => setApEdit({ id: a.id, kind: a.kind, appendixNumber: a.appendixNumber, signingDate: ymd(a.signingDate), newValue: a.newValue ?? '', summary: a.summary ?? '', buyerAddress: a.buyerAddress ?? '', buyerBank: a.buyerBank ?? '', buyerRepTitle: a.buyerRepTitle ?? '', buyerRep: a.buyerRep ?? '', buyerPosition: a.buyerPosition ?? '' })}><Pencil size={14} /></button>
                    {a.fileName && <a className="btn-secondary !px-2 !py-1" href={`/api/appendices/${a.id}/file`} target="_blank"><Download size={14} /></a>}
                    <button className="btn-danger !px-2 !py-1" onClick={() => confirm(`Xóa phụ lục ${a.appendixNumber}?`) && run(() => api(`/api/appendices/${a.id}`, { method: 'DELETE' }), 'Đã xóa phụ lục.', [info.reload, items.reload])}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Danh mục hàng hóa ── */}
      <div className="card">
        <CardHead title={`Danh mục hàng hóa (${items.data.length} mặt hàng)`} onReload={items.reload} loading={items.loading}>
          <button className="btn-secondary !py-1" onClick={() => setNewItem({ itemName: '', unitPrice: '' })}><Plus size={14} /> Thêm tay</button>
        </CardHead>
        <Alert>{items.error}</Alert>
        <p className="text-xs text-slate-500 mb-3">
          BBNT lấy Tên hàng, ĐVT, Đơn giá ở đây; Số lượng lấy từ file Sale. Tổng theo SL trúng thầu: <b>{money(catalogTotal)} đ</b>
          {items.data.length > 0 && Math.abs(catalogTotal - effValue) > 1 && <span className="text-amber-700"> — khác giá trị HĐ {money(effValue)} đ</span>}
          {items.data.length > 0 && Math.abs(catalogTotal - effValue) <= 1 && <span className="text-green-700"> — khớp giá trị HĐ ✓</span>}
        </p>
        {!items.data.length ? <Empty>Chưa có mặt hàng — kéo thả file bảng giá vào ô ở mục Phụ lục.</Empty> : (
          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-500 sticky top-0 bg-white">
                <tr><th className="py-2">#</th><th>Mã</th><th>Tên hàng</th><th>Hoạt chất</th><th>Hàm lượng</th><th>Dạng / Đường dùng</th><th>Quy cách</th><th>SĐK</th><th>Nhà SX / Nước</th><th>ĐVT</th><th className="text-right">SL trúng thầu</th><th className="text-right">Đơn giá</th><th className="text-right">Thành tiền</th><th /></tr>
              </thead>
              <tbody>
                {items.data.map((i, n) => (
                  <tr key={i.id} className="border-t align-top">
                    <td className="py-1.5 text-slate-400">{n + 1}</td>
                    <td className="whitespace-nowrap">{i.itemCode}</td>
                    <td className="font-medium">{i.itemName}</td>
                    <td>{i.activeIngr}</td>
                    <td>{i.specification}</td>
                    <td>{[i.dosageForm, i.route].filter(Boolean).join(' / ')}</td>
                    <td>{i.packing}</td>
                    <td>{i.regNumber}</td>
                    <td>{[i.manufacturer, i.country].filter(Boolean).join(' / ')}</td>
                    <td>{i.unit}</td>
                    <td className="text-right">{i.quantity != null ? money(i.quantity) : ''}</td>
                    <td className="text-right">{money(i.unitPrice)}</td>
                    <td className="text-right">{i.quantity != null ? money(i.quantity * i.unitPrice) : ''}</td>
                    <td className="text-right">
                      <button className="btn-danger !px-1.5 !py-0.5" disabled={i._count?.invoiceLines > 0} title={i._count?.invoiceLines ? 'Đã có hóa đơn dùng mặt hàng này' : 'Xóa'} onClick={() => confirm(`Xóa "${i.itemName}"?`) && run(() => api(`/api/catalog/${i.id}`, { method: 'DELETE' }), undefined, [items.reload])}><Trash2 size={12} /></button>
                    </td>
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
            {[['itemName', 'Tên hàng *'], ['itemCode', 'Mã'], ['specification', 'Hàm lượng'], ['packing', 'Quy cách'], ['unit', 'ĐVT'], ['quantity', 'SL trúng thầu'], ['unitPrice', 'Đơn giá *']].map(([k, l]) => (
              <Field key={k} label={l}><input className="input" value={newItem[k] ?? ''} onChange={e => setNewItem({ ...newItem, [k]: e.target.value })} /></Field>
            ))}
            <div className="col-span-2 flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setNewItem(null)}>Hủy</button>
              <button className="btn-primary" onClick={() => run(() => api(`/api/contracts/${c.id}/items`, { body: newItem }), 'Đã thêm mặt hàng.', [items.reload]).then(ok => ok && setNewItem(null))}>Thêm</button>
            </div>
          </div>
        </Modal>
      )}

      {apEdit && (
        <Modal title={apEdit.id ? `Sửa phụ lục ${apEdit.appendixNumber}` : 'Thêm phụ lục nhập tay'} onClose={() => setApEdit(null)} wide>
          <div className="grid grid-cols-4 gap-3">
            <Field label="Loại" className="col-span-2">
              <select className="input" value={apEdit.kind} onChange={e => setApEdit({ ...apEdit, kind: e.target.value })}>
                <option value="CATALOG">Bảng giá / danh mục hàng hóa</option>
                <option value="AMENDMENT">Phụ lục sửa đổi (giá trị / thông tin bên mua)</option>
              </select>
            </Field>
            <Field label="Số phụ lục"><input className="input" value={apEdit.appendixNumber} onChange={e => setApEdit({ ...apEdit, appendixNumber: e.target.value })} /></Field>
            <Field label="Ngày ký"><input type="date" className="input" value={apEdit.signingDate} onChange={e => setApEdit({ ...apEdit, signingDate: e.target.value })} /></Field>
            {apEdit.kind === 'AMENDMENT' && (
              <>
                <Field label="Giá trị HĐ sau phụ lục" className="col-span-2" hint="Trống = không đổi"><input className="input" value={apEdit.newValue} onChange={e => setApEdit({ ...apEdit, newValue: e.target.value })} /></Field>
                <Field label="Tóm tắt" className="col-span-2"><input className="input" value={apEdit.summary} onChange={e => setApEdit({ ...apEdit, summary: e.target.value })} /></Field>
                {PARTY.map(([k, l]) => (
                  <Field key={k} label={l + ' (mới)'} className={k === 'buyerAddress' || k === 'buyerBank' ? 'col-span-2' : ''}><input className="input" value={apEdit[k]} onChange={e => setApEdit({ ...apEdit, [k]: e.target.value })} /></Field>
                ))}
              </>
            )}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button className="btn-secondary" onClick={() => setApEdit(null)}>Hủy</button>
            <button className="btn-primary" onClick={() => run(() => apEdit.id ? api(`/api/appendices/${apEdit.id}`, { method: 'PATCH', body: apEdit }) : api('/api/appendices', { body: { ...apEdit, contractId: c.id } }), apEdit.id ? 'Đã lưu phụ lục.' : 'Đã thêm phụ lục.', [info.reload]).then(ok => ok && setApEdit(null))}>Lưu</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
