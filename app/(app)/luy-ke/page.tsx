'use client'
// Lũy kế: kiểm tra theo Tỉnh → Viện → Hợp đồng; chọn cách tính; nhập tay số đầu kỳ, tiền về, hóa đơn.
import { Fragment, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Plus, Wallet, Receipt } from 'lucide-react'
import { api, useApi, PageHeader, CardHead, MonthPicker, Modal, Field, Alert, Empty, money, dmy, ymd } from '@/components/ui'

const MODES: Record<string, string> = {
  PREVIOUS_ONLY: 'Các hóa đơn trước (không gồm tháng này)',
  INCLUDE_CURRENT: 'Gồm cả hóa đơn tháng này',
  BY_PAYMENT_RECEIVED: 'Theo tiền đã về',
  NONE: 'Không tính lũy kế',
}
const SHORT: Record<string, string> = { PREVIOUS_ONLY: 'Đơn trước', INCLUDE_CURRENT: 'Gồm tháng này', BY_PAYMENT_RECEIVED: 'Tiền về', NONE: 'Không tính' }

type Row = {
  contractId: number; contractNumber: string; signingDate: string | null; hospitalId: number; hospitalName: string; province: string
  value: number; opening: number; prevInvoices: number; currentInvoices: number; paidTotal: number; cumulative: number
  baseDate: string | null; baseNote: string | null; baseValue: number
  mode: string; contractRule: string | null; rule: { description?: string | null } | null; invoiceCount: number; shipped: number; remaining: number
}

const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const sum = (rs: Row[], k: keyof Row) => rs.reduce((s, r) => s + (Number(r[k]) || 0), 0)
const parseMoney = (s: string) => Number(String(s).replace(/[^\d-]/g, '')) || 0

