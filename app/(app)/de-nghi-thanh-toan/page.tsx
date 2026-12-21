'use client'
// Đề nghị thanh toán: tải file Sale → chọn khách → kiểm tra / sửa → lập Word + PDF + Excel theo mẫu mặc định hoặc mẫu riêng của khách.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Upload, Wand2, FileText, FileSpreadsheet, FileType2, Trash2, Eye, Zap } from 'lucide-react'
import { api, useApi, Alert, CardHead, Empty, Field, PageHeader, money, dmy, ymd } from '@/components/ui'
import { DNTT_TAGS, periodText } from '@/lib/dntt/shared'

type Inv = { raw: string; display: string; date: string; phaiThu: number; daThu: number; conPhaiThu: number; note?: string }
type Cust = { code: string; name: string; invoices: Inv[]; period: string; hasOwnTemplate: boolean; saved: { name: string; contractNumber: string; contractDate: string } | null }
type Parsed = { fileName: string; hasRemaining: boolean; warnings: string[]; customers: Cust[] }
type Tpl = { id: number; customerCode: string | null; name: string; createdAt: string; createdBy: string | null; report: { tag: string; text: string }[] | null; hasSource: boolean }
type Doc = { id: number; customerCode: string; customerName: string; period: string; docDate: string; total: number; invoiceCount: number; baseName: string; hasPdf: boolean; createdBy: string | null; createdAt: string }
type Made = { id: number; baseName: string; total: number; hasPdf: boolean; templateName: string; warnings: string[] }
type Col = 'conPhaiThu' | 'phaiThu'

const fileLinks = (id: number, hasPdf: boolean) => (
  <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
    {hasPdf && <a className="text-blue-700 hover:underline inline-flex items-center gap-1" href={`/api/dntt/documents/${id}?f=pdf&xem=1`} target="_blank" rel="noreferrer"><Eye size={14} />Xem PDF</a>}
    {hasPdf && <a className="text-blue-700 hover:underline inline-flex items-center gap-1" href={`/api/dntt/documents/${id}?f=pdf`}><FileType2 size={14} />PDF</a>}
    <a className="text-emerald-700 hover:underline inline-flex items-center gap-1" href={`/api/dntt/documents/${id}?f=xlsx`}><FileSpreadsheet size={14} />Excel</a>
    <a className="text-sky-700 hover:underline inline-flex items-center gap-1" href={`/api/dntt/documents/${id}?f=docx`}><FileText size={14} />Word</a>
  </span>
)

