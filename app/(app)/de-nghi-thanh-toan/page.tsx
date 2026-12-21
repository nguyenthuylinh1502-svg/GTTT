'use client'
// Lập đề nghị thanh toán: tải file Sale → chọn viện → kiểm tra / sửa → lập Word + PDF + Excel.
// Mẫu quản lý ở /de-nghi-thanh-toan/mau, các bộ đã lập ở /de-nghi-thanh-toan/kho.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Wand2, Zap } from 'lucide-react'
import { api, useApi, Alert, CardHead, Field, PageHeader, money, dmy, ymd } from '@/components/ui'
import { periodText } from '@/lib/dntt/shared'
import { FileLinks, TplReportAlert, UploadButton, canEditDntt, uploadDnttTemplate, type Tpl, type TplUploadResult } from '@/components/dntt'

type Inv = { raw: string; display: string; date: string; phaiThu: number; daThu: number; conPhaiThu: number; note?: string }
type Cust = {
  code: string
  name: string
  province: string
  invoices: Inv[]
  period: string
  hasOwnTemplate: boolean
  saved: { name: string; province: string; contractNumber: string; contractDate: string } | null
}
type Parsed = { fileName: string; hasRemaining: boolean; warnings: string[]; customers: Cust[] }
type Made = { id: number; baseName: string; total: number; hasPdf: boolean; templateName: string; warnings: string[] }
type Col = 'conPhaiThu' | 'phaiThu'

const provOf = (c: Cust) => c.saved?.province || c.province || ''

