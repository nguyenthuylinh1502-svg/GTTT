'use client'
import { useState } from 'react'
import { Folder, FileText, Download, Trash2, ChevronDown, ChevronRight, MapPin } from 'lucide-react'
import { api, useApi, Alert, RefreshButton, Empty, PageHeader } from '@/components/ui'
import { cmpProvince, cmpYear, groupBy, provinceOf, uniq } from '@/components/group'

type D = { id: number; docType: string; period: string; fileName: string; folderPath: string; createdBy: string | null; createdAt: string; hospital: { name: string; shortName: string; province: string | null } }

const TYPE_LABEL: Record<string, string> = { MAU_08A: 'Mẫu 08A', BBNT: 'Biên bản nghiệm thu (BBNT)' }
/** "2026-10" → "Tháng 10/2026"; "2026-03-13" → "Ngày 13/03/2026" */
const periodLabel = (p: string) => {
  const [y, m, d] = p.split('-')
  return d ? `Ngày ${d}/${m}/${y}` : `Tháng ${m}/${y}`
}

export default function FilesPage() {
  const { data: docs, reload, loading, error } = useApi<D[]>('/api/documents', [])
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const [q, setQ] = useState('')
  const [province, setProvince] = useState('')
  const [year, setYear] = useState('')

  const provinces = uniq(docs.map(d => provinceOf(d.hospital))).sort(cmpProvince)
  const years = uniq(docs.map(d => d.period.slice(0, 4))).sort(cmpYear)
  const shown = docs
    .filter(d =>
      (!province || provinceOf(d.hospital) === province) &&
      (!year || d.period.startsWith(year)) &&
      (!q || `${d.hospital.name} ${d.fileName} ${periodLabel(d.period)}`.toLowerCase().includes(q.toLowerCase())),
    )
    .sort((a, b) => b.period.localeCompare(a.period) || b.createdAt.localeCompare(a.createdAt))

  const toggle = (k: string) => setClosed({ ...closed, [k]: !closed[k] })
  const Toggle = ({ k, children, className = '' }: { k: string; children: React.ReactNode; className?: string }) => (
    <button className={'flex items-center gap-2 py-1 ' + className} onClick={() => toggle(k)}>
      {closed[k] ? <ChevronRight size={14} /> : <ChevronDown size={14} />}{children}
    </button>
  )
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
    <div>
      <PageHeader title="Kho file đã sinh" desc="Xếp theo Tỉnh → Năm → Khách hàng → loại mẫu. Mỗi file được lưu cố định kèm toàn bộ dữ liệu lúc sinh — xóa dữ liệu Sale không ảnh hưởng. Sinh lại cùng kỳ sẽ tạo bản mới “(2)”, không ghi đè bản cũ.">
        <select className="input !w-auto" value={province} onChange={e => setProvince(e.target.value)}>
          <option value="">Tất cả tỉnh</option>
          {provinces.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className="input !w-auto" value={year} onChange={e => setYear(e.target.value)}>
          <option value="">Tất cả năm</option>
          {years.map(y => <option key={y} value={y}>Năm {y}</option>)}
        </select>
        <input className="input w-56" placeholder="Tìm tên file / khách hàng / tháng…" value={q} onChange={e => setQ(e.target.value)} />
        <RefreshButton onClick={reload} loading={loading} />
      </PageHeader>
      <Alert>{error}</Alert>
      <div className="card">
        {!docs.length && <Empty>Chưa có file nào. Vào “Sinh mẫu 08A / BBNT” để tạo.</Empty>}
        {!!docs.length && !shown.length && <Empty>Không có file nào khớp bộ lọc.</Empty>}
        {groupBy(shown, d => provinceOf(d.hospital), cmpProvince).map(([prov, ps]) => (
          <div key={prov} className="mb-3">
            <Toggle k={prov} className="font-semibold">
              <MapPin size={16} className="text-brand-link" /> {prov} <span className="text-xs font-normal text-slate-400">({ps.length} file)</span>
            </Toggle>
            {!closed[prov] && groupBy(ps, d => d.period.slice(0, 4), cmpYear).map(([y, ys]) => (
              <div key={y} className="ml-5">
                <Toggle k={prov + y} className="text-sm font-semibold text-slate-700">
                  <Folder size={15} className="text-amber-500" /> Năm {y} <span className="text-xs font-normal text-slate-400">({ys.length})</span>
                </Toggle>
                {!closed[prov + y] && groupBy(ys, d => d.hospital.name, (a, b) => a.localeCompare(b, 'vi')).map(([h, hs]) => (
                  <div key={h} className="ml-5">
                    <Toggle k={prov + y + h} className="text-sm text-slate-700">
                      <Folder size={15} className="text-amber-400" /> {h} <span className="text-xs text-slate-400">({hs.length})</span>
                    </Toggle>
                    {!closed[prov + y + h] && groupBy(hs, d => d.docType, (a, b) => a.localeCompare(b) * -1).map(([t, files]) => (
                      <div key={t} className="ml-6 mb-1">
                        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 py-1">{TYPE_LABEL[t] ?? t} · {files.length}</div>
                        <ul className="text-sm">
                          {files.map(f => (
                            <li key={f.id} className="flex items-center gap-3 py-1 group">
                              <FileText size={14} className="text-blue-500 shrink-0" />
                              <span className="w-32 shrink-0 text-slate-600">{periodLabel(f.period)}</span>
                              <a className="text-blue-700 hover:underline" href={`/api/documents/${f.id}`}>{f.fileName}</a>
                              <span className="text-xs text-slate-400">{new Date(f.createdAt).toLocaleString('vi-VN')}{f.createdBy ? ` · ${f.createdBy}` : ''}</span>
                              <a className="opacity-0 group-hover:opacity-100" href={`/api/documents/${f.id}`} title="Tải về"><Download size={14} /></a>
                              <button className="opacity-0 group-hover:opacity-100 text-red-500" onClick={() => del(f)} title="Xóa (admin)"><Trash2 size={14} /></button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
