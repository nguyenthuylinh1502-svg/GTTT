'use client'
// Chấm công GP: tải file theo từng mục → tính công → xem / sửa tay từng ô → duyệt → xuất Excel theo mẫu
import { useEffect, useMemo, useRef, useState } from 'react'
import { Calculator, Download, Upload, Trash2, Lock, Unlock, Search, Paintbrush, RotateCcw, Settings2, FileUp, Eraser } from 'lucide-react'
import { api, useApi, PageHeader, CardHead, Alert, Empty, Modal, MonthPicker } from '@/components/ui'

type Slot = { kind: string; label: string; hint: string; required?: boolean }
type FileRow = { id: number; kind: string; fileName: string; size: number; info: string | null; uploadedBy: string | null; createdAt: string }
type GDay = { v: string; auto: string; color: string; autoColor: string; edited: boolean; reason?: string; flag?: boolean; calls: number; team?: string; note?: string }
type Sum = { X: number; P: number; ONL: number; CL: number; Ro: number; R: number; L: number; T: number; CT: number; TS: number; O: number; TG: number; Tong: number; unknown: string[] }
type GRow = { code: string; name: string; group: string; position: string; isManager: boolean; status: string; autoStatus: string; days: (GDay | null)[]; sum: Sum; phepThang: number; phepTonTruoc: number; phepTong: number; phepTonSau: number; note: string; edited: string[]; hidden: boolean }
type Rules = Record<string, any>
type Data = {
  month: number; year: number
  period: { id: number; status: string; approvedAt: string | null; approvedBy: string | null; computedAt: string | null; editedAt: number | null } | null
  stale: boolean; files: FileRow[]; slots: Slot[]; grid: GRow[]; warnings: string[]; prevSource: string; counts: Record<string, number> | null
  rules: Rules; defaultRules: Rules; symbols: string[]; colors: { v: string; label: string }[]
}
const EMPTY: Data = { month: 0, year: 0, period: null, stale: false, files: [], slots: [], grid: [], warnings: [], prevSource: '', counts: null, rules: {}, defaultRules: {}, symbols: [], colors: [] }
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
const QUICK = ['x', 'x/Ro', 'Ro/x', 'Ro', 'P', 'x/P', 'P/x', 'R', 'x/2', 'Ro/2', 'P/2', 'TS', 'L', 'ONL']
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString('vi-VN')
const kb = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB')

