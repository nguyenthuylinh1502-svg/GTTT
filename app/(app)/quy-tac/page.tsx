'use client'
import { useState } from 'react'
import { Plus, Trash2, Download, Upload, FileText, Check } from 'lucide-react'
import { api, useApi, Alert, CardHead, Empty, Field, PageHeader } from '@/components/ui'
import { COMMON_TAGS, TAGS_08A, TAGS_BBNT } from '@/lib/docs/tags'

const MODES: Record<string, string> = {
  PREVIOUS_ONLY: 'Tổng các đơn trước (không gồm kỳ này)',
  INCLUDE_CURRENT: 'Tổng các đơn trước + cả kỳ này',
  BY_PAYMENT_RECEIVED: 'Theo tiền đã về tài khoản',
  NONE: 'Không tính (để 0)',
}

export default function RulesPage() {
  const hs = useApi<any[]>('/api/hospitals', [])
  const rules = useApi<any[]>('/api/rules', [])
  return (
    <div className="p-6 space-y-6">
      <PageHeader title="Quy tắc lũy kế & Mẫu riêng" desc="Quy tắc từ File Note: mỗi viện / danh mục tính lũy kế Mục 6 khác nhau. Mẫu riêng: viện nào có câu chữ khác thì tải mẫu Word riêng cho viện đó." />
      <QuickRulesCard hs={hs} rules={rules} />
      <RulesCard hospitals={hs.data} rulesApi={rules} />
      <TemplatesCard hospitals={hs.data} />
    </div>
  )
}

const SHORT: Record<string, string> = {
  PREVIOUS_ONLY: 'Các đơn trước',
  INCLUDE_CURRENT: 'Gồm cả đơn này',
  BY_PAYMENT_RECEIVED: 'Theo tiền đã về',
  NONE: 'Không lũy kế',
}

