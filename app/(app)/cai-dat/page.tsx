'use client'
import { useEffect, useState } from 'react'
import { api, Alert, Field, PageHeader } from '@/components/ui'

const FIELDS: [string, string, string?][] = [
  ['name', 'Tên công ty (bên bán / nhà thầu)'],
  ['taxCode', 'Mã số thuế'],
  ['address', 'Địa chỉ'],
  ['phone', 'Điện thoại'],
  ['email', 'E-mail'],
  ['bankAccount', 'Tài khoản', 'VD: 112641505555 tại Ngân hàng TMCP Công thương Việt Nam chi nhánh ...'],
  ['repTitle', 'Xưng hô người đại diện', 'Ông / Bà'],
  ['representative', 'Người đại diện hợp pháp'],
  ['position', 'Chức vụ (đầy đủ)', 'VD: Chủ tịch Hội đồng quản trị'],
  ['positionShort', 'Chức vụ in ở khối chữ ký', 'VD: Chủ tịch HĐQT'],
]

export default function CompanyPage() {
  const [f, setF] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    api('/api/company').then(c => setF(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, (v as string) ?? '']))))
  }, [])
  async function save() {
    setMsg('')
    setError('')
    try {
      await api('/api/company', { method: 'PUT', body: f })
      setMsg('Đã lưu. Các mẫu sinh từ bây giờ sẽ dùng thông tin này.')
    } catch (e: any) {
      setError(e.message)
    }
  }
  return (
    <div className="p-6 max-w-3xl">
      <PageHeader title="Thông tin công ty" desc="Thông tin bên bán (Bên B / Nhà cung cấp) — điền vào mọi mẫu 08A và BBNT." />
      <div className="card grid grid-cols-2 gap-4">
        {FIELDS.map(([k, label, hint]) => (
          <Field key={k} label={label} hint={hint} className={['name', 'address', 'bankAccount'].includes(k) ? 'col-span-2' : ''}>
            <input className="input" value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })} />
          </Field>
        ))}
        <div className="col-span-2 space-y-2">
          <Alert>{error}</Alert>
          {msg && <Alert kind="ok">{msg}</Alert>}
          <button className="btn-primary" onClick={save}>Lưu</button>
        </div>
      </div>
    </div>
  )
}