function defaultYm() {
  const d = new Date()
  d.setDate(1); d.setMonth(d.getMonth() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function ChamCongPage() {
  const [ym, setYm] = useState(defaultYm)
  const [year, month] = ym.split('-').map(Number)
  const q = `month=${month}&year=${year}`
  const { data, loading, reload, error } = useApi<Data>(`/api/cham-cong?${q}`, EMPTY)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error' | 'warn'; text: React.ReactNode } | null>(null)
  const approved = data.period?.status === 'approved'
  const N = new Date(year, month, 0).getDate()

  async function run(label: string, f: () => Promise<React.ReactNode | void>) {
    setBusy(label); setMsg(null)
    try { const t = await f(); if (t) setMsg({ kind: 'ok', text: t }); await reload() } catch (e: any) { setMsg({ kind: 'error', text: e.message }) } finally { setBusy('') }
  }
  const calc = () => run('calc', async () => {
    const r = await api<any>('/api/cham-cong/calc', { body: { month, year } })
    return `Đã tính công ${r.employees} nhân viên tháng ${month}/${year}. Các ô đã sửa tay được giữ nguyên.`
  })
  const approve = (v: boolean) => {
    if (v && !confirm(`Duyệt bảng công tháng ${month}/${year}?\n\nSau khi duyệt sẽ khóa sửa; tháng ${month === 12 ? 1 : month + 1} tự lấy phép tồn từ bảng này.`)) return
    run('approve', async () => { await api('/api/cham-cong/approve', { body: { month, year, approve: v } }); return v ? 'Đã duyệt bảng công.' : 'Đã bỏ duyệt — có thể sửa tiếp.' })
  }

  return (
    <div className="p-6 space-y-4">
      <PageHeader title="Chấm công GP" desc="Bước 1: chọn kỳ chấm công → Bước 2: tải file từng mục → Tính công → bấm từng ô để xem lý do / sửa tay → Duyệt → Xuất Excel theo mẫu." />

      <div className="card p-3 flex flex-wrap items-center gap-3 border-2 border-blue-200">
        <span className="text-sm font-semibold text-slate-600">Kỳ chấm công:</span>
        <MonthPicker value={ym} onChange={v => v && setYm(v)} />
        <span className="px-3 py-1 rounded-lg bg-blue-600 text-white font-bold text-lg">T{month}.{year}</span>
        <span className={'px-2 py-1 rounded-lg text-xs font-semibold ' + (approved ? 'bg-green-100 text-green-800' : data.period?.computedAt ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600')}>
          {approved ? `Đã duyệt${data.period?.approvedBy ? ' · ' + data.period.approvedBy : ''}${data.period?.approvedAt ? ' · ' + new Date(data.period.approvedAt).toLocaleString('vi-VN') : ''}` : data.period?.computedAt ? `Nháp · tính lúc ${new Date(data.period.computedAt).toLocaleString('vi-VN')}` : 'Chưa tính'}
        </span>
        <div className="flex-1" />
        <button className="btn-primary" disabled={!!busy || approved || !data.files.length} onClick={calc}><Calculator size={16} /> {busy === 'calc' ? 'Đang tính…' : data.period?.computedAt ? 'Tính lại' : 'Tính công'}</button>
        <a className={'btn-secondary ' + (!data.grid.length ? 'pointer-events-none opacity-50' : '')} href={`/api/cham-cong/export?${q}`}><Download size={16} /> Xuất Excel</a>
        {approved
          ? <button className="btn-secondary" disabled={!!busy} onClick={() => approve(false)}><Unlock size={16} /> Bỏ duyệt</button>
          : <button className="btn-secondary" disabled={!!busy || !data.grid.length} onClick={() => approve(true)}><Lock size={16} /> Duyệt bảng công</button>}
      </div>
      {error && <Alert>{error}</Alert>}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {data.stale && data.period?.computedAt !== undefined && data.files.length > 0 && !approved && <Alert kind="warn">File đầu vào đã thay đổi sau lần tính gần nhất — bấm <b>{data.period?.computedAt ? 'Tính lại' : 'Tính công'}</b>.</Alert>}

      <InputsCard key={ym} data={data} month={month} year={year} approved={approved} reload={reload} loading={loading} />
      <GridCard data={data} month={month} year={year} N={N} approved={approved} reload={reload} loading={loading} />
      <RulesCard data={data} month={month} year={year} approved={approved} reload={reload} loading={loading} />
    </div>
  )
}

// ─── 1. File đầu vào: mỗi mục 1 ô tải riêng ─────────────────────────────────

function InputsCard({ data, month, year, approved, reload, loading }: { data: Data; month: number; year: number; approved: boolean; reload: () => void; loading: boolean }) {
  const [busy, setBusy] = useState('')
  const [res, setRes] = useState<{ ok: string[]; warn: string[]; err: string }>({ ok: [], warn: [], err: '' })
  const autoRef = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const label = (k: string) => data.slots.find(s => s.kind === k)?.label ?? k

  async function upload(kind: string, list: FileList | File[] | null) {
    if (!list || !list.length) return
    const fd = new FormData()
    fd.append('month', String(month)); fd.append('year', String(year)); fd.append('kind', kind)
    for (const f of Array.from(list)) fd.append('files', f)
    setBusy(kind); setRes({ ok: [], warn: [], err: '' })
    try {
      const r = await api<{ files: { fileName: string; kind: string | null; info: string; note?: string; skipped?: boolean }[] }>('/api/cham-cong/files', { form: fd })
      setRes({
        ok: r.files.filter(f => !f.skipped).map(f => `${f.fileName} → ${label(f.kind!)} · kỳ T${month}.${year}${f.info ? ' (' + f.info + ')' : ''}`),
        warn: r.files.filter(f => f.skipped || f.note).map(f => `${f.fileName}: ${f.note}`),
        err: '',
      })
      reload()
    } catch (e: any) { setRes({ ok: [], warn: [], err: e.message }) } finally { setBusy('') }
  }
  async function remove(f: FileRow) {
    if (!confirm(`Xóa file ${f.fileName}?`)) return
    try { await api(`/api/cham-cong/files/${f.id}`, { method: 'DELETE' }); reload() } catch (e: any) { setRes({ ok: [], warn: [], err: e.message }) }
  }

  return (
    <div className="card p-4">
      <CardHead title={<>1. Dữ liệu đầu vào — kỳ <span className="text-blue-700">T{month}.{year}</span></>} onReload={reload} loading={loading}>
        <button className="btn-secondary !py-1" disabled={approved || !!busy} onClick={() => autoRef.current?.click()}><FileUp size={14} /> {busy === 'AUTO' ? 'Đang đọc…' : 'Tải nhiều file / .zip (tự nhận loại)'}</button>
        <input ref={autoRef} type="file" multiple className="hidden" accept=".xlsx,.xls,.xlsm,.csv,.zip" onChange={e => { upload('AUTO', e.target.files); e.target.value = '' }} />
      </CardHead>
      <div
        className={'border-2 border-dashed rounded-xl p-3 mb-3 text-center text-sm ' + (drag ? 'border-blue-400 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-400')}
        onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); if (!approved) upload('AUTO', e.dataTransfer.files) }}
      >Kéo thả cả loạt file (hoặc file .zip) của <b>kỳ T{month}.{year}</b> vào đây — app tự nhận file nào là call chi tiết, call team, nghỉ phép, KQ GP, note… theo nội dung, không cần đúng tên.</div>
      {res.err && <Alert>{res.err}</Alert>}
      {res.ok.length > 0 && <Alert kind="ok">{res.ok.map((t, i) => <div key={i}>{t}</div>)}</Alert>}
      {res.warn.length > 0 && <Alert kind="warn">{res.warn.map((t, i) => <div key={i}>{t}</div>)}</Alert>}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 mt-3">
        {data.slots.map(s => {
          const files = data.files.filter(f => f.kind === s.kind)
          return <SlotBox key={s.kind} slot={s} files={files} busy={busy === s.kind} disabled={approved || !!busy} onUpload={l => upload(s.kind, l)} onRemove={remove} />
        })}
      </div>
    </div>
  )
}

function SlotBox({ slot, files, busy, disabled, onUpload, onRemove }: { slot: Slot; files: FileRow[]; busy: boolean; disabled: boolean; onUpload: (l: FileList | null) => void; onRemove: (f: FileRow) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  return (
    <div
      className={'border rounded-xl p-3 text-sm ' + (drag ? 'border-blue-400 bg-blue-50' : files.length ? 'border-green-200 bg-green-50/40' : slot.required ? 'border-amber-200' : 'border-slate-200')}
      onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); if (!disabled) onUpload(e.dataTransfer.files) }}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{files.length ? '✅' : slot.required ? '⬜' : '▫️'} {slot.label}{slot.required && <span className="text-amber-600 text-xs font-normal"> · cần có</span>}</p>
          <p className="text-xs text-slate-500">{slot.hint}</p>
        </div>
        <button className="btn-secondary !px-2 !py-1 flex-shrink-0" disabled={disabled} onClick={() => ref.current?.click()}><Upload size={14} /> {busy ? '…' : 'Tải'}</button>
        <input ref={ref} type="file" multiple className="hidden" accept=".xlsx,.xls,.xlsm,.csv,.zip" onChange={e => { onUpload(e.target.files); e.target.value = '' }} />
      </div>
      {files.length > 0 && (
        <ul className="mt-2 space-y-1">
          {files.map(f => (
            <li key={f.id} className="flex items-start gap-2 bg-white rounded-lg border px-2 py-1">
              <div className="flex-1 min-w-0">
                <a className="text-blue-700 hover:underline break-all" href={`/api/cham-cong/files/${f.id}`}>{f.fileName}</a>
                <span className="text-xs text-slate-400"> · {kb(f.size)}</span>
                {f.info && <p className="text-xs text-slate-600">{f.info}</p>}
              </div>
              {!disabled && <button className="text-slate-400 hover:text-red-600" title="Xóa file" onClick={() => onRemove(f)}><Trash2 size={14} /></button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ─── 2. Bảng chấm công: lưới sửa từng ô ───────────────────────────────────

function GridCard({ data, month, year, N, approved, reload, loading }: { data: Data; month: number; year: number; N: number; approved: boolean; reload: () => void; loading: boolean }) {
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const [filter, setFilter] = useState<'all' | 'edited' | 'flag'>('all')
  const [brush, setBrush] = useState<{ v?: string; color?: string; reset?: boolean } | null>(null)
  const [cell, setCell] = useState<{ row: GRow; day: number } | null>(null)
  const [emp, setEmp] = useState<GRow | null>(null)
  const [err, setErr] = useState('')
  const groups = useMemo(() => [...new Set(data.grid.map(g => g.group).filter(Boolean))].sort(), [data.grid])
  const rows = data.grid.filter(g => {
    if (group && g.group !== group) return false
    const s = search.trim().toLowerCase()
    if (s && !g.name.toLowerCase().includes(s) && !g.code.includes(s)) return false
    if (filter === 'edited' && !g.edited.length) return false
    if (filter === 'flag' && !g.days.some(d => d?.flag) && !g.sum.unknown.length) return false
    return true
  })
  const nEdited = data.grid.reduce((n, g) => n + g.edited.length, 0)
  const nFlag = data.grid.reduce((n, g) => n + g.days.filter(d => d?.flag).length, 0)
  const dow = (d: number) => new Date(year, month - 1, d).getDay()
  useEffect(() => { if (approved) setBrush(null) }, [approved])

  async function save(code: string, changes: { field: string; value: string | null }[], reason?: string) {
    setErr('')
    try { await api('/api/cham-cong/cell', { method: 'PUT', body: { month, year, code, changes, reason } }); await reload() } catch (e: any) { setErr(e.message) }
  }
  function clickDay(row: GRow, d: number) {
    const c = row.days[d - 1]
    if (!c) return
    if (brush && !approved) {
      if (brush.reset) return save(row.code, [{ field: `d${d}`, value: null }, { field: `color:d${d}`, value: null }])
      const ch: { field: string; value: string | null }[] = []
      if (brush.v != null) {
        const sat = dow(d) === 6
        const v = sat && !brush.v.endsWith('/2') && !brush.v.includes('/') ? brush.v + '/2' : brush.v // thứ 7 tự thêm /2
        ch.push({ field: `d${d}`, value: v === c.auto ? null : v })
      }
      if (brush.color != null) ch.push({ field: `color:d${d}`, value: brush.color === c.autoColor ? null : brush.color })
      return save(row.code, ch)
    }
    setCell({ row, day: d })
  }

  return (
    <div className="card p-4">
      <CardHead title={`2. Bảng chấm công tháng ${month}/${year}${data.grid.length ? ` · ${data.grid.length} NV` : ''}`} onReload={reload} loading={loading}>
        <a className={'btn-secondary !py-1 ' + (!data.grid.length ? 'pointer-events-none opacity-50' : '')} href={`/api/cham-cong/export?month=${month}&year=${year}`}><Download size={14} /> Xuất Excel</a>
      </CardHead>
      {data.prevSource && <p className="text-xs text-slate-500 mb-2">Phép tồn trước / danh sách NV lấy từ: {data.prevSource}</p>}
      {data.warnings.length > 0 && <Alert kind="warn">{data.warnings.map((w, i) => <div key={i}>{w}</div>)}</Alert>}
      {err && <Alert>{err}</Alert>}
      {!data.grid.length ? <Empty>{loading ? 'Đang tải…' : data.files.length ? 'Bấm "Tính công" để ra bảng.' : 'Tải file đầu vào ở mục 1 trước.'}</Empty> : (<>
        <div className="flex flex-wrap items-center gap-2 my-3 text-sm">
          <div className="relative"><Search size={14} className="absolute left-2 top-2.5 text-slate-400" /><input className="input !pl-7 !py-1.5 w-56" placeholder="Tìm tên / mã NV" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <select className="input !py-1.5 w-64" value={group} onChange={e => setGroup(e.target.value)}><option value="">Tất cả nhóm</option>{groups.map(g => <option key={g} value={g}>{g}</option>)}</select>
          <select className="input !py-1.5 w-56" value={filter} onChange={e => setFilter(e.target.value as any)}>
            <option value="all">Tất cả nhân viên</option>
            <option value="edited">Có ô đã sửa tay ({nEdited})</option>
            <option value="flag">Cần xem: call hết hạn duyệt… ({nFlag})</option>
          </select>
        </div>
        {!approved && (
          <div className="flex flex-wrap items-center gap-1 mb-3 text-xs bg-slate-50 border rounded-xl p-2">
            <span className="flex items-center gap-1 font-semibold text-slate-600 mr-1"><Paintbrush size={14} /> Sửa nhanh — chọn rồi bấm vào ô:</span>
            {QUICK.map(s => <button key={s} className={'px-2 py-1 rounded border font-mono ' + (brush?.v === s && brush.color == null ? 'bg-blue-600 text-white border-blue-600' : 'bg-white hover:bg-blue-50')} onClick={() => setBrush(brush?.v === s && brush.color == null ? null : { v: s })}>{s}</button>)}
            <span className="mx-1 text-slate-300">|</span>
            {data.colors.map(c => <button key={c.v || 'none'} title={c.label} className={'w-7 h-6 rounded border ' + (brush?.color === c.v && brush.v == null ? 'ring-2 ring-blue-600' : '')} style={{ background: c.v ? '#' + c.v : '#fff' }} onClick={() => setBrush(brush?.color === c.v && brush.v == null ? null : { color: c.v })}>{c.v ? '' : '∅'}</button>)}
            <span className="mx-1 text-slate-300">|</span>
            <button className={'px-2 py-1 rounded border flex items-center gap-1 ' + (brush?.reset ? 'bg-blue-600 text-white' : 'bg-white')} onClick={() => setBrush(brush?.reset ? null : { reset: true })}><Eraser size={12} /> Về giá trị máy</button>
            {brush && <button className="ml-auto px-2 py-1 rounded bg-slate-200" onClick={() => setBrush(null)}>Tắt sửa nhanh (bấm ô để xem chi tiết)</button>}
          </div>
        )}
        <div className="overflow-auto max-h-[70vh] border rounded-xl">
          <table className="text-xs border-separate border-spacing-0">
            <thead className="sticky top-0 z-20 bg-slate-100">
              <tr>
                <th className="sticky left-0 z-30 bg-slate-100 px-2 py-1 border-b border-r text-left min-w-[64px]">Mã NV</th>
                <th className="sticky left-[64px] z-30 bg-slate-100 px-2 py-1 border-b border-r text-left min-w-[170px]">Tên NV</th>
                {Array.from({ length: N }, (_, i) => i + 1).map(d => <th key={d} className={'px-1 py-1 border-b border-r min-w-[38px] ' + (dow(d) === 0 ? 'bg-slate-300' : dow(d) === 6 ? 'bg-slate-200' : '')}>{d}<div className="font-normal text-[10px] text-slate-500">{WD[dow(d)]}</div></th>)}
                {['TG', 'P', 'Ro', 'R', 'TS', 'L', 'ONL', 'Tổng', 'Phép T', 'Tồn trước', 'Tồn sau', 'Tình trạng', 'Ghi chú'].map(h => <th key={h} className="px-2 py-1 border-b border-r bg-slate-100 whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(g => (
                <tr key={g.code} className={g.hidden ? 'opacity-40' : ''}>
                  <td className="sticky left-0 z-10 bg-white px-2 py-0.5 border-b border-r font-mono">{g.code}</td>
                  <td className="sticky left-[64px] z-10 bg-white px-2 py-0.5 border-b border-r whitespace-nowrap">
                    <button className="text-left hover:text-blue-700 hover:underline" title={`${g.group}${g.position ? ' · ' + g.position : ''} — bấm để sửa phép / tình trạng`} onClick={() => setEmp(g)}>{g.name}</button>
                    {g.isManager && <span className="ml-1 text-[10px] text-indigo-600">QL</span>}
                    {g.hidden && <span className="ml-1 text-[10px] text-red-600">ẩn</span>}
                  </td>
                  {Array.from({ length: N }, (_, i) => i + 1).map(d => {
                    const c = g.days[d - 1]
                    if (!c) return <td key={d} className="border-b border-r bg-slate-200" />
                    const bg = c.color ? '#' + c.color : undefined
                    const bad = g.sum.unknown.includes(c.v)
                    return (
                      <td key={d} onClick={() => clickDay(g, d)} style={{ background: bg, color: c.color === '808080' ? '#fff' : undefined }}
                        title={c.note ? `${c.v || '∅'} — lý do:\n${c.note}` : `${c.team ? 'Call team: ' + c.team + '\n' : ''}${c.calls} call tính công`}
                        className={'relative text-center px-1 py-0.5 border-b border-r cursor-pointer hover:outline hover:outline-2 hover:outline-blue-500 whitespace-nowrap ' + (dow(d) === 6 && !bg ? 'bg-slate-50 ' : '') + (bad ? 'text-red-600 font-bold ' : '') + (c.v !== 'x' && c.v !== 'x/2' && c.v ? 'font-semibold ' : '')}>
                        {c.v}
                        {c.edited && <span className="absolute top-0 right-0 w-0 h-0 border-t-[6px] border-l-[6px] border-t-red-500 border-l-transparent" />}
                        {c.flag && <span className="absolute top-0 left-0 w-0 h-0 border-t-[6px] border-r-[6px] border-t-amber-500 border-r-transparent" />}
                      </td>
                    )
                  })}
                  {[g.sum.TG, g.sum.P, g.sum.Ro, g.sum.R, g.sum.TS, g.sum.L, g.sum.ONL, g.sum.Tong, g.phepThang, g.phepTonTruoc, g.phepTonSau].map((n, i) => <td key={i} className={'px-2 border-b border-r text-right ' + (i === 7 ? 'font-semibold' : '') + (i === 10 && n < 0 ? ' text-red-600' : '')}>{n ? fmt(n) : ''}</td>)}
                  <td className="px-2 border-b border-r whitespace-nowrap">{g.status}</td>
                  <td className="px-2 border-b border-r min-w-[220px] max-w-[360px] truncate" title={g.note}>{g.sum.unknown.length ? <span className="text-red-600">Ký hiệu lạ không có trong công thức: {g.sum.unknown.join(', ')} · </span> : null}{g.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500 mt-2">
          Màu: <span className="px-1" style={{ background: '#FBE5D6' }}>họp sáng</span> <span className="px-1" style={{ background: '#DEEBF7' }}>họp chiều</span> <span className="px-1" style={{ background: '#FFF2CC' }}>họp cả ngày</span> <span className="px-1 text-white" style={{ background: '#808080' }}>chưa vào làm / đã nghỉ</span> ·
          góc đỏ = ô đã sửa tay · góc cam = có call &quot;hết hạn duyệt&quot; chưa tính (nếu QL đã duyệt ngoài thì sửa ô). Rê chuột vào ô Ro / x/Ro / Ro/x để xem lý do — khi xuất Excel lý do nằm trong comment của ô và sheet &quot;Lý do&quot;. Mọi thay đổi lưu ngay; tính lại vẫn giữ ô đã sửa.
        </p>
      </>)}
      {cell && <CellModal data={data} month={month} year={year} row={cell.row} day={cell.day} approved={approved} onClose={() => setCell(null)} onSave={async (ch, reason) => { await save(cell.row.code, ch, reason); setCell(null) }} />}
      {emp && <EmpModal row={emp} approved={approved} onClose={() => setEmp(null)} onSave={async (ch, reason) => { await save(emp.code, ch, reason); setEmp(null) }} />}
    </div>
  )
}

function CellModal({ data, month, year, row, day, approved, onClose, onSave }: { data: Data; month: number; year: number; row: GRow; day: number; approved: boolean; onClose: () => void; onSave: (ch: { field: string; value: string | null }[], reason?: string) => Promise<void> }) {
  const c = row.days[day - 1]!
  const [info, setInfo] = useState<any>(null)
  const [err, setErr] = useState('')
  const [v, setV] = useState(c.v)
  const [color, setColor] = useState(c.color)
  const [reason, setReason] = useState(c.reason ?? '')
  useEffect(() => {
    api(`/api/cham-cong/cell?month=${month}&year=${year}&code=${encodeURIComponent(row.code)}&day=${day}`).then(setInfo).catch(e => setErr(e.message))
  }, [month, year, row.code, day])
  const wd = new Date(year, month - 1, day).getDay()
  const submit = () => onSave([
    { field: `d${day}`, value: v.trim() === c.auto ? null : v.trim() },
    { field: `color:d${day}`, value: color === c.autoColor ? null : color },
  ], reason)
  return (
    <Modal title={`${row.name} (${row.code}) — ${WD[wd]} ${day}/${month}/${year}`} onClose={onClose} wide>
      <div className="grid md:grid-cols-2 gap-4 text-sm">
        <div className="space-y-3">
          <div className="flex gap-3 flex-wrap">
            <div className="rounded-xl border px-3 py-2"><p className="text-xs text-slate-500">Máy tính</p><p className="text-lg font-bold">{c.auto || '∅'}</p></div>
            <div className="rounded-xl border px-3 py-2"><p className="text-xs text-slate-500">Call team</p><p className="text-lg font-bold">{c.team ?? '—'}</p></div>
            <div className="rounded-xl border px-3 py-2"><p className="text-xs text-slate-500">Call tính công</p><p className="text-lg font-bold">{c.calls}</p></div>
            {c.edited && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2"><p className="text-xs text-red-600">Đang dùng (sửa tay)</p><p className="text-lg font-bold">{c.v || '∅'}</p></div>}
          </div>
          <div>
            <p className="font-semibold mb-1">Vì sao máy ra kết quả này</p>
            {err && <Alert>{err}</Alert>}
            <ul className="list-disc pl-5 space-y-0.5 text-slate-700">{(info?.cell?.why ?? []).map((w: string, i: number) => <li key={i} className={w.startsWith('⚠') ? 'text-amber-700 font-medium' : ''}>{w}</li>)}</ul>
          </div>
          {!approved ? (
            <div className="border rounded-xl p-3 space-y-2 bg-slate-50">
              <p className="font-semibold">Sửa ô này</p>
              <div className="flex flex-wrap gap-1">
                {data.symbols.filter(s => (wd === 6) === s.endsWith('/2') || ['L', 'TS'].includes(s)).map(s => <button key={s} className={'px-2 py-1 rounded border font-mono text-xs ' + (v === s ? 'bg-blue-600 text-white' : 'bg-white hover:bg-blue-50')} onClick={() => setV(s)}>{s}</button>)}
              </div>
              <div className="flex gap-2">
                <input className="input font-mono" list="cc-symbols" value={v} onChange={e => setV(e.target.value)} placeholder="Ký hiệu (để trống = ô trống)" />
                <datalist id="cc-symbols">{data.symbols.map(s => <option key={s} value={s} />)}</datalist>
                <select className="input" value={color} onChange={e => setColor(e.target.value)}>{data.colors.map(o => <option key={o.v} value={o.v}>{o.label}</option>)}</select>
              </div>
              <input className="input" value={reason} onChange={e => setReason(e.target.value)} placeholder="Lý do sửa (VD: QL đã duyệt call ngoài app)" />
              <div className="flex gap-2">
                <button className="btn-primary" onClick={submit}>Lưu</button>
                {c.edited && <button className="btn-secondary" onClick={() => onSave([{ field: `d${day}`, value: null }, { field: `color:d${day}`, value: null }])}><RotateCcw size={14} /> Về giá trị máy</button>}
                <button className="btn-secondary" onClick={onClose}>Đóng</button>
              </div>
            </div>
          ) : <Alert kind="warn">Bảng đã duyệt — bỏ duyệt để sửa.</Alert>}
        </div>
        <div>
          <p className="font-semibold mb-1">Call trong ngày ({info?.calls?.length ?? 0})</p>
          <div className="max-h-[55vh] overflow-auto border rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 sticky top-0"><tr><th className="px-2 py-1 text-left">Giờ</th><th className="px-2 text-left">Nơi check</th><th className="px-2">Loại</th><th className="px-2 text-left">Trạng thái</th></tr></thead>
              <tbody>
                {(info?.calls ?? []).map((k: string[], i: number) => (
                  <tr key={i} className={'border-t ' + (!/đã duyệt/i.test(k[3]) ? 'bg-amber-50' : '')}>
                    <td className="px-2 py-0.5 font-mono">{k[0]}</td><td className="px-2">{k[1]}</td>
                    <td className="px-2 text-center">{({ KH: 'KH', VP: 'VP', NR: 'Nhà riêng', BO: 'Không tính' } as any)[k[2]] ?? k[2]}</td>
                    <td className="px-2">{k[3]}</td>
                  </tr>
                ))}
                {info && !info.calls?.length && <tr><td colSpan={4} className="text-center text-slate-400 py-4">Không có call</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Modal>
  )
}

function EmpModal({ row, approved, onClose, onSave }: { row: GRow; approved: boolean; onClose: () => void; onSave: (ch: { field: string; value: string | null }[], reason?: string) => Promise<void> }) {
  const [status, setStatus] = useState(row.status)
  const [pt, setPt] = useState(String(row.phepThang))
  const [ptt, setPtt] = useState(String(row.phepTonTruoc))
  const [note, setNote] = useState(row.note)
  const [hidden, setHidden] = useState(row.hidden)
  const submit = () => {
    const ch: { field: string; value: string | null }[] = []
    if (status !== row.status) ch.push({ field: 'status', value: status === row.autoStatus ? null : status })
    if (Number(pt) !== row.phepThang) ch.push({ field: 'phepThang', value: pt })
    if (Number(ptt) !== row.phepTonTruoc) ch.push({ field: 'phepTonTruoc', value: ptt })
    if (note !== row.note) ch.push({ field: 'note', value: note })
    if (hidden !== row.hidden) ch.push({ field: 'hidden', value: hidden ? '1' : null })
    return ch.length ? onSave(ch) : Promise.resolve(onClose())
  }
  const reset = () => onSave(['status', 'phepThang', 'phepTonTruoc', 'note', 'hidden'].map(field => ({ field, value: null })))
  return (
    <Modal title={`${row.name} (${row.code})`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-500">{row.group}{row.position ? ' · ' + row.position : ''}{row.isManager ? ' · Quản lý (không cần đủ 12 call)' : ''}</p>
        <div className="grid grid-cols-3 gap-2">
          <label className="block"><span className="label">Tình trạng</span>
            <input className="input" list="cc-status" value={status} onChange={e => setStatus(e.target.value)} disabled={approved} />
            <datalist id="cc-status"><option value="Chính thức" /><option value="Thử việc" /><option value="Thử việc lại" /><option value="Thai sản" /></datalist>
          </label>
          <label className="block"><span className="label">Phép tháng</span><input className="input" type="number" step="0.5" value={pt} onChange={e => setPt(e.target.value)} disabled={approved} /></label>
          <label className="block"><span className="label">Phép tồn trước</span><input className="input" type="number" step="0.5" value={ptt} onChange={e => setPtt(e.target.value)} disabled={approved} /></label>
        </div>
        <p className="text-slate-600">Phép dùng tháng này: <b>{fmt(row.sum.P)}</b> → tồn sau = {pt || 0} + {ptt || 0} − {fmt(row.sum.P)} = <b>{fmt(Number(pt || 0) + Number(ptt || 0) - row.sum.P)}</b></p>
        <label className="block"><span className="label">Ghi chú (cột Ghi chú khi xuất Excel)</span><textarea className="input" rows={3} value={note} onChange={e => setNote(e.target.value)} disabled={approved} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={hidden} onChange={e => setHidden(e.target.checked)} disabled={approved} /> Không đưa NV này vào bảng xuất (không thuộc GP / đã nghỉ)</label>
        {!approved && <div className="flex gap-2"><button className="btn-primary" onClick={submit}>Lưu</button><button className="btn-secondary" onClick={reset}><RotateCcw size={14} /> Về giá trị máy</button><button className="btn-secondary" onClick={onClose}>Đóng</button></div>}
      </div>
    </Modal>
  )
}

// ─── 3. Quy tắc tính (riêng từng tháng) ─────────────────────────────────────

const RULE_FIELDS: { k: string; label: string; type: 'num' | 'time' | 'bool' | 'list'; hint?: string }[] = [
  { k: 'minCallsAffectsWork', label: 'Thiếu số call thì trừ công', type: 'bool', hint: 'Mặc định KHÔNG (theo bản v2): mỗi buổi có ≥1 check Đạt là tính công, số call chỉ ghi chú KPI' },
  { k: 'minCallsDay', label: 'Số call tối thiểu / ngày (KPI)', type: 'num' },
  { k: 'minCallsSat', label: 'Số call thứ 7 (không đào tạo)', type: 'num' },
  { k: 'minCallsSpecial', label: 'Số call ngày họp nhóm / đào tạo', type: 'num' },
  { k: 'amLatest', label: 'Sáng: check trước', type: 'time' },
  { k: 'pmFrom', label: 'Chiều: check từ', type: 'time' },
  { k: 'pmTo', label: 'Chiều: check đến', type: 'time' },
  { k: 'roleplayCalls', label: '1 roleplay = số call', type: 'num' },
  { k: 'countExpired', label: 'Tự tính call "Hết hạn duyệt"', type: 'bool', hint: 'Mặc định KHÔNG — chỉ tính call Đã duyệt; ca QL duyệt ngoài thì sửa tay từng ô' },
]

function RulesCard({ data, month, year, approved, reload, loading }: { data: Data; month: number; year: number; approved: boolean; reload: () => void; loading: boolean }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState<Rules>({})
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; t: string } | null>(null)
  useEffect(() => { setF(Object.fromEntries(Object.entries(data.rules).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v]))) }, [data.rules])
  async function save(reset = false) {
    setMsg(null)
    try {
      await api('/api/cham-cong', { method: 'PUT', body: { month, year, rules: reset ? {} : f } })
      setMsg({ kind: 'ok', t: 'Đã lưu quy tắc của tháng này. Bấm "Tính lại" để áp dụng.' }); reload()
    } catch (e: any) { setMsg({ kind: 'error', t: e.message }) }
  }
  return (
    <div className="card p-4">
      <CardHead title={<button className="flex items-center gap-2" onClick={() => setOpen(!open)}><Settings2 size={16} /> 3. Quy tắc tính công tháng {month}/{year} {open ? '▾' : '▸'}</button>} onReload={reload} loading={loading} />
      {open && (
        <div className="space-y-3 text-sm">
          <div className="grid md:grid-cols-3 gap-3">
            {RULE_FIELDS.map(r => (
              <label key={r.k} className={'block ' + (r.type === 'list' ? 'md:col-span-3' : '')}>
                <span className="label">{r.label}</span>
                {r.type === 'bool'
                  ? <span className="flex items-center gap-2 mt-1"><input type="checkbox" checked={!!f[r.k]} disabled={approved} onChange={e => setF({ ...f, [r.k]: e.target.checked })} /> {f[r.k] ? 'Có' : 'Không'}</span>
                  : <input className="input" type={r.type === 'num' ? 'number' : r.type === 'time' ? 'time' : 'text'} value={f[r.k] ?? ''} disabled={approved} onChange={e => setF({ ...f, [r.k]: e.target.value })} />}
                {r.hint && <span className="block text-xs text-slate-400 mt-1">{r.hint}</span>}
              </label>
            ))}
          </div>
          {msg && <Alert kind={msg.kind}>{msg.t}</Alert>}
          {!approved && <div className="flex gap-2"><button className="btn-primary" onClick={() => save()}>Lưu quy tắc</button><button className="btn-secondary" onClick={() => save(true)}><RotateCcw size={14} /> Về mặc định</button></div>}
          <div className="text-xs text-slate-500 space-y-0.5">
            <p>• Nền là call team (app TCKH): sáng / chiều / nghỉ. Máy soi call chi tiết: buổi sáng cần ≥1 check Đạt (trước giờ quy định), buổi chiều cần ≥1 check trong khung giờ — có là tính công. Số call/ngày chỉ ghi chú KPI (bật ô "Thiếu số call thì trừ công" nếu muốn trừ).</p>
            <p>• Chỉ tính call &quot;Đã duyệt&quot;; call di chuyển / thể thao / bếp ăn không tính; roleplay cộng thêm call; ngày họp nhóm / đào tạo T7 đạt chỉ cần 2 call.</p>
            <p>• Chưa tự kiểm tra nơi check (họp / giao ban phải check tại VP ở tỉnh có VP; NV mới 3 ngày đầu check VP) — các ca này xem danh sách call trong ô và sửa tay.</p>
            <p>• Đơn nghỉ (Đã duyệt / Đã chỉnh sửa): nghỉ phép → P (thử việc → Ro), việc riêng có lương → R, không lương → Ro, thai sản → TS; thứ 7 tính nửa ngày (x/2, Ro/2, P/2).</p>
          </div>
        </div>
      )}
    </div>
  )
}