/** Bảng tích nhanh: mỗi viện 1 dòng, tích ô cách tính → lưu ngay. Tải File Note để hệ thống tự tích gợi ý. */
function QuickRulesCard({ hs, rules }: { hs: ReturnType<typeof useApi<any[]>>; rules: ReturnType<typeof useApi<any[]>> }) {
  const [sugg, setSugg] = useState<Record<number, { mode: string; line: string }>>({})
  const [unmatched, setUnmatched] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const current = (hid: number) => rules.data.find(r => r.hospitalId === hid && !r.contractId && !r.category && r.isActive)

  async function save(items: { hospitalId: number; mode: string | null; description?: string }[], ok: string) {
    setBusy(true)
    setError('')
    setMsg('')
    try {
      await api('/api/rules/quick', { method: 'PUT', body: { items } })
      setMsg(ok)
      rules.reload()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function readNote(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setError('')
    setMsg('')
    try {
      const fd = new FormData()
      fd.append('file', file)
      const r = await api<any>('/api/rules/note', { form: fd })
      setSugg(Object.fromEntries(r.suggestions.map((s: any) => [s.hospitalId, { mode: s.mode, line: s.line }])))
      setUnmatched(r.unmatched)
      setMsg(r.suggestions.length ? `Đọc "${r.fileName}": gợi ý ${r.suggestions.length} viện (ô viền vàng). Kiểm tra rồi bấm "Áp dụng gợi ý".` : `Không tìm thấy tên viện + cách tính trong "${r.fileName}".`)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const pending = Object.entries(sugg)
  return (
    <div className="card space-y-3">
      <CardHead title="Tích nhanh cách tính lũy kế Mục 6 theo từng viện" onReload={() => { rules.reload(); hs.reload() }} loading={rules.loading || hs.loading}>
        <label className={'btn-secondary !py-1 cursor-pointer ' + (busy ? 'opacity-50' : '')}>
          <FileText size={14} /> Đọc File Note
          <input type="file" accept=".docx,.doc,.pdf,.xlsx,.xls,.csv,.txt" className="hidden" onChange={readNote} disabled={busy} />
        </label>
        {pending.length > 0 && (
          <button className="btn-primary !py-1" disabled={busy} onClick={() => save(pending.map(([hid, s]) => ({ hospitalId: Number(hid), mode: s.mode, description: 'File Note: ' + s.line })), `Đã áp dụng ${pending.length} gợi ý.`).then(() => setSugg({}))}>
            <Check size={14} /> Áp dụng gợi ý ({pending.length})
          </button>
        )}
      </CardHead>
      <p className="text-xs text-slate-500">Bấm vào ô để chọn — lưu ngay. Bấm lại ô đang chọn để bỏ (về mặc định “các đơn trước”). File Note có thể là Word, PDF, Excel hoặc txt, mỗi dòng ghi tên viện và cách tính, VD: “BV Ba Bể: lũy kế cả đơn này”, “TTYT Na Rì tính theo tiền đã về”.</p>
      <Alert>{error}</Alert>
      {msg && <Alert kind="ok">{msg}</Alert>}
      {unmatched.length > 0 && <Alert kind="warn">Dòng có cách tính nhưng không nhận ra viện: {unmatched.map((u, i) => <div key={i}>• {u}</div>)}</Alert>}
      {!hs.data.length ? <Empty>Chưa có khách hàng — tải hợp đồng lên trước, khách hàng sẽ tự được tạo.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-slate-500">
              <tr><th className="text-left py-2">Khách hàng</th>{Object.entries(SHORT).map(([k, v]) => <th key={k} className="px-2 text-center" title={MODES[k]}>{v}</th>)}<th className="text-left pl-3">Ghi chú</th></tr>
            </thead>
            <tbody>
              {hs.data.map(h => {
                const cur = current(h.id)
                const sg = sugg[h.id]
                return (
                  <tr key={h.id} className="border-t">
                    <td className="py-2 font-medium">{h.name}</td>
                    {Object.keys(SHORT).map(m => {
                      const on = cur?.cumulativeMode === m
                      const suggested = sg?.mode === m
                      return (
                        <td key={m} className="text-center px-2">
                          <input
                            type="checkbox"
                            className={'w-5 h-5 cursor-pointer ' + (suggested ? 'outline outline-2 outline-amber-400 rounded' : '')}
                            checked={suggested || (on && !sg)}
                            disabled={busy}
                            onChange={() => {
                              if (sg) {
                                const { [h.id]: _x, ...rest } = sugg
                                setSugg(rest)
                                if (suggested) return save([{ hospitalId: h.id, mode: m, description: 'File Note: ' + sg.line }], `${h.name}: ${SHORT[m]}`)
                              }
                              save([{ hospitalId: h.id, mode: on ? null : m }], `${h.name}: ${on ? 'bỏ chọn (dùng mặc định)' : SHORT[m]}`)
                            }}
                          />
                        </td>
                      )
                    })}
                    <td className="pl-3 text-xs text-slate-500">{sg ? <span className="text-amber-700">Gợi ý: “{sg.line}”</span> : cur?.description}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function RulesCard({ hospitals, rulesApi }: { hospitals: any[]; rulesApi: ReturnType<typeof useApi<any[]>> }) {
  const { data: rules, reload, loading } = rulesApi
  const [f, setF] = useState<any>({ hospitalId: '', contractId: '', category: '', cumulativeMode: 'PREVIOUS_ONLY', description: '' })
  const { data: contracts } = useApi<any[]>(f.hospitalId ? `/api/contracts?hospitalId=${f.hospitalId}` : null, [])
  const [error, setError] = useState('')
  async function add() {
    setError('')
    try {
      await api('/api/rules', { body: f })
      setF({ ...f, description: '', category: '', contractId: '' })
      reload()
    } catch (e: any) {
      setError(e.message)
    }
  }
  return (
    <details className="card space-y-3">
      <summary className="font-semibold cursor-pointer">Quy tắc chi tiết (theo hợp đồng / danh mục) — {rules.length} quy tắc</summary>
      <CardHead title="" onReload={reload} loading={loading} />
      <p className="text-xs text-slate-500">Ưu tiên khi trùng: theo hợp đồng › theo viện + danh mục › theo viện › quy tắc chung. Chưa có quy tắc nào khớp thì mặc định “tổng các đơn trước”. Ở bước xem trước vẫn sửa tay được số lũy kế.</p>
      <div className="grid grid-cols-6 gap-3 items-end">
        <Field label="Khách hàng">
          <select className="input" value={f.hospitalId} onChange={e => setF({ ...f, hospitalId: e.target.value, contractId: '' })}>
            <option value="">(Chung mọi viện)</option>
            {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </Field>
        <Field label="Hợp đồng">
          <select className="input" value={f.contractId} onChange={e => setF({ ...f, contractId: e.target.value })} disabled={!f.hospitalId}>
            <option value="">(Mọi HĐ)</option>
            {contracts.map(c => <option key={c.id} value={c.id}>{c.contractNumber}</option>)}
          </select>
        </Field>
        <Field label="Danh mục" hint="Trùng ô Danh mục của HĐ"><input className="input" value={f.category} onChange={e => setF({ ...f, category: e.target.value })} placeholder="(Mọi danh mục)" /></Field>
        <Field label="Cách tính lũy kế" className="col-span-2">
          <select className="input" value={f.cumulativeMode} onChange={e => setF({ ...f, cumulativeMode: e.target.value })}>
            {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <button className="btn-primary justify-center" onClick={add}><Plus size={16} /> Thêm</button>
        <Field label="Ghi chú (nguồn File Note)" className="col-span-6"><input className="input" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></Field>
      </div>
      <Alert>{error}</Alert>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500"><tr><th className="py-2">Áp dụng cho</th><th>Cách tính</th><th>Ghi chú</th><th>Bật</th><th /></tr></thead>
        <tbody>
          {rules.map(r => (
            <tr key={r.id} className="border-t">
              <td className="py-2">{r.hospital?.name ?? 'Mọi viện'}{r.contract && ` › HĐ ${r.contract.contractNumber}`}{r.category && ` › ${r.category}`}</td>
              <td>{MODES[r.cumulativeMode]}</td>
              <td className="text-slate-500">{r.description}</td>
              <td><input type="checkbox" checked={r.isActive} onChange={e => api(`/api/rules/${r.id}`, { method: 'PATCH', body: { isActive: e.target.checked } }).then(reload)} /></td>
              <td className="text-right"><button className="btn-danger !px-2 !py-1" onClick={() => confirm('Xóa quy tắc?') && api(`/api/rules/${r.id}`, { method: 'DELETE' }).then(reload)}><Trash2 size={14} /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rules.length && <Empty>Chưa có quy tắc riêng.</Empty>}
    </details>
  )
}

function TemplatesCard({ hospitals }: { hospitals: any[] }) {
  const { data: list, reload, loading } = useApi<any[]>('/api/templates', [])
  const [hospitalId, setHospitalId] = useState('')
  const [docType, setDocType] = useState('')
  const [report, setReport] = useState<any>(null)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setMsg('')
    setReport(null)
    const form = new FormData()
    form.append('file', file)
    if (docType) form.append('docType', docType)
    if (hospitalId) form.append('hospitalId', hospitalId)
    try {
      const r = await api<any>('/api/templates', { form })
      setReport(r)
      if (!r.template) { setMsg(`Đã nhận mẫu ${r.docType === 'MAU_08A' ? '08A' : 'BBNT'}. ${r.note}`); reload(); return }
      setMsg(
        `Đã lưu mẫu ${r.docType === 'MAU_08A' ? '08A' : 'BBNT'} cho ${r.hospital ? r.hospital.name : 'mọi viện'}` +
          (r.createdHospital ? ' (đã tự tạo khách hàng từ khối Bên A của file)' : '') +
          (r.report.length ? ` — tự chuyển ${r.report.length} chỗ thành dữ liệu tự điền.` : '.') +
          ' Từ giờ sinh file sẽ theo đúng bố cục này, nội dung lấy từ hợp đồng, phụ lục và Sale.' + (r.note ? ' ' + r.note : ''),
      )
      reload()
    } catch (err: any) {
      setError(err.message)
    }
  }
  return (
    <div className="card space-y-3">
      <CardHead title="Mẫu riêng từng viện (Word có thẻ)" onReload={reload} loading={loading} />
      <ol className="text-sm text-slate-600 list-decimal ml-5 space-y-1">
        <li>Tải lên <b>1 file 08A hoặc Biên bản nghiệm thu đã làm trước đây</b> của viện (Word .docx/.doc, Excel, PDF… đã điền đầy đủ) — không cần sửa gì. File Word sẽ được giữ đúng bố cục.</li>
        <li>Hệ thống tự nhận loại mẫu và viện, tự tìm các chỗ là số HĐ, ngày, Bên A, Bên B, hóa đơn, bảng hàng, tổng tiền, bằng chữ… và thay bằng dữ liệu tự điền. Bố cục, câu chữ, định dạng giữ nguyên.</li>
        <li>Lần sau sinh file cho viện đó: nội dung lấy từ hợp đồng + phụ lục + Sale, theo đúng bố cục file mẫu. Lề luôn là trái 1.18″, các lề khác 0.79″.</li>
      </ol>
      <div className="flex gap-3 items-end">
        <Field label="Áp dụng cho">
          <select className="input" value={hospitalId} onChange={e => setHospitalId(e.target.value)}>
            <option value="">Tự nhận theo file</option>
            {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </Field>
        <Field label="Loại mẫu">
          <select className="input" value={docType} onChange={e => setDocType(e.target.value)}>
            <option value="">Tự nhận</option>
            <option value="MAU_08A">Mẫu 08A</option>
            <option value="BBNT">BBNT</option>
          </select>
        </Field>
        <label className="btn-primary cursor-pointer"><Upload size={16} /> Tải file mẫu<input type="file" accept=".docx,.doc,.rtf,.odt,.xlsx,.xls,.pdf,.htm,.html" className="hidden" onChange={upload} /></label>
      </div>
      <Alert>{error}</Alert>
      {msg && <Alert kind="ok">{msg}</Alert>}
      {report?.report?.length > 0 && (
        <details className="text-sm border rounded-lg p-3" open>
          <summary className="cursor-pointer font-medium">Các chỗ đã chuyển thành dữ liệu tự điền ({report.report.length})</summary>
          <table className="w-full text-xs mt-2">
            <tbody>
              {report.report.map((x: any, i: number) => (
                <tr key={i} className="border-t"><td className="py-1 pr-3 text-slate-600">{x.text}</td><td className="font-mono text-blue-700 whitespace-nowrap">→ {x.tag}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-slate-500 mt-2">Muốn xem mẫu đã tạo: bấm nút tải ⬇ ở dòng mẫu bên dưới.</p>
        </details>
      )}
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500"><tr><th className="py-2">Viện</th><th>Loại</th><th>Tên mẫu</th><th>Đang dùng</th><th /></tr></thead>
        <tbody>
          {list.map(t => (
            <tr key={t.id} className="border-t">
              <td className="py-2">{t.hospital?.name ?? 'Mọi viện'}</td>
              <td>{t.docType === 'MAU_08A' ? '08A' : 'BBNT'}</td>
              <td>{t.name}</td>
              <td><input type="checkbox" checked={t.isActive} onChange={e => api(`/api/templates/${t.id}`, { method: 'PATCH', body: { isActive: e.target.checked } }).then(reload)} /></td>
              <td className="text-right space-x-1 whitespace-nowrap">
                <a className="btn-secondary !px-2 !py-1" href={`/api/templates/${t.id}`}><Download size={14} /></a>
                <button className="btn-danger !px-2 !py-1" onClick={() => confirm('Xóa mẫu?') && api(`/api/templates/${t.id}`, { method: 'DELETE' }).then(reload)}><Trash2 size={14} /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.length && <p className="text-sm text-slate-400">Chưa có mẫu riêng — đang dùng mẫu gốc của hệ thống.</p>}
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Bảng thẻ dùng trong mẫu</summary>
        {([['Chung', COMMON_TAGS], ['Mẫu 08A', TAGS_08A], ['BBNT', TAGS_BBNT]] as const).map(([title, tags]) => (
          <div key={title} className="mt-3">
            <p className="font-semibold text-xs uppercase text-slate-500 mb-1">{title}</p>
            <table className="w-full text-xs">
              <tbody>
                {tags.map(([t, d]) => <tr key={t} className="border-t"><td className="py-1 pr-3 font-mono text-blue-700 whitespace-nowrap">{t}</td><td>{d}</td></tr>)}
              </tbody>
            </table>
          </div>
        ))}
      </details>
    </div>
  )
}
