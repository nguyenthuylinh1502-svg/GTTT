'use client'
import { useState } from 'react'
import { Folder, FileText, Download, Trash2, ChevronDown, ChevronRight } from 'lucide-react'
import { api, useApi, Alert, RefreshButton, Empty, PageHeader } from '@/components/ui'

type D = { id: number; docType: string; period: string; fileName: string; folderPath: string; createdBy: string | null; createdAt: string; hospital: { name: string; shortName: string } }

export default function FilesPage() {
  const { data: docs, reload, loading, error } = useApi<D[]>('/api/documents', [])
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const [q, setQ] = useState('')

  // Cây: Viện / Loại / Năm
  const tree = new Map<string, Map<string, D[]>>()
  for (const d of docs.filter(d => !q || (d.folderPath + d.fileName).toLowerCase().includes(q.toLowerCase()))) {
    const [h, ...rest] = d.folderPath.split('/')
    const sub = rest.join(' / ')
    if (!tree.has(h)) tree.set(h, new Map())
    const m = tree.get(h)!
    if (!m.has(sub)) m.set(sub, [])
    m.get(sub)!.push(d)
  }
  const toggle = (k: string) => setClosed({ ...closed, [k]: !closed[k] })
  async function del(d: D) {
    if (!confirm(`Xóa vĩnh viễn ${d.fileName}? (chỉ admin)`)) return
    try {
      await api(`/api/documents/${d.id}`, { method: 'DELETE' })
      reload()
    } catch (e: any) {
      alert(e.message)
    }
  }

  return (
    <div className="p-6">
      <PageHeader title="Kho file đã sinh" desc="Mỗi file được lưu cố định kèm toàn bộ dữ liệu lúc sinh — xóa dữ liệu Sale không ảnh hưởng. Sinh lại cùng kỳ sẽ tạo bản mới “(2)”, không ghi đè bản cũ.">
        <input className="input w-64" placeholder="Tìm theo tên file / viện…" value={q} onChange={e => setQ(e.target.value)} />
        <RefreshButton onClick={reload} loading={loading} />
      </PageHeader>
      <Alert>{error}</Alert>
      <div className="card">
        {!docs.length && <Empty>Chưa có file nào. Vào “Sinh mẫu 08A / BBNT” để tạo.</Empty>}
        {[...tree.entries()].map(([h, subs]) => (
          <div key={h} className="mb-2">
            <button className="flex items-center gap-2 font-semibold text-sm py-1" onClick={() => toggle(h)}>
              {closed[h] ? <ChevronRight size={14} /> : <ChevronDown size={14} />}<Folder size={16} className="text-amber-500" /> {h}
            </button>
            {!closed[h] && [...subs.entries()].map(([sub, files]) => (
              <div key={sub} className="ml-6">
                <button className="flex items-center gap-2 text-sm py-1 text-slate-700" onClick={() => toggle(h + sub)}>
                  {closed[h + sub] ? <ChevronRight size={14} /> : <ChevronDown size={14} />}<Folder size={15} className="text-amber-400" /> {sub} <span className="text-xs text-slate-400">({files.length})</span>
                </button>
                {!closed[h + sub] && (
                  <ul className="ml-8 text-sm">
                    {files.map(f => (
                      <li key={f.id} className="flex items-center gap-3 py-1 group">
                        <FileText size={14} className="text-blue-500" />
                        <a className="text-blue-700 hover:underline" href={`/api/documents/${f.id}`}>{f.fileName}</a>
                        <span className="text-xs text-slate-400">{new Date(f.createdAt).toLocaleString('vi-VN')} · {f.createdBy}</span>
                        <a className="opacity-0 group-hover:opacity-100" href={`/api/documents/${f.id}`} title="Tải về"><Download size={14} /></a>
                        <button className="opacity-0 group-hover:opacity-100 text-red-500" onClick={() => del(f)} title="Xóa (admin)"><Trash2 size={14} /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
