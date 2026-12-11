'use client'
// Kéo-thả / chọn nhiều file HĐ + bảng giá + phụ lục → hệ thống tự đọc và lưu luôn, không phải điền form.
import { useRef, useState } from 'react'
import Link from 'next/link'
import { UploadCloud, CheckCircle2, AlertTriangle, XCircle, Link2 } from 'lucide-react'
import { api, money, dmy } from '@/components/ui'

const ACCEPT = '.pdf,.docx,.doc,.rtf,.odt,.xlsx,.xls,.csv'
const KIND: Record<string, string> = { CONTRACT: 'Hợp đồng', CATALOG: 'Bảng giá / danh mục', AMENDMENT: 'Phụ lục sửa đổi', TEMPLATE: 'Mẫu 08A / BBNT', UNKNOWN: 'Không rõ' }

type Result = {
  fileName: string
  kind: string
  status: 'ok' | 'need_contract' | 'error'
  message: string
  warnings: string[]
  contractId?: number
  contractNumber?: string
  hospitalName?: string
  date?: string | null
  value?: number | null
  itemsCount?: number
  itemsTotal?: number
}

export function ImportDocs({ contractId, hospitalId, onDone, compact }: { contractId?: number; hospitalId?: number; onDone?: () => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const [error, setError] = useState('')
  const [rows, setRows] = useState<{ file: File; r: Result }[]>([])
  const [contracts, setContracts] = useState<any[] | null>(null)
  const [pick, setPick] = useState<Record<string, string>>({})

  async function send(files: File[], extra: Record<string, string | number | undefined> = {}) {
    const fd = new FormData()
    files.forEach(f => fd.append('files', f))
    for (const [k, v] of Object.entries({ contractId, hospitalId, ...extra })) if (v != null && String(v) !== '') fd.append(k, String(v))
    const { results } = await api<{ results: Result[] }>('/api/contracts/import', { form: fd })
    return results.map(r => ({ file: files.find(f => f.name === r.fileName) ?? files[0], r }))
  }

  async function upload(list: FileList | File[] | null) {
    const files = Array.from(list ?? [])
    if (!files.length) return
    setBusy(true)
    setError('')
    try {
      const res = await send(files)
      setRows(res)
      if (res.some(x => x.r.status === 'need_contract') && !contracts) setContracts(await api('/api/contracts'))
      onDone?.()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  async function attach(i: number) {
    const cid = pick[i]
    if (!cid) return
    setBusy(true)
    try {
      const [res] = await send([rows[i].file], { contractId: cid })
      setRows(rows.map((x, j) => (j === i ? res : x)))
      onDone?.()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={e => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files) }}
        onClick={() => !busy && input.current?.click()}
        className={`border-2 border-dashed rounded-xl text-center cursor-pointer transition ${compact ? 'p-4' : 'p-8'} ${drag ? 'border-blue-500 bg-blue-50' : 'border-slate-300 hover:border-blue-400 hover:bg-slate-50'}`}
      >
        <UploadCloud className="mx-auto text-blue-500" size={compact ? 24 : 36} />
        <p className="font-medium mt-2">{busy ? 'Đang đọc và lưu…' : 'Kéo thả hoặc bấm để chọn file — chọn được NHIỀU file cùng lúc'}</p>
        <p className="text-xs text-slate-500 mt-1">
          Hợp đồng, bảng giá, phụ lục, file 08A / BBNT đã làm (thành mẫu) · PDF, Word, Excel — đuôi file sai cũng được · Hệ thống tự nhận loại file, tự tạo khách hàng & hợp đồng, tự lấy danh mục hàng hóa.
        </p>
        <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={e => upload(e.target.files)} />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {rows.length > 0 && (
        <div className="border rounded-lg divide-y text-sm">
          {rows.map(({ r }, i) => (
            <div key={i} className="p-3 flex gap-3">
              {r.status === 'ok' ? (r.warnings.length ? <AlertTriangle className="text-amber-500 shrink-0" size={18} /> : <CheckCircle2 className="text-green-600 shrink-0" size={18} />) : r.status === 'need_contract' ? <Link2 className="text-blue-500 shrink-0" size={18} /> : <XCircle className="text-red-500 shrink-0" size={18} />}
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap gap-x-2 items-baseline">
                  <b className="truncate">{r.fileName}</b>
                  <span className="badge-slate">{KIND[r.kind] ?? r.kind}</span>
                </div>
                <p className={r.status === 'error' ? 'text-red-600' : 'text-slate-700'}>{r.message}</p>
                {r.status === 'ok' && (
                  <p className="text-xs text-slate-500">
                    {r.hospitalName && <>Khách hàng: {r.hospitalName} · </>}
                    {r.contractNumber && <>HĐ: {r.contractNumber} · </>}
                    {r.date ? <>Ngày ký: {dmy(r.date)} · </> : null}
                    {r.value ? <>Giá trị: {money(r.value)} đ · </> : null}
                    {r.itemsCount ? <>{r.itemsCount} mặt hàng, tổng {money(r.itemsTotal)} đ</> : null}
                  </p>
                )}
                {r.warnings.map((w, j) => <p key={j} className="text-xs text-amber-700">⚠ {w}</p>)}
                {r.status === 'need_contract' && (
                  <div className="flex gap-2 mt-2">
                    <select className="input !py-1 max-w-md" value={pick[i] ?? ''} onChange={e => setPick({ ...pick, [i]: e.target.value })}>
                      <option value="">— Chọn hợp đồng —</option>
                      {(contracts ?? []).map(c => (
                        <option key={c.id} value={c.id}>{c.hospital.name} · {c.contractNumber} · {money(c.totalValue)} đ</option>
                      ))}
                    </select>
                    <button className="btn-primary !py-1" disabled={!pick[i] || busy} onClick={() => attach(i)}>Gắn</button>
                  </div>
                )}
                {r.status === 'ok' && r.contractId && !contractId && (
                  <Link href={`/hop-dong/${r.contractId}`} className="text-xs text-brand-link hover:underline">Mở hợp đồng →</Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