export default function DnttPage() {
  const me = useApi<any>('/api/auth/me', null)
  const canEdit = !!me.data && (me.data.isAdmin || me.data.permissions?.DE_NGHI_TT === 'edit')
  const tpls = useApi<Tpl[]>('/api/dntt/templates', [])
  const docs = useApi<Doc[]>('/api/dntt/documents', [])
  const defTpl = tpls.data.find(t => !t.customerCode)
  const ownTpls = tpls.data.filter(t => t.customerCode)

  const [sale, setSale] = useState<Parsed | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [made, setMade] = useState<Made | null>(null)
  const [tplMsg, setTplMsg] = useState<{ ok: string; report: { tag: string; text: string }[]; warnings: string[] } | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [batch, setBatch] = useState<{ code: string; name: string; ok?: Made; err?: string }[]>([])

  // Form của khách đang chọn
  const [name, setName] = useState('')
  const [contractNumber, setContractNumber] = useState('')
  const [contractDate, setContractDate] = useState('')
  const [docDate, setDocDate] = useState(ymd(new Date()))
  const [period, setPeriod] = useState('')
  const [periodEdited, setPeriodEdited] = useState(false)
  const [col, setCol] = useState<Col>('conPhaiThu')
  const [tplChoice, setTplChoice] = useState<'default' | 'customer'>('default')
  const [remember, setRemember] = useState(true)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [docFilter, setDocFilter] = useState('')

  const cust = sale?.customers.find(c => c.code === code) ?? null
  const amountOf = (i: Inv, c: Col) => (c === 'conPhaiThu' ? i.conPhaiThu : i.phaiThu)

  function pick(c: Cust, keepCol = col) {
    setCode(c.code)
    setMade(null)
    setError('')
    setName(c.saved?.name || c.name)
    setContractNumber(c.saved?.contractNumber ?? '')
    setContractDate(c.saved?.contractDate ?? '')
    setPeriod(c.period)
    setPeriodEdited(false)
    setTplChoice(c.hasOwnTemplate ? 'customer' : 'default')
    setRemember(true)
    setSel(new Set(c.invoices.filter(i => amountOf(i, keepCol) > 0).map(i => i.raw)))
  }

  // Kỳ tự theo các hóa đơn đang chọn (nếu chưa sửa tay)
  useEffect(() => {
    if (!cust || periodEdited) return
    setPeriod(periodText(cust.invoices.filter(i => sel.has(i.raw)).map(i => i.date)))
  }, [sel, cust, periodEdited])

  const chosen = cust ? cust.invoices.filter(i => sel.has(i.raw)) : []
  const total = chosen.reduce((s, i) => s + amountOf(i, col), 0)

  async function uploadSale(f: File) {
    setError('')
    setBusy('sale')
    setSale(null)
    setCode('')
    setMade(null)
    setBatch([])
    try {
      const form = new FormData()
      form.append('file', f)
      const r = await api<Parsed>('/api/dntt/parse', { form })
      setSale(r)
      const c0: Col = r.hasRemaining ? 'conPhaiThu' : 'phaiThu'
      setCol(c0)
      setTicked(new Set())
      if (r.customers.length === 1) pick(r.customers[0], c0)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  async function uploadTemplate(f: File, customerCode: string | null) {
    setError('')
    setTplMsg(null)
    setBusy('tpl')
    try {
      const form = new FormData()
      form.append('file', f)
      if (customerCode) form.append('customerCode', customerCode)
      const r = await api<any>('/api/dntt/templates', { form })
      setTplMsg({ ok: customerCode ? `Đã lưu mẫu riêng cho khách ${customerCode}.` : 'Đã lưu mẫu mặc định.', report: r.report, warnings: r.warnings })
      await tpls.reload()
      if (customerCode && sale) {
        setSale({ ...sale, customers: sale.customers.map(c => (c.code === customerCode ? { ...c, hasOwnTemplate: true } : c)) })
        if (customerCode === code) setTplChoice('customer')
      }
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  async function stopTemplate(t: Tpl) {
    if (!confirm(`Ngừng dùng mẫu "${t.name}"${t.customerCode ? ` của khách ${t.customerCode}` : ' (mẫu mặc định)'}?`)) return
    try {
      await api(`/api/dntt/templates/${t.id}`, { method: 'DELETE' })
      await tpls.reload()
      if (t.customerCode && sale) setSale({ ...sale, customers: sale.customers.map(c => (c.code === t.customerCode ? { ...c, hasOwnTemplate: false } : c)) })
      if (t.customerCode === code) setTplChoice('default')
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function generate() {
    if (!cust) return
    setError('')
    setMade(null)
    setBusy('gen')
    try {
      const r = await api<Made>('/api/dntt/generate', {
        body: {
          code: cust.code, name, contractNumber, contractDate, docDate, period, template: tplChoice, remember,
          invoices: chosen.map(i => ({ display: i.display, date: i.date, amount: amountOf(i, col), note: i.note })),
        },
      })
      setMade(r)
      if (remember && sale) setSale({ ...sale, customers: sale.customers.map(c => (c.code === cust.code ? { ...c, saved: { name, contractNumber, contractDate } } : c)) })
      docs.reload()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  // Lập nhanh cho nhiều khách: dùng thông tin đã lưu, mọi hóa đơn còn tiền, ngày lập = ngày đang chọn
  async function generateBatch() {
    if (!sale) return
    const list = sale.customers.filter(c => ticked.has(c.code))
    setBatch(list.map(c => ({ code: c.code, name: c.saved?.name || c.name })))
    setBusy('batch')
    for (const c of list) {
      const invs = c.invoices.filter(i => amountOf(i, col) > 0)
      try {
        const r = await api<Made>('/api/dntt/generate', {
          body: {
            code: c.code, name: c.saved?.name || c.name, contractNumber: c.saved?.contractNumber ?? '', contractDate: c.saved?.contractDate ?? '',
            docDate, period: periodText(invs.map(i => i.date)), template: c.hasOwnTemplate ? 'customer' : 'default', remember: false,
            invoices: invs.map(i => ({ display: i.display, date: i.date, amount: amountOf(i, col), note: i.note })),
          },
        })
        setBatch(b => b.map(x => (x.code === c.code ? { ...x, ok: r } : x)))
      } catch (e: any) {
        setBatch(b => b.map(x => (x.code === c.code ? { ...x, err: e.message } : x)))
      }
    }
    setBusy('')
    docs.reload()
  }

  async function removeDoc(d: Doc) {
    if (!confirm(`Xóa bộ file ${d.baseName} (Word, PDF, Excel)?`)) return
    try {
      await api(`/api/dntt/documents/${d.id}`, { method: 'DELETE' })
      docs.reload()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const shownDocs = useMemo(() => {
    const q = docFilter.trim().toLowerCase()
    return q ? docs.data.filter(d => `${d.customerCode} ${d.customerName} ${d.period} ${d.baseName}`.toLowerCase().includes(q)) : docs.data
  }, [docs.data, docFilter])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Đề nghị thanh toán"
        desc="Tải file Sale (bảng kê hóa đơn bán hàng) → chọn khách → kiểm tra tên khách, hợp đồng, hóa đơn → lập giấy đề nghị thanh toán ra Word, PDF và Excel. Dùng mẫu mặc định hoặc mẫu riêng của từng khách (viện)."
      />

      <Alert>{error}</Alert>

      {/* ── Mẫu ── */}
      <div className="card space-y-3">
        <CardHead title="Mẫu giấy đề nghị" onReload={tpls.reload} loading={tpls.loading} />
        <div className="grid md:grid-cols-2 gap-4 text-sm">
          <div className="rounded-lg border border-slate-200 p-3 space-y-2">
            <p className="font-semibold">Mẫu mặc định</p>
            {defTpl ? (
              <>
                <p><span className="badge-green">Đang dùng</span> <b>{defTpl.name}</b> <span className="text-slate-500">· {dmy(defTpl.createdAt)}</span></p>
                <p className="flex flex-wrap gap-3">
                  <a className="text-blue-700 hover:underline" href={`/api/dntt/templates/${defTpl.id}`}>Tải mẫu có thẻ</a>
                  {defTpl.hasSource && <a className="text-blue-700 hover:underline" href={`/api/dntt/templates/${defTpl.id}?f=goc`}>Tải file gốc</a>}
                </p>
              </>
            ) : (
              <p className="text-amber-700">Chưa có mẫu mặc định — tải lên 1 giấy đề nghị thanh toán (Word) đã điền sẵn của một khách bất kỳ.</p>
            )}
            {canEdit && <UploadButton label={defTpl ? 'Thay mẫu mặc định' : 'Tải mẫu mặc định'} accept=".docx,.doc" busy={busy === 'tpl'} onFile={f => uploadTemplate(f, null)} />}
          </div>
          <div className="rounded-lg border border-slate-200 p-3 space-y-2">
            <p className="font-semibold">Mẫu riêng theo khách (viện)</p>
            {ownTpls.length ? (
              <ul className="space-y-1">
                {ownTpls.map(t => (
                  <li key={t.id} className="flex flex-wrap items-center gap-2">
                    <span className="badge-blue">{t.customerCode}</span> {t.name}
                    <a className="text-blue-700 hover:underline" href={`/api/dntt/templates/${t.id}`}>tải</a>
                    {canEdit && <button className="text-red-600 hover:underline" onClick={() => stopTemplate(t)}>ngừng dùng</button>}
                  </li>
                ))}
              </ul>
            ) : <p className="text-slate-500">Chưa có. Chọn khách ở bước 2 rồi bấm "Tải mẫu riêng cho khách này".</p>}
          </div>
        </div>
        {tplMsg && (
          <Alert kind="ok">
            <p className="font-semibold">{tplMsg.ok} Các chỗ hệ thống sẽ tự điền:</p>
            <ul className="list-disc pl-5">{tplMsg.report.map((r, i) => <li key={i}><code>{r.tag}</code> ← {r.text}</li>)}</ul>
            {tplMsg.warnings.map(w => <p key={w} className="text-amber-700">⚠ {w}</p>)}
          </Alert>
        )}
        <details className="text-xs text-slate-600">
          <summary className="cursor-pointer select-none">Cách hệ thống dùng mẫu</summary>
          <div className="mt-2 space-y-1">
            <p>Tải lên file Word đã điền sẵn: hệ thống tự tìm các chỗ cần thay (ngày lập, tên khách sau "Kính gửi", số – ngày hợp đồng, kỳ, tổng tiền, bằng chữ, bảng hóa đơn) và giữ nguyên phần còn lại (tên công ty, tài khoản, người ký, định dạng).</p>
            <p>Muốn tự chỉnh: tải "mẫu có thẻ" về, sửa trong Word (giữ nguyên các thẻ trong ngoặc nhọn) rồi tải lên lại.</p>
            <ul className="list-disc pl-5">{DNTT_TAGS.map(([t, d]) => <li key={t}><code>{t}</code> — {d}</li>)}</ul>
          </div>
        </details>
      </div>

      {/* ── Bước 1: file Sale ── */}
      <div className="card space-y-3">
        <CardHead title="1. Tải file Sale" />
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-3">
            <UploadButton label="Chọn file Sale (.xml, .xlsx, .xls)" accept=".xml,.xlsx,.xls,.csv" busy={busy === 'sale'} primary onFile={uploadSale} />
            <span className="text-xs text-slate-500">File xuất từ phần mềm kế toán ("Bảng kê hóa đơn bán hàng"). Cần các cột: Số hóa đơn điện tử, Ngày ct, Mã khách, Tên khách, Phải thu / Còn phải thu. File chỉ được đọc, không lưu lại.</span>
          </div>
        ) : <p className="text-sm text-slate-500">Bạn chỉ có quyền xem các bộ đã lập.</p>}

        {sale && (
          <div className="space-y-2">
            <p className="text-sm">File <b>{sale.fileName}</b>: {sale.customers.length} khách, {sale.customers.reduce((s, c) => s + c.invoices.length, 0)} hóa đơn.{!sale.hasRemaining && ' File không có cột "Còn phải thu" — dùng cột "Phải thu".'}</p>
            {sale.warnings.length > 0 && <Alert kind="warn">{sale.warnings.slice(0, 8).map(w => <p key={w}>{w}</p>)}{sale.warnings.length > 8 && <p>… và {sale.warnings.length - 8} cảnh báo khác</p>}</Alert>}
            {sale.customers.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-slate-500 border-b">
                      {sale.customers.length > 1 && <th className="p-1.5 w-8"><input type="checkbox" title="Chọn tất cả để lập nhanh" checked={ticked.size === sale.customers.length} onChange={e => setTicked(e.target.checked ? new Set(sale.customers.map(c => c.code)) : new Set())} /></th>}
                      <th className="p-1.5">Mã khách</th><th className="p-1.5">Tên khách</th><th className="p-1.5 text-right">Số HĐ</th>
                      <th className="p-1.5 text-right">{col === 'conPhaiThu' ? 'Còn phải thu' : 'Phải thu'}</th><th className="p-1.5">Kỳ</th><th className="p-1.5">Đã lưu</th><th className="p-1.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {sale.customers.map(c => {
                      const sum = c.invoices.reduce((s, i) => s + amountOf(i, col), 0)
                      return (
                        <tr key={c.code} className={`border-b last:border-0 ${c.code === code ? 'bg-emerald-50' : ''}`}>
                          {sale.customers.length > 1 && <td className="p-1.5"><input type="checkbox" checked={ticked.has(c.code)} onChange={e => { const s = new Set(ticked); e.target.checked ? s.add(c.code) : s.delete(c.code); setTicked(s) }} /></td>}
                          <td className="p-1.5 font-mono text-xs">{c.code}</td>
                          <td className="p-1.5">{c.saved?.name || c.name}</td>
                          <td className="p-1.5 text-right">{c.invoices.length}</td>
                          <td className="p-1.5 text-right font-semibold">{money(sum)}</td>
                          <td className="p-1.5 text-xs">{c.period}</td>
                          <td className="p-1.5 text-xs">
                            {c.saved?.contractNumber ? <span className="badge-green">HĐ {c.saved.contractNumber}</span> : <span className="badge-amber">chưa có HĐ</span>}
                            {c.hasOwnTemplate && <span className="badge-blue ml-1">mẫu riêng</span>}
                          </td>
                          <td className="p-1.5 text-right"><button className="btn-secondary !py-1" onClick={() => pick(c)}>Chọn</button></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {sale.customers.length > 1 && canEdit && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button className="btn-secondary" disabled={!ticked.size || !!busy} onClick={generateBatch}><Zap size={15} /> Lập nhanh cho {ticked.size} khách đã tick</button>
                <span className="text-xs text-slate-500">Lập nhanh dùng tên & hợp đồng đã lưu của từng khách, mọi hóa đơn còn tiền, ngày lập {dmy(docDate + 'T00:00:00')}. Khách nào cần sửa thì bấm "Chọn" để lập riêng.</span>
              </div>
            )}
            {batch.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-3 text-sm space-y-1">
                {batch.map(b => (
                  <p key={b.code} className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs">{b.code}</span> {b.name}:
                    {b.ok ? <>{fileLinks(b.ok.id, b.ok.hasPdf)}{b.ok.warnings.length > 0 && <span className="text-amber-700 text-xs">⚠ {b.ok.warnings.join(' ')}</span>}</> : b.err ? <span className="text-red-600">{b.err}</span> : <span className="text-slate-400">đang lập…</span>}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Bước 2: kiểm tra & lập ── */}
      {cust && (
        <div className="card space-y-4">
          <CardHead title={`2. Kiểm tra & lập — ${cust.code}`} />
          <div className="grid md:grid-cols-4 gap-3">
            <Field label="Kính gửi (tên khách in trên giấy)" className="md:col-span-4" hint={cust.name !== name ? `Tên trong file Sale: ${cust.name}` : 'Tên lấy từ file Sale — sửa lại cho đúng chính tả nếu cần, hệ thống sẽ nhớ cho lần sau.'}>
              <input className="input" value={name} onChange={e => setName(e.target.value)} />
            </Field>
            <Field label="Số hợp đồng" className="md:col-span-2"><input className="input" value={contractNumber} onChange={e => setContractNumber(e.target.value)} placeholder="VD 12/2026/HĐMB" /></Field>
            <Field label="Ngày ký hợp đồng"><input type="date" className="input" value={contractDate} onChange={e => setContractDate(e.target.value)} /></Field>
            <Field label="Ngày lập giấy"><input type="date" className="input" value={docDate} onChange={e => setDocDate(e.target.value)} /></Field>
            <Field label="Kỳ (các đơn hàng …)" className="md:col-span-2" hint={periodEdited ? 'Đã sửa tay' : 'Tự theo ngày các hóa đơn đang chọn'}>
              <input className="input" value={period} onChange={e => { setPeriod(e.target.value); setPeriodEdited(true) }} />
            </Field>
            <Field label="Số tiền lấy theo cột">
              <select className="input" value={col} onChange={e => { const c = e.target.value as Col; setCol(c); setSel(new Set(cust.invoices.filter(i => amountOf(i, c) > 0).map(i => i.raw))) }} disabled={!sale?.hasRemaining}>
                <option value="conPhaiThu">Còn phải thu</option>
                <option value="phaiThu">Phải thu</option>
              </select>
            </Field>
            <Field label="Mẫu">
              <select className="input" value={tplChoice} onChange={e => setTplChoice(e.target.value as any)}>
                <option value="default">Mẫu mặc định</option>
                <option value="customer" disabled={!cust.hasOwnTemplate}>Mẫu riêng của khách{cust.hasOwnTemplate ? '' : ' (chưa có)'}</option>
              </select>
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Nhớ tên khách & hợp đồng cho lần sau</label>
            {canEdit && <UploadButton label="Tải mẫu riêng cho khách này" accept=".docx,.doc" busy={busy === 'tpl'} onFile={f => uploadTemplate(f, cust.code)} />}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="p-1.5 w-8"><input type="checkbox" checked={sel.size === cust.invoices.length} onChange={e => setSel(e.target.checked ? new Set(cust.invoices.map(i => i.raw)) : new Set())} /></th>
                  <th className="p-1.5">Số hóa đơn</th><th className="p-1.5">Ngày</th><th className="p-1.5 text-right">Phải thu</th><th className="p-1.5 text-right">Đã thu</th><th className="p-1.5 text-right">Còn phải thu</th><th className="p-1.5" />
                </tr>
              </thead>
              <tbody>
                {cust.invoices.map(i => (
                  <tr key={i.raw} className={`border-b last:border-0 ${sel.has(i.raw) ? '' : 'text-slate-400'}`}>
                    <td className="p-1.5"><input type="checkbox" checked={sel.has(i.raw)} onChange={e => { const s = new Set(sel); e.target.checked ? s.add(i.raw) : s.delete(i.raw); setSel(s) }} /></td>
                    <td className="p-1.5 font-mono text-xs">{i.display}</td>
                    <td className="p-1.5">{dmy(i.date + 'T00:00:00')}</td>
                    <td className={`p-1.5 text-right ${col === 'phaiThu' ? 'font-semibold' : ''}`}>{money(i.phaiThu)}</td>
                    <td className="p-1.5 text-right">{i.daThu ? money(i.daThu) : ''}</td>
                    <td className={`p-1.5 text-right ${col === 'conPhaiThu' ? 'font-semibold' : ''}`}>{money(i.conPhaiThu)}</td>
                    <td className="p-1.5 text-xs">{i.conPhaiThu <= 0 && i.phaiThu > 0 ? <span className="badge-slate">đã thu đủ</span> : i.daThu > 0 ? <span className="badge-amber">đã thu một phần</span> : null}</td>
                  </tr>
                ))}
                <tr className="font-semibold"><td /><td className="p-1.5" colSpan={4}>Đề nghị: {chosen.length} hóa đơn</td><td className="p-1.5 text-right text-base">{money(total)}</td><td /></tr>
              </tbody>
            </table>
          </div>

          {(!contractNumber || !contractDate) && <Alert kind="warn">Chưa đủ số / ngày hợp đồng — giấy sẽ để dấu chấm ở chỗ đó. Điền vào ô phía trên (hệ thống nhớ cho lần sau).</Alert>}
          {canEdit && (
            <div className="flex justify-end">
              <button className="btn-primary" disabled={!!busy || !chosen.length || !name.trim() || total <= 0} onClick={generate}>
                <Wand2 size={16} /> {busy === 'gen' ? 'Đang lập…' : 'Lập đề nghị thanh toán (Word + PDF + Excel)'}
              </button>
            </div>
          )}
          {made && (
            <Alert kind="ok">
              <p>Đã lập <b>{made.baseName}</b> — tổng {money(made.total)} đồng (mẫu: {made.templateName}).</p>
              <p className="mt-1">{fileLinks(made.id, made.hasPdf)}</p>
              {made.warnings.map(w => <p key={w} className="text-amber-700">⚠ {w}</p>)}
            </Alert>
          )}
        </div>
      )}

      {/* ── Đã lập ── */}
      <div className="card space-y-3">
        <CardHead title="Đã lập gần đây" onReload={docs.reload} loading={docs.loading}>
          <input className="input !w-56 !py-1" placeholder="Tìm mã / tên khách…" value={docFilter} onChange={e => setDocFilter(e.target.value)} />
        </CardHead>
        {shownDocs.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="p-1.5">Ngày lập</th><th className="p-1.5">Khách</th><th className="p-1.5">Kỳ</th><th className="p-1.5 text-right">Số HĐ</th><th className="p-1.5 text-right">Tổng tiền</th><th className="p-1.5">Tải về</th><th className="p-1.5">Người lập</th><th className="p-1.5" />
                </tr>
              </thead>
              <tbody>
                {shownDocs.map(d => (
                  <tr key={d.id} className="border-b last:border-0 align-top">
                    <td className="p-1.5 whitespace-nowrap">{dmy(d.docDate)}</td>
                    <td className="p-1.5"><span className="font-mono text-xs text-slate-500">{d.customerCode}</span> {d.customerName}</td>
                    <td className="p-1.5 text-xs">{d.period}</td>
                    <td className="p-1.5 text-right">{d.invoiceCount}</td>
                    <td className="p-1.5 text-right font-semibold">{money(d.total)}</td>
                    <td className="p-1.5 text-xs">{fileLinks(d.id, d.hasPdf)}</td>
                    <td className="p-1.5 text-xs text-slate-500">{d.createdBy}<br />{new Date(d.createdAt).toLocaleString('vi-VN')}</td>
                    <td className="p-1.5 text-right">{canEdit && <button className="text-red-600 hover:text-red-700" title="Xóa bộ file này" onClick={() => removeDoc(d)}><Trash2 size={15} /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>{docFilter ? 'Không có bộ nào khớp.' : 'Chưa lập giấy đề nghị nào.'}</Empty>}
      </div>
    </div>
  )
}

function UploadButton({ label, accept, onFile, busy, primary }: { label: string; accept: string; onFile: (f: File) => void; busy?: boolean; primary?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
      <button type="button" className={primary ? 'btn-primary' : 'btn-secondary'} disabled={busy} onClick={() => ref.current?.click()}>
        <Upload size={15} /> {busy ? 'Đang xử lý…' : label}
      </button>
    </>
  )
}
