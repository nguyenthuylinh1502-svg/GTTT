'use client'
// Phần dùng chung của phần hành Đề nghị thanh toán (Lập đề nghị · Mẫu theo viện · Kho đề nghị).
import { useRef, useState } from 'react'
import { Upload, FileText, FileSpreadsheet, FileType2, Eye } from 'lucide-react'
import { api, Alert, Field, Modal } from '@/components/ui'

export type TagReport = { tag: string; text: string }
export type Tpl = { id: number; customerCode: string | null; name: string; createdAt: string; createdBy: string | null; report: TagReport[] | null; hasSource: boolean }
export type Vien = {
  code: string
  name: string
  province: string | null
  contractNumber: string | null
  contractDate: string | null // yyyy-mm-dd
  template: Omit<Tpl, 'customerCode'> | null
  docCount: number
  lastDocDate: string | null
}
export type TplUploadResult = { id: number; name: string; customerCode: string | null; report: TagReport[]; warnings: string[]; filled?: string[] }

export const canEditDntt = (me: any) => !!me && (me.isAdmin || me.permissions?.DE_NGHI_TT === 'edit')

/** Link xem / tải 1 bộ đã lập */
export function FileLinks({ id, hasPdf }: { id: number; hasPdf: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      {hasPdf && <a className="text-blue-700 hover:underline inline-flex items-center gap-1" href={`/api/dntt/documents/${id}?f=pdf&xem=1`} target="_blank" rel="noreferrer"><Eye size={14} />Xem PDF</a>}
      {hasPdf && <a className="text-blue-700 hover:underline inline-flex items-center gap-1" href={`/api/dntt/documents/${id}?f=pdf`}><FileType2 size={14} />PDF</a>}
      <a className="text-emerald-700 hover:underline inline-flex items-center gap-1" href={`/api/dntt/documents/${id}?f=xlsx`}><FileSpreadsheet size={14} />Excel</a>
      <a className="text-sky-700 hover:underline inline-flex items-center gap-1" href={`/api/dntt/documents/${id}?f=docx`}><FileText size={14} />Word</a>
    </span>
  )
}

export function UploadButton({ label, accept, onFile, busy, primary, small }: { label: string; accept: string; onFile: (f: File) => void; busy?: boolean; primary?: boolean; small?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
      <button type="button" className={(primary ? 'btn-primary' : 'btn-secondary') + (small ? ' !py-1 !px-2.5 !text-[13px]' : '')} disabled={busy} onClick={() => ref.current?.click()}>
        <Upload size={small ? 13 : 15} /> {busy ? 'Đang xử lý…' : label}
      </button>
    </>
  )
}

/** Tải 1 file Word lên làm mẫu (mặc định: customerCode rỗng; mẫu riêng: mã viện, kèm tên/tỉnh nếu viện chưa có trong danh sách) */
export async function uploadDnttTemplate(f: File, customerCode: string | null, newVien?: { name: string; province?: string }) {
  const form = new FormData()
  form.append('file', f)
  if (customerCode) form.append('customerCode', customerCode)
  if (newVien) {
    form.append('customerName', newVien.name)
    if (newVien.province) form.append('province', newVien.province)
  }
  return api<TplUploadResult>('/api/dntt/templates', { form })
}

/** Kết quả gắn thẻ sau khi tải mẫu */
export function TplReportAlert({ title, r, onClose }: { title: string; r: TplUploadResult; onClose?: () => void }) {
  return (
    <Alert kind="ok">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">{title} Các chỗ hệ thống sẽ tự điền:</p>
        {onClose && <button className="text-xs text-slate-500 hover:underline shrink-0" onClick={onClose}>đóng</button>}
      </div>
      <ul className="list-disc pl-5">{r.report.map((x, i) => <li key={i}><code>{x.tag}</code> ← {x.text}</li>)}</ul>
      {r.filled?.map(w => <p key={w} className="text-blue-700">ℹ {w}</p>)}
      {r.warnings.map(w => <p key={w} className="text-amber-700">⚠ {w}</p>)}
    </Alert>
  )
}

/** Thêm / sửa thông tin 1 viện */
export function VienModal({ init, provinces, onClose, onSaved }: { init: Partial<Vien> | null; provinces: string[]; onClose: () => void; onSaved: (code: string, isNew: boolean) => void }) {
  const isNew = !init?.code
  const [v, setV] = useState({
    code: init?.code ?? '',
    name: init?.name ?? '',
    province: init?.province ?? '',
    contractNumber: init?.contractNumber ?? '',
    contractDate: init?.contractDate ?? '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value })

  async function save() {
    setError('')
    setBusy(true)
    try {
      if (isNew) await api('/api/dntt/customers', { body: v })
      else await api(`/api/dntt/customers/${encodeURIComponent(v.code)}`, { method: 'PATCH', body: v })
      onSaved(v.code.trim(), isNew)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={isNew ? 'Thêm viện' : `Sửa thông tin viện ${v.code}`} onClose={onClose}>
      <div className="space-y-3">
        <Alert>{error}</Alert>
        <div className="grid md:grid-cols-3 gap-3">
          <Field label="Mã khách *" hint="Đúng như cột Mã khách trong file Sale">
            <input className="input font-mono" value={v.code} onChange={set('code')} disabled={!isNew} placeholder="VD KC00001" autoFocus={isNew} />
          </Field>
          <Field label="Tỉnh / Thành phố" className="md:col-span-2" hint="Dùng để xếp viện và kho đề nghị theo tỉnh">
            <input className="input" value={v.province} onChange={set('province')} list="dntt-provinces" placeholder="VD Hà Nội" />
            <datalist id="dntt-provinces">{provinces.map(p => <option key={p} value={p} />)}</datalist>
          </Field>
          <Field label='Tên viện in ở dòng "Kính gửi" *' className="md:col-span-3">
            <input className="input" value={v.name} onChange={set('name')} autoFocus={!isNew} />
          </Field>
          <Field label="Số hợp đồng" className="md:col-span-2"><input className="input" value={v.contractNumber} onChange={set('contractNumber')} placeholder="VD 12/2026/HĐMB" /></Field>
          <Field label="Ngày ký hợp đồng"><input type="date" className="input" value={v.contractDate} onChange={set('contractDate')} /></Field>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-secondary" onClick={onClose}>Hủy</button>
          <button className="btn-primary" disabled={busy || !v.code.trim() || !v.name.trim()} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </div>
    </Modal>
  )
}
