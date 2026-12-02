'use client'
// Tải file HĐ / phụ lục → đọc tự động → form kiểm tra → lưu.
import { useState } from 'react'
import { Upload, Plus, Trash2 } from 'lucide-react'
import { api, Alert, Field, money } from '@/components/ui'

type Item = { itemCode?: string; itemName: string; activeIngr?: string; specification?: string; unit?: string; quantity?: number | string; unitPrice: number | string }

export function ItemsEditor({ items, onChange }: { items: Item[]; onChange: (v: Item[]) => void }) {
  const set = (i: number, k: keyof Item, v: string) => onChange(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)))
  const cols: [keyof Item, string, string][] = [
    ['itemCode', 'Mã', 'w-20'],
    ['itemName', 'Tên hàng *', 'min-w-[200px]'],
    ['specification', 'Quy cách', 'w-32'],
    ['unit', 'ĐVT', 'w-20'],
    ['quantity', 'SL trúng thầu', 'w-24'],
    ['unitPrice', 'Đơn giá *', 'w-28'],
  ]
  return (
    <div className="overflow-x-auto border rounded-lg">
      <table className="w-full text-xs">
        <thead className="bg-slate-50 text-left text-slate-500">
          <tr>
            <th className="p-2">#</th>
            {cols.map(([, l]) => <th key={l} className="p-1">{l}</th>)}
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={i} className="border-t">
              <td className="p-2 text-slate-400">{i + 1}</td>
              {cols.map(([k, , w]) => (
                <td key={k} className={'p-1 ' + w}>
                  <input className="input !py-1 !px-2 !text-xs" value={(it[k] as any) ?? ''} onChange={e => set(i, k, e.target.value)} />
                </td>
              ))}
              <td className="p-1">
                <button className="btn-danger !px-1.5 !py-1" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 size={12} /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="m-2 btn-secondary !py-1 !text-xs" onClick={() => onChange([...items, { itemName: '', unitPrice: '' }])}><Plus size={12} /> Thêm dòng</button>
    </div>
  )
}

export function DocUpload({ kind, onParsed }: { kind: 'contract' | 'appendix'; onParsed: (r: any) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setBusy(true)
    setError('')
    const form = new FormData()
    form.append('file', f)
    form.append('kind', kind)
    try {
      onParsed(await api('/api/contracts/parse', { form }))
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
      e.target.value = ''
    }
  }
  return (
    <div className="space-y-2">
      <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl p-8 cursor-pointer hover:border-blue-400 hover:bg-blue-50/40">
        <Upload className="text-slate-400" />
        <span className="text-sm font-medium">{busy ? 'Đang đọc file…' : `Chọn file ${kind === 'contract' ? 'hợp đồng' : 'phụ lục'} (.pdf hoặc .docx)`}</span>
        <span className="text-xs text-slate-400">Hệ thống tự đọc số, ngày ký, giá trị, thông tin bên mua và bảng danh mục hàng hóa. Bạn sẽ kiểm tra lại trước khi lưu.</span>
        <input type="file" accept=".pdf,.docx" className="hidden" onChange={pick} disabled={busy} />
      </label>
      <Alert>{error}</Alert>
    </div>
  )
}

export function ParsedWarnings({ r }: { r: any }) {
  if (!r?.warnings?.length) return <Alert kind="ok">Đã đọc được thông tin chính. Kiểm tra lại các ô bên dưới trước khi lưu.</Alert>
  return (
    <Alert kind="warn">
      {r.warnings.map((w: string) => <p key={w}>{w}</p>)}
    </Alert>
  )
}

export function SourceText({ text }: { text?: string }) {
  if (!text) return null
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-slate-500">Xem văn bản đọc được từ file (để đối chiếu)</summary>
      <pre className="whitespace-pre-wrap bg-slate-50 border rounded p-2 mt-1 max-h-64 overflow-y-auto">{text}</pre>
    </details>
  )
}

export const partyFields: [string, string][] = [
  ['buyerAddress', 'Địa chỉ bên mua'],
  ['buyerBank', 'Tài khoản bên mua'],
  ['buyerRepTitle', 'Ông / Bà'],
  ['buyerRep', 'Người đại diện bên mua'],
  ['buyerPosition', 'Chức vụ'],
]

export function totalOf(items: Item[]) {
  return money(items.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 0), 0))
}

export { Field }
