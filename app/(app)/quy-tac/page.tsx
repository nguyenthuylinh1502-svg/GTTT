'use client'
import { useState } from 'react'
import { Plus, Trash2, Download, Upload } from 'lucide-react'
import { api, useApi, Alert, Empty, Field, PageHeader } from '@/components/ui'
import { COMMON_TAGS, TAGS_08A, TAGS_BBNT } from '@/lib/docs/tags'

const MODES: Record<string, string> = {
  PREVIOUS_ONLY: 'Tổng các đơn trước (không gồm kỳ này)',
  INCLUDE_CURRENT: 'Tổng các đơn trước + cả kỳ này',
  BY_PAYMENT_RECEIVED: 'Theo tiền đã về tài khoản',
  NONE: 'Không tính (để 0)',
}

export default function RulesPage() {
  const { data: hospitals } = useApi<any[]>('/api/hospitals', [])
  return (
    <div className="p-6 space-y-6">
      <PageHeader title="Quy tắc lũy kế & Mẫu riêng" desc="Quy tắc từ File Note: mỗi viện / danh mục tính lũy kế Mục 6 khác nhau. Mẫu riêng: viện nào có câu chữ khác thì tải mẫu Word riêng cho viện đó." />
      <RulesCard hospitals={hospitals} />
      <TemplatesCard hospitals={hospitals} />
    </div>
  )
}

function RulesCard({ hospitals }: { hospitals: any[] }) {
  const { data: rules, reload } = useApi<any[]>('/api/rules', [])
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
    <div className="card space-y-3">
      <h2 className="font-semibold">Quy tắc tính lũy kế Mục 6 (mẫu 08A)</h2>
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
    </div>
  )
}

function TemplatesCard({ hospitals }: { hospitals: any[] }) {
  const { data: list, reload } = useApi<any[]>('/api/templates', [])
  const [hospitalId, setHospitalId] = useState('')
  const [docType, setDocType] = useState('MAU_08A')
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setMsg('')
    const form = new FormData()
    form.append('file', file)
    form.append('docType', docType)
    if (hospitalId) form.append('hospitalId', hospitalId)
    try {
      await api('/api/templates', { form })
      setMsg('Đã tải mẫu. Từ giờ sinh file cho viện này sẽ dùng mẫu mới.')
      reload()
    } catch (err: any) {
      setError(err.message)
    }
  }
  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">Mẫu riêng từng viện (Word có thẻ)</h2>
      <ol className="text-sm text-slate-600 list-decimal ml-5 space-y-1">
        <li>Tải <b>mẫu gốc</b> về: <a className="text-blue-600 underline" href="/api/templates/builtin?type=MAU_08A">Mẫu gốc 08A</a> · <a className="text-blue-600 underline" href="/api/templates/builtin?type=BBNT">Mẫu gốc BBNT</a></li>
        <li>Mở bằng Word, sửa câu chữ / bố cục theo mẫu của viện. Giữ nguyên các thẻ trong ngoặc nhọn như <code>{'{so_hop_dong}'}</code> (bảng thẻ ở dưới).</li>
        <li>Tải lên ở đây, chọn đúng viện và loại mẫu. Lề luôn được ép về trái 1.18″, các lề khác 0.79″.</li>
      </ol>
      <div className="flex gap-3 items-end">
        <Field label="Áp dụng cho">
          <select className="input" value={hospitalId} onChange={e => setHospitalId(e.target.value)}>
            <option value="">Mọi viện (mẫu chung)</option>
            {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </Field>
        <Field label="Loại mẫu">
          <select className="input" value={docType} onChange={e => setDocType(e.target.value)}>
            <option value="MAU_08A">Mẫu 08A</option>
            <option value="BBNT">BBNT</option>
          </select>
        </Field>
        <label className="btn-primary cursor-pointer"><Upload size={16} /> Tải mẫu .docx lên<input type="file" accept=".docx" className="hidden" onChange={upload} /></label>
      </div>
      <Alert>{error}</Alert>
      {msg && <Alert kind="ok">{msg}</Alert>}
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