export default function DnttPage() {
  const me = useApi<any>('/api/auth/me', null)
  const canEdit = canEditDntt(me.data)
  const tpls = useApi<Tpl[]>('/api/dntt/templates', [])
  const defTpl = tpls.data.find(t => !t.customerCode)

  const [sale, setSale] = useState<Parsed | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [made, setMade] = useState<Made | null>(null)
  const [tplMsg, setTplMsg] = useState<{ title: string; r: TplUploadResult } | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [batch, setBatch] = useState<{ code: string; name: string; ok?: Made; err?: string }[]>([])

  // Form của khách đang chọn
  const [name, setName] = useState('')
  const [province, setProvince] = useState('')
  const [contractNumber, setContractNumber] = useState('')
  const [contractDate, setContractDate] = useState('')
  const [docDate, setDocDate] = useState(ymd(new Date()))
  const [period, setPeriod] = useState('')
  const [periodEdited, setPeriodEdited] = useState(false)
  const [col, setCol] = useState<Col>('conPhaiThu')
  const [tplChoice, setTplChoice] = useState<'default' | 'customer'>('default')
  const [remember, setRemember] = useState(true)
  const [sel, setSel] = useState<Set<string>>(new Set())

  const cust = sale?.customers.find(c => c.code === code) ?? null
  const amountOf = (i: Inv, c: Col) => (c === 'conPhaiThu' ? i.conPhaiThu : i.phaiThu)

  function pick(c: Cust, keepCol = col) {
    setCode(c.code)
    setMade(null)
    setError('')
    setName(c.saved?.name || c.name)
    setProvince(provOf(c))
    setTplMsg(null)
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

  // Lối tắt: tải mẫu riêng cho viện đang chọn (viện chưa có trong danh sách thì tự thêm). Quản lý đầy đủ ở mục Mẫu theo viện.
  async function uploadOwnTemplate(f: File) {
    if (!cust) return
    setError('')
    setTplMsg(null)
    setBusy('tpl')
    try {
      const r = await uploadDnttTemplate(f, cust.code, { name: name.trim() || cust.name, province })
      setTplMsg({ title: `Đã lưu mẫu riêng cho ${name.trim() || cust.name}.`, r })
      if (sale) setSale({ ...sale, customers: sale.customers.map(c => (c.code === cust.code ? { ...c, hasOwnTemplate: true } : c)) })
      setTplChoice('customer')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy('')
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
          code: cust.code, name, province, contractNumber, contractDate, docDate, period, template: tplChoice, remember,
          invoices: chosen.map(i => ({ display: i.display, date: i.date, amount: amountOf(i, col), note: i.note })),
        },
      })
      setMade(r)
      if (remember && sale) setSale({ ...sale, customers: sale.customers.map(c => (c.code === cust.code ? { ...c, saved: { name, province, contractNumber, contractDate } } : c)) })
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
            code: c.code, name: c.saved?.name || c.name, province: provOf(c), contractNumber: c.saved?.contractNumber ?? '', contractDate: c.saved?.contractDate ?? '',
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
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Lập đề nghị thanh toán"
        desc="Tải file Sale (bảng kê hóa đơn bán hàng) → chọn viện → kiểm tra tên viện, hợp đồng, hóa đơn → lập giấy đề nghị thanh toán ra Word, PDF và Excel."
      >
        <Link href="/de-nghi-thanh-toan/mau" className="btn-secondary">📑 Mẫu theo viện</Link>
        <Link href="/de-nghi-thanh-toan/kho" className="btn-secondary">🗂️ Kho đề nghị</Link>
      </PageHeader>

      <Alert>{error}</Alert>
      {!tpls.loading && !defTpl && (
        <Alert kind="warn">Chưa có mẫu mặc định — vào <Link className="underline font-semibold" href="/de-nghi-thanh-toan/mau">Mẫu theo viện</Link> để tải lên trước khi lập.</Alert>
      )}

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
                      <th className="p-1.5">Mã khách</th><th className="p-1.5">Tên viện</th><th className="p-1.5">Tỉnh</th><th className="p-1.5 text-right">Số HĐ</th>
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
                          <td className="p-1.5 text-xs whitespace-nowrap">{provOf(c) || <span className="text-slate-400">—</span>}</td>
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
                <span className="text-xs text-slate-500">Lập nhanh dùng tên, hợp đồng, mẫu đã lưu của từng viện, mọi hóa đơn còn tiền, ngày lập {dmy(docDate + 'T00:00:00')}. Viện nào cần sửa thì bấm "Chọn" để lập riêng.</span>
              </div>
            )}
            {batch.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-3 text-sm space-y-1">
                {batch.map(b => (
                  <p key={b.code} className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs">{b.code}</span> {b.name}:
                    {b.ok ? <><FileLinks id={b.ok.id} hasPdf={b.ok.hasPdf} />{b.ok.warnings.length > 0 && <span className="text-amber-700 text-xs">⚠ {b.ok.warnings.join(' ')}</span>}</> : b.err ? <span className="text-red-600">{b.err}</span> : <span className="text-slate-400">đang lập…</span>}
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
            <Field label="Kính gửi (tên viện in trên giấy)" className="md:col-span-3" hint={tplChoice === 'customer' ? 'Đang dùng mẫu riêng: tên viện in như trong mẫu; tên ở đây dùng cho danh sách & kho.' : cust.name !== name ? `Tên trong file Sale: ${cust.name}` : 'Tên lấy từ file Sale — sửa lại cho đúng chính tả nếu cần, hệ thống sẽ nhớ cho lần sau.'}>
              <input className="input" value={name} onChange={e => setName(e.target.value)} />
            </Field>
            <Field label="Tỉnh / Thành phố" hint={cust.province && cust.province !== province ? `Trong file Sale: ${cust.province}` : 'Xếp kho theo tỉnh'}>
              <input className="input" value={province} onChange={e => setProvince(e.target.value)} placeholder="VD Hà Nội" />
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
                <option value="customer" disabled={!cust.hasOwnTemplate}>Mẫu riêng của viện{cust.hasOwnTemplate ? '' : ' (chưa có)'}</option>
              </select>
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Nhớ tên viện, tỉnh & hợp đồng cho lần sau</label>
            {canEdit && !cust.hasOwnTemplate && (
              <span className="inline-flex flex-wrap items-center gap-2 text-slate-500">
                Viện này chưa có mẫu riêng.
                <UploadButton small label="Tải mẫu riêng cho viện này" accept=".docx,.doc" busy={busy === 'tpl'} onFile={uploadOwnTemplate} />
              </span>
            )}
            {cust.hasOwnTemplate && <span className="text-slate-500">Viện có mẫu riêng — xem / thay ở <Link className="text-blue-700 hover:underline" href="/de-nghi-thanh-toan/mau">Mẫu theo viện</Link>.</span>}
          </div>
          {tplMsg && <TplReportAlert title={tplMsg.title} r={tplMsg.r} onClose={() => setTplMsg(null)} />}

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
              <p>Đã lập <b>{made.baseName}</b> — tổng {money(made.total)} đồng (mẫu: {made.templateName}). Đã cất vào <Link className="underline" href={`/de-nghi-thanh-toan/kho?q=${encodeURIComponent(cust.code)}`}>Kho đề nghị</Link>.</p>
              <p className="mt-1"><FileLinks id={made.id} hasPdf={made.hasPdf} /></p>
              {made.warnings.map(w => <p key={w} className="text-amber-700">⚠ {w}</p>)}
            </Alert>
          )}
        </div>
      )}
    </div>
  )
}
