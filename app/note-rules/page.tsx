'use client'
// app/note-rules/page.tsx — Quản lý Quy tắc từ File Note
import { useState, useEffect, useCallback } from 'react'
import { Plus, Pencil, Trash2, BookOpen, Info, Shield } from 'lucide-react'

interface NoteRule {
  id: number; hospitalId: number | null; tenderPackageId: number | null
  ruleType: string; ruleValue: string; description: string | null
  priority: number; isActive: boolean
}
interface Hospital { id: number; name: string }

const RULE_TYPES = [
  { value: 'CUMULATIVE_MODE',       label: 'Chế độ lũy kế (Mục 6)',      desc: 'PREVIOUS_ONLY | INCLUDE_CURRENT | BY_PAYMENT_RECEIVED | NONE' },
  { value: 'CUMULATIVE_ADJUSTMENT', label: 'Điều chỉnh lũy kế',          desc: 'JSON: {"amount": 50000}' },
  { value: 'PAGE_BREAK',            label: 'Ngắt trang',                  desc: 'AUTO | MANUAL | 4_TABLE' },
  { value: 'SECTION_FORMAT',        label: 'Format mục cụ thể',           desc: 'JSON: {"section5": "custom format"}' },
  { value: 'CUSTOM',                label: 'Quy tắc tùy chỉnh',          desc: 'Nhập tự do' },
]

const CUMULATIVE_MODE_HELP = `
PREVIOUS_ONLY:        Lũy kế = tổng CÁC KỲ TRƯỚC (không gồm kỳ này)
INCLUDE_CURRENT:      Lũy kế = tổng KỂ CẢ KỲ NÀY (mặc định)
BY_PAYMENT_RECEIVED:  Lũy kế = tiền đã về TK thực tế
NONE:                 Không tính lũy kế (bỏ trống Mục 6)
`.trim()

