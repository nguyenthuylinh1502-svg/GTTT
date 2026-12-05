'use client'
// Sao lưu & khôi phục toàn bộ dữ liệu (chỉ admin)
import { useRef, useState } from 'react'
import { DatabaseBackup, Download, RotateCcw, Upload } from 'lucide-react'
import { api, useApi, PageHeader, CardHead, Alert, Empty } from '@/components/ui'

type B = { name: string; size: number; createdAt: string; reason: string }
const REASON: Record<string, string> = { tay: 'Bấm tay', 'tu-dong': 'Tự động hằng ngày', 'truoc-nhap': 'Tự động trước khi nhập file', 'truoc-khoi-phuc': 'Tự động trước khi khôi phục' }
const size = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB')
const when = (s: string) => new Date(s).toLocaleString('vi-VN')

export default function SaoLuuPage() {
  const { data, loading, reload, error } = useApi<{ dir: string; backups: B[] }>('/api/backups', { dir: '', backups: [] })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const file = useRef<HTMLInputElement>(null)

  async function run(f: () => Promise<string>) {
    setBusy(true); setErr(''); setMsg('')
    try { setMsg(await f()); reload() } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  const backupNow = () => run(async () => { const b = await api<B>('/api/backups', { method: 'POST' }); return `Đã sao lưu: ${b.name} (${size(b.size)})` })
  const restore = (name: string) => {
    if (!confirm(`Khôi phục dữ liệu về bản ${name}?\n\nToàn bộ dữ liệu hiện tại sẽ được thay bằng bản này (app tự sao lưu hiện trạng trước, nên vẫn quay lại được).`)) return
    run(async () => { const r = await api<any>('/api/backups/restore', { method: 'POST', body: { name } }); return `Đã khôi phục. Hiện trạng trước đó được giữ ở bản ${r.before}. Tải lại trang (F5) để thấy dữ liệu.` })
  }
  const restoreFile = (f?: File) => {
    if (!f) return
    if (!confirm(`Khôi phục dữ liệu từ file ${f.name}?\n\nToàn bộ dữ liệu hiện tại sẽ được thay (app tự sao lưu hiện trạng trước).`)) { if (file.current) file.current.value = ''; return }
    const fd = new FormData(); fd.append('file', f)
    run(async () => { const r = await api<any>('/api/backups/restore', { form: fd }); return `Đã khôi phục từ ${f.name}. Hiện trạng trước đó giữ ở bản ${r.before}. Tải lại trang (F5).` })
      .finally(() => { if (file.current) file.current.value = '' })
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Sao lưu dữ liệu" desc="Mỗi bản sao lưu là 1 file .zip chứa toàn bộ dữ liệu: khách hàng, hợp đồng, phụ lục, Sale, tiền về, lũy kế, tài khoản và mọi file đã tải lên / đã sinh.">
        <button className="btn-primary" disabled={busy} onClick={backupNow}><DatabaseBackup size={16} /> {busy ? 'Đang xử lý…' : 'Sao lưu ngay'}</button>
      </PageHeader>
      <div className="card p-4 text-sm space-y-1">
        <p>📁 Nơi lưu: <code className="bg-slate-100 px-1 rounded break-all">{data.dir}</code></p>
        <p className="text-slate-600">Thư mục này nằm trong SynologyDrive nên tự đồng bộ lên NAS. App tự sao lưu mỗi ngày 1 lần và trước mỗi lần nhập file (nếu bản gần nhất đã quá 6 tiếng). Giữ 30 bản mới nhất.</p>
      </div>
      {error && <Alert>{error}</Alert>}
      {err && <Alert>{err}</Alert>}
      {msg && <Alert kind="ok">{msg}</Alert>}
      <div className="card">
        <CardHead title={`Các bản sao lưu (${data.backups.length})`} onReload={reload} loading={loading}>
          <button className="btn-secondary !py-1" disabled={busy} onClick={() => file.current?.click()}><Upload size={14} /> Khôi phục từ file .zip</button>
          <input ref={file} type="file" accept=".zip" className="hidden" onChange={e => restoreFile(e.target.files?.[0])} />
        </CardHead>
        {!data.backups.length ? <Empty>{loading ? 'Đang tải…' : 'Chưa có bản sao lưu nào — bấm "Sao lưu ngay".'}</Empty> : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600"><tr><th className="px-3 py-2 text-left">Thời điểm</th><th className="px-3 text-left">Loại</th><th className="px-3 text-right">Dung lượng</th><th className="px-3 text-left">File</th><th /></tr></thead>
            <tbody>
              {data.backups.map(b => (
                <tr key={b.name} className="border-t">
                  <td className="px-3 py-2">{when(b.createdAt)}</td>
                  <td className="px-3">{REASON[b.reason] ?? b.reason}</td>
                  <td className="px-3 text-right">{size(b.size)}</td>
                  <td className="px-3 text-xs text-slate-500">{b.name}</td>
                  <td className="px-3 whitespace-nowrap text-right">
                    <a className="btn-secondary !py-0.5 !px-2 !text-xs mr-1" href={`/api/backups/${encodeURIComponent(b.name)}`}><Download size={13} /> Tải về</a>
                    <button className="btn-secondary !py-0.5 !px-2 !text-xs" disabled={busy} onClick={() => restore(b.name)}><RotateCcw size={13} /> Khôi phục</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