export default function LuyKePage() {
  const [month, setMonth] = useState(thisMonth())
  const [province, setProvince] = useState('')
  const [hospital, setHospital] = useState('')
  const { data, loading, reload, error } = useApi<{ month: string; rows: Row[] }>(`/api/cumulative?month=${month}`, { month, rows: [] })
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [pay, setPay] = useState<Row | null>(null)
  const [inv, setInv] = useState<Row | null>(null)

  const provinces = useMemo(() => Array.from(new Set(data.rows.map(r => r.province))).sort(), [data.rows])
  const hospitals = useMemo(() => Array.from(new Map(data.rows.filter(r => !province || r.province === province).map(r => [String(r.hospitalId), r.hospitalName])).entries()), [data.rows, province])
  const rows = data.rows.filter(r => (!province || r.province === province) && (!hospital || String(r.hospitalId) === hospital))
  const groups = useMemo(() => {
    const g = new Map<string, Map<string, Row[]>>()
    for (const r of rows) {
      if (!g.has(r.province)) g.set(r.province, new Map())
      const h = g.get(r.province)!
      if (!h.has(r.hospitalName)) h.set(r.hospitalName, [])
      h.get(r.hospitalName)!.push(r)
    }
    return g
  }, [rows])

  async function run(f: () => Promise<unknown>, ok: string) {
    setErr(''); setMsg('')
    try { await f(); setMsg(ok); reload() } catch (e: any) { setErr(e.message) }
  }
  const setMode = (r: Row, mode: string) => run(() => api('/api/rules/contract', { method: 'PUT', body: { contractId: r.contractId, mode: mode || null } }), `Đã đổi cách tính cho HĐ ${r.contractNumber}`)
  const setOpening = (r: Row, v: string) => {
    const n = parseMoney(v)
    if (n === (r.baseValue || 0)) return
    run(() => api(`/api/contracts/${r.contractId}`, { method: 'PATCH', body: { openingCumulative: n || null } }), `Đã lưu mốc lũy kế cho HĐ ${r.contractNumber}`)
  }
  const setBaseDate = (r: Row, v: string) => {
    if (v === ymd(r.baseDate)) return
    run(() => api(`/api/contracts/${r.contractId}`, { method: 'PATCH', body: { cumulativeBaseDate: v || null } }), `Đã đổi ngày mốc lũy kế cho HĐ ${r.contractNumber}`)
  }

  const Totals = ({ rs, label, cls }: { rs: Row[]; label: string; cls: string }) => (
    <tr className={cls}>
      <td colSpan={2} className="px-2 py-1.5">{label}</td>
      <td className="px-2 text-right">{money(sum(rs, 'value'))}</td>
      <td />
      <td className="px-2 text-right">{money(sum(rs, 'opening'))}</td>
      <td className="px-2 text-right">{money(sum(rs, 'prevInvoices'))}</td>
      <td className="px-2 text-right">{money(sum(rs, 'currentInvoices'))}</td>
      <td className="px-2 text-right">{money(sum(rs, 'paidTotal'))}</td>
      <td className="px-2 text-right">{money(sum(rs, 'cumulative'))}</td>
      <td className="px-2 text-right">{money(sum(rs, 'remaining'))}</td>
      <td />
    </tr>
  )

  return (
    <div className="space-y-4">
      <PageHeader title="Lũy kế" desc="Kiểm tra số lũy kế (Mục 6 mẫu 08A) theo tỉnh, viện, hợp đồng. Chọn cách tính cho từng hợp đồng, nhập tay số đầu kỳ / tiền về / hóa đơn mà không cần tải file." />
      <div className="card p-4 flex flex-wrap gap-3 items-end">
        <Field label="Tính đến tháng"><MonthPicker value={month} onChange={setMonth} /></Field>
        <Field label="Tỉnh">
          <select className="input" value={province} onChange={e => { setProvince(e.target.value); setHospital('') }}>
            <option value="">Tất cả tỉnh</option>
            {provinces.map(p => <option key={p}>{p}</option>)}
          </select>
        </Field>
        <Field label="Viện">
          <select className="input max-w-xs" value={hospital} onChange={e => setHospital(e.target.value)}>
            <option value="">Tất cả viện</option>
            {hospitals.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
        </Field>
      </div>
      {error && <Alert>{error}</Alert>}
      {err && <Alert>{err}</Alert>}
      {msg && <Alert kind="ok">{msg}</Alert>}

      <div className="card">
        <CardHead title={`Bảng lũy kế đến hết tháng ${month.split('-').reverse().join('/')}`} onReload={reload} loading={loading} />
        {!rows.length ? <Empty>{loading ? 'Đang tải…' : 'Chưa có hợp đồng nào.'}</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-2 py-2 text-left">Hợp đồng</th>
                  <th className="px-2 text-left">Cách tính lũy kế</th>
                  <th className="px-2 text-right">Giá trị HĐ</th>
                  <th className="px-2 text-right" title="Lũy kế đã có, tính đến hết ngày mốc (tự lấy từ file 08A bạn đẩy lên, hoặc gõ tay)">Mốc lũy kế · đến ngày</th>
                  <th className="px-2 text-right">HĐơn sau mốc, trước tháng</th>
                  <th className="px-2 text-right">HĐơn trong tháng</th>
                  <th className="px-2 text-right">Tiền đã về</th>
                  <th className="px-2 text-right">Lũy kế (Mục 6)</th>
                  <th className="px-2 text-right">Còn lại HĐ</th>
                  <th className="px-2">Nhập tay</th>
                </tr>
              </thead>
              <tbody>
                {Array.from(groups.entries()).map(([prov, hs]) => (
                  <Fragment key={prov}>
                    <tr className="bg-blue-50 font-semibold text-blue-900"><td colSpan={11} className="px-2 py-1.5">Tỉnh: {prov}</td></tr>
                    {Array.from(hs.entries()).map(([hn, cs]) => (
                      <Fragment key={hn}>
                        <tr className="bg-slate-50 font-medium"><td colSpan={11} className="px-2 py-1.5 pl-5">{hn}</td></tr>
                        {cs.map(r => (
                          <tr key={r.contractId} className="border-t align-top">
                            <td className="px-2 py-1.5 pl-8">
                              <Link href={`/hop-dong/${r.contractId}`} className="text-brand-link hover:underline">{r.contractNumber}</Link>
                              <div className="text-xs text-slate-500">{r.signingDate ? dmy(r.signingDate) : ''} · {r.invoiceCount} hóa đơn{r.baseDate ? ' sau mốc' : ''}</div>
                            </td>
                            <td className="px-2 py-1.5">
                              <select className="input !py-1 !px-2 !text-xs min-w-[170px]" value={r.contractRule ?? ''} onChange={e => setMode(r, e.target.value)}>
                                <option value="">Theo quy tắc viện ({SHORT[r.mode] ?? r.mode})</option>
                                {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                              </select>
                            </td>
                            <td className="px-2 py-1.5 text-right">{money(r.value)}</td>
                            <td className="px-2 py-1.5 text-right">
                              <input key={`${r.contractId}-${r.baseValue}`} className="input !py-0.5 !text-xs text-right w-28" defaultValue={r.baseValue ? money(r.baseValue) : ''} placeholder="0"
                                onBlur={e => setOpening(r, e.target.value)} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
                              <input key={`${r.contractId}-d-${r.baseDate}`} type="date" className="input !py-0.5 !text-xs w-28 mt-1" defaultValue={ymd(r.baseDate)} title="Hóa đơn đến hết ngày này coi như đã nằm trong mốc"
                                onBlur={e => setBaseDate(r, e.target.value)} />
                              {r.baseNote && <div className="text-[11px] text-slate-500 max-w-[14rem] ml-auto" title={r.baseNote}>{r.baseNote.length > 60 ? r.baseNote.slice(0, 60) + '…' : r.baseNote}</div>}
                              {r.baseDate && r.opening !== r.baseValue && <div className="text-[11px] text-amber-700">Tháng này trước mốc → dùng {money(r.opening)}</div>}
                            </td>
                            <td className="px-2 py-1.5 text-right">{money(r.prevInvoices)}</td>
                            <td className="px-2 py-1.5 text-right">{money(r.currentInvoices)}</td>
                            <td className="px-2 py-1.5 text-right">{money(r.paidTotal)}</td>
                            <td className="px-2 py-1.5 text-right font-semibold">{money(r.cumulative)}</td>
                            <td className={`px-2 py-1.5 text-right ${r.remaining < 0 ? 'text-red-600' : ''}`}>{money(r.remaining)}</td>
                            <td className="px-2 py-1.5 whitespace-nowrap">
                              <button className="btn-secondary !py-0.5 !px-2 !text-xs mr-1" onClick={() => setInv(r)} title="Thêm hóa đơn"><Receipt size={13} /> HĐơn</button>
                              <button className="btn-secondary !py-0.5 !px-2 !text-xs" onClick={() => setPay(r)} title="Thêm tiền về"><Wallet size={13} /> Tiền về</button>
                            </td>
                          </tr>
                        ))}
                        {cs.length > 1 && <Totals rs={cs} label={`Cộng ${hn}`} cls="border-t text-xs font-medium text-slate-700" />}
                      </Fragment>
                    ))}
                    <Totals rs={Array.from(hs.values()).flat()} label={`Cộng tỉnh ${prov}`} cls="border-t text-xs font-semibold text-blue-900 bg-blue-50/50" />
                  </Fragment>
                ))}
                {groups.size > 1 && <Totals rs={rows} label="TỔNG CỘNG" cls="border-t-2 font-bold" />}
              </tbody>
            </table>
          </div>
        )}
        <div className="p-3 text-xs text-slate-500 space-y-0.5 border-t">
          <p><b>Lũy kế</b> = Mốc + {'{'}Hóa đơn trước tháng | + Hóa đơn trong tháng | Tiền đã về{'}'} tùy cách tính. Đây chính là số in vào Mục 6 mẫu 08A của tháng đã chọn.</p>
          <p><b>Mốc lũy kế</b>: tự lấy khi bạn đẩy file 08A đã làm (Mục 6 + Mục 8 của file, tính đến ngày hóa đơn cuối trong file). Tháng sau cộng tiếp hóa đơn phát sinh sau ngày mốc — đẩy file 08A tháng mới hơn thì mốc tự dời lên. Cũng gõ tay được: gõ số rồi Enter, chọn ngày.</p>
          <p><b>Còn lại HĐ</b> = Giá trị HĐ − Mốc − hóa đơn sau mốc đến hết tháng.</p>
        </div>
      </div>

      {pay && <PaymentModal r={pay} onClose={() => setPay(null)} onSaved={() => { setPay(null); setMsg('Đã thêm tiền về'); reload() }} />}
      {inv && <InvoiceModal r={inv} month={month} onClose={() => setInv(null)} onSaved={() => { setInv(null); setMsg('Đã thêm hóa đơn'); reload() }} />}
    </div>
  )
}

function PaymentModal({ r, onClose, onSaved }: { r: Row; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ paidDate: new Date().toISOString().slice(0, 10), amount: '', note: '' })
  const [err, setErr] = useState('')
  async function save() {
    try {
      await api('/api/payments', { method: 'POST', body: { hospitalId: r.hospitalId, contractId: r.contractId, paidDate: f.paidDate, amount: parseMoney(f.amount), note: f.note } })
      onSaved()
    } catch (e: any) { setErr(e.message) }
  }
  return (
    <Modal title={`Thêm tiền về · HĐ ${r.contractNumber}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">{r.hospitalName}</p>
        <Field label="Ngày tiền về"><input type="date" className="input" value={f.paidDate} onChange={e => setF({ ...f, paidDate: e.target.value })} /></Field>
        <Field label="Số tiền (đ)"><input className="input" inputMode="numeric" value={f.amount} onChange={e => setF({ ...f, amount: money(parseMoney(e.target.value)) })} /></Field>
        <Field label="Ghi chú"><input className="input" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
        {err && <Alert>{err}</Alert>}
        <div className="flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Hủy</button><button className="btn-primary" onClick={save}><Plus size={14} /> Lưu</button></div>
      </div>
    </Modal>
  )
}

function InvoiceModal({ r, month, onClose, onSaved }: { r: Row; month: string; onClose: () => void; onSaved: () => void }) {
  const [items, setItems] = useState<any[]>([])
  const [f, setF] = useState({ invoiceNumber: '', invoiceDate: `${month}-${String(Math.min(new Date().getDate(), 28)).padStart(2, '0')}`, total: '' })
  const [qty, setQty] = useState<Record<number, string>>({})
  const [err, setErr] = useState('')
  useEffect(() => { api<any[]>(`/api/contracts/${r.contractId}/items`).then(setItems).catch(() => setItems([])) }, [r.contractId])
  const lines = items.filter(i => Number(qty[i.id]) > 0).map(i => ({ catalogItemId: i.id, quantity: Number(qty[i.id]), amount: Math.round(Number(qty[i.id]) * i.unitPrice) }))
  const linesTotal = lines.reduce((s, l) => s + l.amount, 0)
  async function save() {
    try {
      await api('/api/sales/manual', { method: 'POST', body: { contractId: r.contractId, invoiceNumber: f.invoiceNumber, invoiceDate: f.invoiceDate, total: parseMoney(f.total) || linesTotal || null, lines } })
      onSaved()
    } catch (e: any) { setErr(e.message) }
  }
  return (
    <Modal title={`Thêm hóa đơn · HĐ ${r.contractNumber}`} onClose={onClose} wide>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">{r.hospitalName}</p>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Số hóa đơn"><input className="input" value={f.invoiceNumber} onChange={e => setF({ ...f, invoiceNumber: e.target.value })} placeholder="VD 43212" /></Field>
          <Field label="Ngày hóa đơn"><input type="date" className="input" value={f.invoiceDate} onChange={e => setF({ ...f, invoiceDate: e.target.value })} /></Field>
          <Field label="Tổng tiền (đ)" hint={linesTotal ? `Để trống = theo hàng: ${money(linesTotal)}` : 'Hoặc nhập số lượng hàng bên dưới'}>
            <input className="input" inputMode="numeric" value={f.total} onChange={e => setF({ ...f, total: e.target.value ? money(parseMoney(e.target.value)) : '' })} />
          </Field>
        </div>
        {items.length > 0 && (
          <div className="border rounded-lg max-h-72 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs sticky top-0"><tr><th className="px-2 py-1 text-left">Hàng hóa (theo hợp đồng)</th><th className="px-2">ĐVT</th><th className="px-2 text-right">Đơn giá</th><th className="px-2 text-right w-28">Số lượng</th><th className="px-2 text-right">Thành tiền</th></tr></thead>
              <tbody>
                {items.map(i => (
                  <tr key={i.id} className="border-t">
                    <td className="px-2 py-1">{i.itemName}</td>
                    <td className="px-2 text-center">{i.unit}</td>
                    <td className="px-2 text-right">{money(i.unitPrice)}</td>
                    <td className="px-2"><input className="input !py-0.5 text-right" inputMode="decimal" value={qty[i.id] ?? ''} onChange={e => setQty({ ...qty, [i.id]: e.target.value.replace(/[^\d.]/g, '') })} /></td>
                    <td className="px-2 text-right">{Number(qty[i.id]) > 0 ? money(Number(qty[i.id]) * i.unitPrice) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500">Nhập số lượng hàng thì hóa đơn dùng được luôn để sinh Biên bản nghiệm thu; chỉ nhập tổng tiền thì chỉ dùng cho lũy kế / 08A.</p>
        {err && <Alert>{err}</Alert>}
        <div className="flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Hủy</button><button className="btn-primary" onClick={save}><Plus size={14} /> Lưu hóa đơn</button></div>
      </div>
    </Modal>
  )
}