export default function NoteRulesPage() {
  const [rules,    setRules]    = useState<NoteRule[]>([])
  const [hospitals,setH]        = useState<Hospital[]>([])
  const [modal,    setModal]    = useState(false)
  const [form,     setForm]     = useState({
    hospitalId: '', tenderPackageId: '', ruleType: 'CUMULATIVE_MODE',
    ruleValue: 'INCLUDE_CURRENT', description: '', priority: '0', isActive: true,
  })
  const [editId,   setEditId]   = useState<number | null>(null)
  const [filterH,  setFilterH]  = useState('')
  const [saving,   setSaving]   = useState(false)

  const load = useCallback(async () => {
    const q   = filterH ? `?hospitalId=${filterH}` : ''
    const res = await fetch(`/api/note-rules${q}`)
    setRules(await res.json())
  }, [filterH])

  useEffect(() => {
    fetch('/api/hospitals').then(r => r.json()).then(setH)
  }, [])
  useEffect(() => { load() }, [load])

  const openAdd  = () => { setForm({ hospitalId:'', tenderPackageId:'', ruleType:'CUMULATIVE_MODE', ruleValue:'INCLUDE_CURRENT', description:'', priority:'0', isActive:true }); setEditId(null); setModal(true) }
  const openEdit = (r: NoteRule) => {
    setForm({
      hospitalId: r.hospitalId ? String(r.hospitalId) : '',
      tenderPackageId: r.tenderPackageId ? String(r.tenderPackageId) : '',
      ruleType: r.ruleType, ruleValue: r.ruleValue,
      description: r.description ?? '', priority: String(r.priority), isActive: r.isActive,
    })
    setEditId(r.id); setModal(true)
  }

  const handleSave = async () => {
    setSaving(true)
    const body = {
      ...form,
      hospitalId:      form.hospitalId      ? Number(form.hospitalId)      : null,
      tenderPackageId: form.tenderPackageId ? Number(form.tenderPackageId) : null,
      priority:        Number(form.priority),
      ...(editId ? { id: editId } : {}),
    }
    await fetch('/api/note-rules', {
      method:  editId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(body),
    })
    setSaving(false); setModal(false); load()
  }

  const F = (k: keyof typeof form, v: any) => setForm(p => ({ ...p, [k]: v }))

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BookOpen size={22} className="text-violet-600" />
            Quy tắc nghiệp vụ (File Note)
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Cấu hình lũy kế Mục 6, ngắt trang, và các quy tắc đặc thù từng bệnh viện
          </p>
        </div>
        <button className="btn-primary" onClick={openAdd}>
          <Plus size={15} />Thêm quy tắc
        </button>
      </div>

      {/* Info box */}
      <div className="mb-5 p-4 bg-violet-50 rounded-xl border border-violet-100 flex gap-3">
        <Info size={16} className="text-violet-500 flex-shrink-0 mt-0.5" />
        <div className="text-sm text-violet-800 space-y-1">
          <p className="font-medium">Cách hoạt động của Rule Engine:</p>
          <p>Độ ưu tiên: <strong>Gói thầu cụ thể</strong> &gt; <strong>Bệnh viện</strong> &gt; <strong>Toàn hệ thống</strong>. Rule có priority số cao hơn sẽ ghi đè rule thấp hơn.</p>
          <pre className="bg-violet-100 rounded-lg p-2 text-xs font-mono mt-1 whitespace-pre-wrap">{CUMULATIVE_MODE_HELP}</pre>
        </div>
      </div>

      {/* Filter */}
      <div className="mb-4 max-w-sm">
        <select className="input" value={filterH} onChange={e => setFilterH(e.target.value)}>
          <option value="">-- Tất cả bệnh viện --</option>
          {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </div>

      {/* Table */}
      <div className="card overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-100">
            <tr>
              {['Phạm vi áp dụng','Loại quy tắc','Giá trị','Mô tả','Ưu tiên','Trạng thái',''].map(h => (
                <th key={h} className="text-left px-5 py-3 text-xs font-semibold text-slate-500">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {rules.length === 0 && (
              <tr><td colSpan={7} className="text-center py-10 text-slate-400">Chưa có quy tắc nào</td></tr>
            )}
            {rules.map(r => (
              <tr key={r.id} className="hover:bg-slate-50/50">
                <td className="px-5 py-3">
                  {!r.hospitalId && !r.tenderPackageId
                    ? <span className="badge-slate">Toàn hệ thống</span>
                    : r.tenderPackageId
                    ? <span className="badge-blue">Gói thầu #{r.tenderPackageId}</span>
                    : <span className="badge-violet" style={{ background:'#ede9fe', color:'#7c3aed', borderRadius:9999, padding:'2px 8px', fontSize:12, fontWeight:500 }}>
                        BV #{r.hospitalId}
                      </span>
                  }
                </td>
                <td className="px-5 py-3">
                  <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded">{r.ruleType}</span>
                </td>
                <td className="px-5 py-3">
                  <code className="text-xs text-blue-700 bg-blue-50 px-2 py-0.5 rounded">{r.ruleValue}</code>
                </td>
                <td className="px-5 py-3 text-slate-500 text-xs max-w-[180px] truncate">{r.description}</td>
                <td className="px-5 py-3 text-center font-mono">{r.priority}</td>
                <td className="px-5 py-3">
                  {r.isActive
                    ? <span className="badge-green flex items-center gap-1 w-fit"><Shield size={10}/>Hoạt động</span>
                    : <span className="badge-red">Tắt</span>
                  }
                </td>
                <td className="px-5 py-3">
                  <button onClick={() => openEdit(r)}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-amber-600">
                    <Pencil size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4">
            <h2 className="font-bold text-lg">{editId ? 'Chỉnh sửa quy tắc' : 'Thêm quy tắc mới'}</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Bệnh viện (trống = toàn hệ thống)</label>
                <select className="input" value={form.hospitalId} onChange={e => F('hospitalId', e.target.value)}>
                  <option value="">-- Toàn hệ thống --</option>
                  {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Độ ưu tiên (cao = ưu tiên hơn)</label>
                <input className="input" type="number" value={form.priority}
                  onChange={e => F('priority', e.target.value)} />
              </div>
            </div>

            <div>
              <label className="label">Loại quy tắc</label>
              <select className="input" value={form.ruleType} onChange={e => F('ruleType', e.target.value)}>
                {RULE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              <p className="text-xs text-slate-400 mt-1">
                {RULE_TYPES.find(t => t.value === form.ruleType)?.desc}
              </p>
            </div>

            <div>
              <label className="label">Giá trị quy tắc</label>
              {form.ruleType === 'CUMULATIVE_MODE' ? (
                <select className="input" value={form.ruleValue} onChange={e => F('ruleValue', e.target.value)}>
                  <option value="PREVIOUS_ONLY">PREVIOUS_ONLY — Lũy kế từ các kỳ trước</option>
                  <option value="INCLUDE_CURRENT">INCLUDE_CURRENT — Bao gồm cả kỳ này</option>
                  <option value="BY_PAYMENT_RECEIVED">BY_PAYMENT_RECEIVED — Theo tiền đã về</option>
                  <option value="NONE">NONE — Không tính lũy kế</option>
                </select>
              ) : (
                <textarea className="input min-h-[80px] font-mono text-xs" value={form.ruleValue}
                  onChange={e => F('ruleValue', e.target.value)}
                  placeholder="Nhập giá trị hoặc JSON..." />
              )}
            </div>

            <div>
              <label className="label">Mô tả / Ghi chú</label>
              <input className="input" value={form.description}
                onChange={e => F('description', e.target.value)}
                placeholder="Mô tả ngắn gọn về quy tắc này..." />
            </div>

            <div className="flex items-center gap-2">
              <input type="checkbox" id="isActive" checked={form.isActive}
                onChange={e => F('isActive', e.target.checked)} />
              <label htmlFor="isActive" className="text-sm">Kích hoạt</label>
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
              <button className="btn-secondary" onClick={() => setModal(false)}>Hủy</button>
              <button className="btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Đang lưu...' : editId ? 'Lưu thay đổi' : 'Thêm quy tắc'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
