'use client'
// Chấm công GP: tải file theo từng mục → tính công → xem / sửa tay từng ô → duyệt → xuất Excel theo mẫu
import { useEffect, useMemo, useRef, useState } from 'react'
import { Calculator, Download, Upload, Trash2, Lock, Unlock, Search, Paintbrush, RotateCcw, Settings2, FileUp, Eraser, BookOpen, FileSearch, Plus, Link2, RefreshCw } from 'lucide-react'
import { api, useApi, PageHeader, CardHead, Alert, Empty, Modal, MonthPicker, StatChip } from '@/components/ui'
import { guideSections, describeChange } from '@/lib/chamcong/guide'
import { RULE_CHANGE_KEYS, SCOPE_TYPES, makeScope, scopeLabel, valueLabel, type RuleChange, type ScopeType } from '@/lib/chamcong/ruleChanges'
import MailCard, { isOpenFb, ackOf, type FbRow } from './MailCard'
import { REASON_GROUPS, cellGroups, reasonLine, type CellReasons, type ReasonGroup } from '@/lib/chamcong/reasons'

type Slot = { kind: string; label: string; hint: string; required?: boolean }
type FileRow = { id: number; kind: string; fileName: string; size: number; info: string | null; uploadedBy: string | null; createdAt: string }
type GDay = { v: string; auto: string; color: string; autoColor: string; edited: boolean; reason?: string; flag?: boolean; calls: number; team?: string; note?: string; rg?: CellReasons }
type Sum = { X: number; P: number; ONL: number; CL: number; Ro: number; R: number; L: number; T: number; CT: number; TS: number; O: number; TG: number; Tong: number; unknown: string[] }
type GRow = { code: string; name: string; group: string; province?: string; position: string; isManager: boolean; status: string; autoStatus: string; days: (GDay | null)[]; sum: Sum; phepThang: number; phepTonTruoc: number; phepTong: number; phepTonSau: number; note: string; edited: string[]; hidden: boolean }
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
const SLOT_ICON: Record<string, string> = { CALL_DETAIL: '📞', CALL_TEAM: '👥', LEAVE: '🗓️', KQGP: '🏆', NOTE: '📝', ROSTER: '🪪', PREV_SHEET: '📋' }
/** Màu chữ theo ký hiệu: Ro đỏ, P xanh dương, TS hồng, R tím, lễ xanh lá... */
function symCls(v: string) {
  if (!v) return ''
  if (v.includes('Ro')) return 'text-red-600 font-bold'
  if (v.startsWith('TS')) return 'text-pink-600 font-bold'
  if (/(^|\/)P(\/|$)/.test(v)) return 'text-blue-700 font-bold'
  if (/(^|\/)R(\/|$)/.test(v)) return 'text-violet-700 font-bold'
  if (/^(L|T)(\/2)?$/.test(v)) return 'text-emerald-700 font-bold'
  if (/ONL|CT|CL/.test(v)) return 'text-cyan-700 font-bold'
  if (v.includes('Ô')) return 'text-orange-600 font-bold'
  return 'text-slate-700 font-semibold'
}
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
  const rc = useApi<RcRow[]>('/api/cham-cong/rules', [])
  const fb = useApi<FbRow[]>(`/api/cham-cong/feedback?${q}`, [])
  const [jump, setJump] = useState<{ code: string; day: number } | null>(null)
  // Phản hồi email chưa xử lý của kỳ này → đánh dấu ô ngày trên bảng
  const fbDays = useMemo(() => {
    const m: Record<string, Record<number, FbRow[]>> = {}
    for (const f of fb.data) if (f.thisPeriod && f.code && isOpenFb(f)) for (const x of f.days) ((m[f.code] ??= {})[x.d] ??= []).push(f)
    return m
  }, [fb.data])
  // NV đã xác nhận / không xác nhận bảng công qua email (lần gửi gần nhất) → dấu cạnh tên
  const acks = useMemo(() => {
    const m: Record<string, FbRow> = {}
    for (const c of new Set(fb.data.filter(f => f.thisPeriod && f.code).map(f => f.code!))) { const a = ackOf(fb.data, c); if (a && a.kind !== 'reply') m[c] = a }
    return m
  }, [fb.data])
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

  const sumBy = (f: (g: GRow) => number) => data.grid.filter(g => !g.hidden).reduce((n, g) => n + f(g), 0)
  const nFlag = data.grid.reduce((n, g) => n + g.days.filter(d => d?.flag).length, 0)
  const nEdited = data.grid.reduce((n, g) => n + g.days.filter(d => d?.edited).length, 0)
  const slotsDone = data.slots.filter(s => data.files.some(f => f.kind === s.kind)).length
  const when = (d?: string | null) => (d ? new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '')

  return (
    <div className="space-y-5">
      <PageHeader
        chip={<>Nhân sự GP · Chấm công · Kỳ T{month}/{year}{approved ? ' 🔒' : ''}</>}
        title="Bảng chấm công GP"
        desc={<>Kỳ T{month}/{year} · {data.period?.computedAt ? `Số liệu tính lúc ${when(data.period.computedAt)}` : 'Chưa tính công'} · {approved ? `Đã duyệt${data.period?.approvedBy ? ' bởi ' + data.period.approvedBy : ''} ${when(data.period?.approvedAt)} — khóa sửa` : 'Bản nháp — sửa được'}</>}
      />

      <div className="flex flex-wrap gap-2">
        <StatChip label={approved ? '🔒 Đã duyệt' : data.period?.computedAt ? '✏️ Bản nháp' : '⏳ Chưa tính'} tone={approved ? 'green' : data.period?.computedAt ? 'amber' : undefined} />
        <StatChip label="File đầu vào" value={`${slotsDone}/${data.slots.length || 7} mục`} />
        <StatChip label="Nhân viên" value={data.grid.filter(g => !g.hidden).length} />
        <StatChip label="Tổng công (TG)" value={fmt(sumBy(g => g.sum.TG))} />
        <StatChip label="Phép đã dùng" value={fmt(sumBy(g => g.sum.P))} />
        <StatChip label="Nghỉ không lương" value={fmt(sumBy(g => g.sum.Ro))} />
        <StatChip label="Ô cần xem" value={nFlag} tone={nFlag ? 'amber' : undefined} />
        <StatChip label="Ô sửa tay" value={nEdited} tone={nEdited ? 'blue' : undefined} />
        <StatChip label="Phản hồi NV chưa xử lý" value={fb.data.filter(isOpenFb).length} tone={fb.data.some(isOpenFb) ? 'amber' : undefined} />
      </div>

      <div className="card !p-4 flex flex-wrap items-center gap-3">
        <span className="label !mb-0">Kỳ chấm công</span>
        <MonthPicker value={ym} onChange={v => v && setYm(v)} />
        <span className="px-3 py-1.5 rounded-xl bg-brand-dark text-white font-extrabold text-base">T{month}.{year}</span>
        <div className="flex-1" />
        <button className="btn-primary" disabled={!!busy || approved || !data.files.length} onClick={calc}><Calculator size={16} /> {busy === 'calc' ? 'Đang tính…' : data.period?.computedAt ? 'Tính lại' : 'Tính công'}</button>
        <a className={'btn-secondary ' + (!data.grid.length ? 'pointer-events-none opacity-50' : '')} href={`/api/cham-cong/export?${q}`}><Download size={16} /> Xuất Excel</a>
        <a className={'btn-secondary ' + (!data.grid.length ? 'pointer-events-none opacity-50' : '')} href={`/api/cham-cong/export-calls?${q}`} title="Mọi call máy đã xử lý: đạt / không đạt giờ, loại call, có được tính không + bảng đếm giống pivot + hướng dẫn"><FileSearch size={16} /> File kiểm tra call</a>
        {approved
          ? <button className="btn-secondary" disabled={!!busy} onClick={() => approve(false)}><Unlock size={16} /> Bỏ duyệt</button>
          : <button className="btn-secondary !border-emerald-300 !text-emerald-700 hover:!bg-emerald-50" disabled={!!busy || !data.grid.length} onClick={() => approve(true)}><Lock size={16} /> Duyệt bảng công</button>}
      </div>
      {error && <Alert>{error}</Alert>}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {data.stale && data.period?.computedAt !== undefined && data.files.length > 0 && !approved && <Alert kind="warn">File đầu vào hoặc quy tắc bổ sung đã thay đổi sau lần tính gần nhất — bấm <b>{data.period?.computedAt ? 'Tính lại' : 'Tính công'}</b>.</Alert>}
      {(() => {
        const end = `${year}-${String(month).padStart(2, '0')}-31`
        const notes = rc.data.filter(r => r.key === 'note' && r.fromDate <= end)
        return notes.length > 0 && data.grid.length > 0 ? (
          <Alert kind="warn">
            <p>Tháng này có {notes.length} quy tắc máy <b>chưa tự áp dụng</b> — các ô bị ảnh hưởng cần sửa tay (hoặc nhắn người lập trình để thêm vào máy):</p>
            <ul className="list-disc pl-5">{notes.map(n => <li key={n.id}>{describeChange(toChange(n))}</li>)}</ul>
          </Alert>
        ) : null
      })()}

      <GuideCard data={data} changes={rc.data} />
      <InputsCard key={ym} data={data} month={month} year={year} approved={approved} reload={reload} loading={loading} />
      <GridCard data={data} month={month} year={year} N={N} approved={approved} reload={reload} loading={loading} fbDays={fbDays} acks={acks} jump={jump} onJumpDone={() => setJump(null)} />
      <MailCard month={month} year={year} grid={data.grid} fb={fb} onOpenCell={(code, day) => setJump({ code, day })} />
      <RulesCard data={data} month={month} year={year} approved={approved} reload={reload} loading={loading} rc={rc} />
    </div>
  )
}

// ─── Hướng dẫn: cách làm, máy lấy dữ liệu từ đâu, quy tắc, cách kiểm tra ────────

type RcRow = { id: number; fromDate: string; key: string; value: string; scope: string | null; note: string | null; createdBy: string | null; createdAt: string }
const toChange = (r: RcRow): RuleChange => ({ id: r.id, from: r.fromDate, key: r.key, value: r.value, note: r.note, scope: r.scope })
type Recalc = { done: string[]; locked: string[]; failed: string[] }
/** "Đã tính lại T11/2026 …; T10/2026 đã duyệt nên giữ nguyên …" */
function recalcText(r: Recalc | undefined): string {
  if (!r) return ''
  const parts: string[] = []
  if (r.done.length) parts.push(`Đã tự tính lại ${r.done.join(', ')} (ô sửa tay giữ nguyên).`)
  if (r.locked.length) parts.push(`${r.locked.join(', ')} đã duyệt nên giữ nguyên — muốn áp dụng thì "Bỏ duyệt" rồi bấm "Tính lại".`)
  if (r.failed.length) parts.push(`Chưa tính lại được ${r.failed.join(', ')} — mở tháng đó bấm "Tính lại".`)
  if (!parts.length) parts.push('Chưa có tháng nào (đã tải file) chịu ảnh hưởng — tháng sau tính công sẽ tự áp dụng.')
  return parts.join(' ')
}

function GuideCard({ data, changes }: { data: Data; changes: RcRow[] }) {
  const [open, setOpen] = useState<boolean | null>(null)
  const isOpen = open ?? !data.period?.computedAt // chưa tính công lần nào → mở sẵn
  const rules = { ...data.defaultRules, ...data.rules } as any
  const end = `${data.year}-${String(data.month).padStart(2, '0')}-31`
  const sections = rules.amLatest ? guideSections(rules, changes.filter(c => c.fromDate <= end).map(toChange).sort((a, b) => a.from.localeCompare(b.from))) : []
  return (
    <div className="card">
      <button className="flex items-center gap-2 font-bold text-brand-ink" onClick={() => setOpen(!isOpen)}>
        <BookOpen size={17} /> Hướng dẫn chấm công & cách máy lấy dữ liệu <span className="text-slate-400 font-normal text-sm">{isOpen ? '▾' : '▸ bấm để mở'}</span>
      </button>
      {isOpen && (
        <div className="mt-3 grid md:grid-cols-2 gap-x-8 gap-y-4 text-sm">
          {sections.map(s => (
            <div key={s.title}>
              <p className="font-semibold text-brand-ink mb-1">{s.title}</p>
              <ol className="list-decimal pl-5 space-y-1 text-slate-600">{s.items.map((it, i) => <li key={i}>{it}</li>)}</ol>
            </div>
          ))}
          <p className="md:col-span-2 text-xs text-slate-500">Nội dung này cũng nằm ở sheet &quot;Hướng dẫn&quot; của <b>File kiểm tra call</b> — gửi file đó cho người khác là họ đối chiếu lại được từng ô.</p>
        </div>
      )}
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
    <div className="card">
      <CardHead title={<><span className="section-no">1</span>Dữ liệu đầu vào — kỳ <span className="ml-1 text-brand-accent">T{month}.{year}</span></>} onReload={reload} loading={loading}>
        <button className="btn-secondary !py-2" disabled={approved || !!busy} onClick={() => autoRef.current?.click()}><FileUp size={15} /> {busy === 'AUTO' ? 'Đang đọc…' : 'Tải nhiều file / .zip'}</button>
        <input ref={autoRef} type="file" multiple className="hidden" accept=".xlsx,.xls,.xlsm,.csv,.zip" onChange={e => { upload('AUTO', e.target.files); e.target.value = '' }} />
      </CardHead>
      <div
        className={'border-2 border-dashed rounded-2xl px-4 py-5 mb-3 text-center text-[14px] transition-colors ' + (drag ? 'border-brand-accent bg-brand-soft text-brand-ink' : 'border-slate-300 bg-slate-50/70 text-slate-500')}
        onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); if (!approved) upload('AUTO', e.dataTransfer.files) }}
      ><div className="text-2xl mb-1">⬆️</div>Kéo thả cả loạt file (hoặc file .zip) của <b className="text-brand-ink">kỳ T{month}.{year}</b> vào đây<div className="text-xs mt-1 text-slate-400">App tự nhận file nào là call chi tiết, call team, nghỉ phép, KQ GP, note… theo nội dung, không cần đúng tên</div></div>
      {res.err && <Alert>{res.err}</Alert>}
      {res.ok.length > 0 && <Alert kind="ok">{res.ok.map((t, i) => <div key={i}>{t}</div>)}</Alert>}
      {res.warn.length > 0 && <Alert kind="warn">{res.warn.map((t, i) => <div key={i}>{t}</div>)}</Alert>}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3.5 mt-3">
        {data.slots.map(s => {
          const files = data.files.filter(f => f.kind === s.kind)
          return <SlotBox key={s.kind} slot={s} files={files} busy={busy === s.kind} disabled={approved || !!busy} onUpload={l => upload(s.kind, l)} onRemove={remove}
            extra={s.kind === 'CALL_DETAIL' ? <SheetBox month={month} year={year} approved={approved} onChanged={reload} /> : undefined} />
        })}
      </div>
    </div>
  )
}

function SlotBox({ slot, files, busy, disabled, onUpload, onRemove, extra }: { slot: Slot; files: FileRow[]; busy: boolean; disabled: boolean; onUpload: (l: FileList | null) => void; onRemove: (f: FileRow) => void; extra?: React.ReactNode }) {
  const ref = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  return (
    <div
      className={'rounded-2xl border p-4 transition-colors ' + (extra ? 'md:col-span-2 xl:col-span-3 ' : '') + (drag ? 'border-brand-accent bg-brand-soft' : files.length ? 'border-emerald-200 bg-emerald-50/40' : slot.required ? 'border-amber-200 bg-amber-50/30' : 'border-slate-200 bg-white')}
      onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); if (!disabled) onUpload(e.dataTransfer.files) }}
    >
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 flex-shrink-0 rounded-xl bg-brand-soft flex items-center justify-center text-xl">{SLOT_ICON[slot.kind] ?? '📁'}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-bold text-brand-ink">{slot.label}</p>
            {files.length ? <span className="badge-green">Đã có {files.length} file</span> : slot.required ? <span className="badge-amber">Cần có</span> : <span className="badge-slate">Tùy chọn</span>}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{slot.hint}</p>
        </div>
        <button className="btn-secondary !px-3 !py-1.5 flex-shrink-0" disabled={disabled} onClick={() => ref.current?.click()}><Upload size={14} /> {busy ? '…' : extra ? 'Tải file' : 'Tải'}</button>
        <input ref={ref} type="file" multiple className="hidden" accept=".xlsx,.xls,.xlsm,.csv,.zip" onChange={e => { onUpload(e.target.files); e.target.value = '' }} />
      </div>
      {extra}
      {files.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {files.map(f => (
            <li key={f.id} className="flex items-start gap-2 bg-white rounded-xl border border-slate-200 px-3 py-2">
              <span>📄</span>
              <div className="flex-1 min-w-0">
                <a className="font-semibold text-brand-accent hover:underline break-all" href={`/api/cham-cong/files/${f.id}`}>{f.fileName}</a>
                <span className="text-xs text-slate-400"> · {kb(f.size)}</span>
                {f.info && <p className="text-xs text-slate-600 mt-0.5">{f.info}</p>}
              </div>
              {!disabled && <button className="text-slate-400 hover:text-red-600 p-1" title="Xóa file" onClick={() => onRemove(f)}><Trash2 size={15} /></button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Call chi tiết lấy thẳng từ Google Sheet. Sheet riêng tư (chỉ mở cho vài tài khoản) → Apps Script chạy bằng tài khoản
// Google của người dùng gửi dữ liệu về mỗi giờ; sheet "ai có link cũng xem được" → web tự tải mỗi 3 giờ.
type SheetSync = { at?: string; ok?: boolean; changed?: boolean; info?: string; error?: string; calls?: number; by?: string; recalculated?: boolean; fileId?: number }
type SheetSt = {
  mode: 'push' | 'link' | null
  push: { sheet: string; by?: string; at?: string; lastAt?: string; lastOk?: boolean; lastMsg?: string } | null
  link: { short: string; from: string; own: boolean; by?: string; at?: string } | null
  off: boolean; sync: SheetSync | null; autoEveryH: number; autoFromH: number; autoToH: number
}

function SheetBox({ month, year, approved, onChanged }: { month: number; year: number; approved: boolean; onChanged: () => void }) {
  const st = useApi<SheetSt | null>(`/api/cham-cong/sheet?month=${month}&year=${year}`, null)
  const [editing, setEditing] = useState(false)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ kind: 'ok' | 'warn' | 'error'; t: string } | null>(null)
  const [needScript, setNeedScript] = useState(false) // hiện hướng dẫn Apps Script
  const [script, setScript] = useState('')
  const [copied, setCopied] = useState(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const d = st.data
  const when = (x?: string) => (x ? new Date(x).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '')
  const fromLabel = (k: string) => `T${Number(k.slice(5))}/${k.slice(0, 4)}`
  const syncText = (s: SheetSync) => s.changed
    ? `Đã lấy dữ liệu: ${s.info ?? ''}.${s.recalculated ? ' Bảng công đã tự tính (ô sửa tay giữ nguyên).' : ' Bấm "Tính công" để ra bảng.'}`
    : 'Sheet không có gì mới so với lần lấy trước.'
  const after = async () => { await st.reload(); onChanged() }
  async function go(kind: 'save' | 'sync' | 'stop' | 'script') {
    setMsg(null); setBusy(kind)
    try {
      if (kind === 'stop') {
        if (!confirm('Ngừng lấy call chi tiết từ Google Sheet?\n\nDữ liệu đã lấy vẫn giữ nguyên; mã Apps Script cũ (nếu có) hết hiệu lực. Muốn lấy lại thì dán link.')) return
        await api(`/api/cham-cong/sheet?month=${month}&year=${year}`, { method: 'DELETE' })
        setScript(''); setNeedScript(false); setMsg({ kind: 'ok', t: 'Đã ngừng lấy từ Google Sheet.' })
      } else if (kind === 'script') {
        const r = await api<{ script: string }>('/api/cham-cong/sheet', { body: { action: 'script', month, year, url } })
        setScript(r.script); setCopied(false); setEditing(false)
      } else {
        const r = await api<{ ok: boolean; code?: string; error?: string; sync?: SheetSync }>('/api/cham-cong/sheet', { body: kind === 'save' ? { month, year, url } : { month, year } })
        if (r.code === 'NOT_SHARED') {
          // Sheet riêng tư → tạo luôn đoạn mã Apps Script (không bắt bấm thêm)
          setNeedScript(true)
          const x = await api<{ script: string }>('/api/cham-cong/sheet', { body: { action: 'script', month, year, url } })
          setScript(x.script); setCopied(false); setEditing(false)
          await after(); return
        }
        if (r.ok && r.sync) { setMsg({ kind: 'ok', t: syncText(r.sync) }); setEditing(false); setUrl('') }
        else setMsg({ kind: 'warn', t: `Đã lưu link nhưng chưa lấy được dữ liệu: ${r.error}` })
      }
      await after()
    } catch (e: any) { setMsg({ kind: 'error', t: e.message }) } finally { setBusy('') }
  }
  /** Chép mã vào bộ nhớ tạm + mở trang tạo dự án Apps Script (cùng 1 lần bấm để trình duyệt không chặn) */
  function copyAndOpen() {
    const fallback = () => { const ta = document.createElement('textarea'); ta.value = script; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove() }
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(script).catch(fallback); else fallback()
    setCopied(true)
    window.open('https://script.google.com/home/projects/create', '_blank', 'noopener')
  }
  // Đang chờ Google gửi lần đầu → tự kiểm tra 8 giây / lần (tối đa 20 phút), nhận được thì báo xong
  const waiting = d?.mode === 'push' && !d.push?.lastAt
  const [sawWaiting, setSawWaiting] = useState(false)
  const reloadSt = st.reload
  useEffect(() => {
    if (!waiting) return
    setSawWaiting(true)
    const t0 = Date.now()
    const iv = setInterval(() => { if (Date.now() - t0 > 20 * 60_000) clearInterval(iv); else reloadSt() }, 8000)
    return () => clearInterval(iv)
  }, [waiting, reloadSt])
  const lastAt = d?.push?.lastAt
  useEffect(() => {
    if (!sawWaiting || !lastAt || !d?.push) return
    setSawWaiting(false); setScript(''); setNeedScript(false)
    setMsg(d.push.lastOk ? { kind: 'ok', t: `✅ Xong! Web đã nhận dữ liệu từ Google Sheet (${d.push.lastMsg}). Từ giờ tự cập nhật mỗi giờ — bạn chỉ việc dùng.` } : { kind: 'warn', t: `Google đã gửi về nhưng có vấn đề: ${d.push.lastMsg}` })
    onChanged()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sawWaiting, lastAt])
  const s = d?.sync, p = d?.push
  const showForm = !approved && !script && (editing || (!!d && !d.mode))
  return (
    <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/50 px-3 py-2.5 text-sm">
      <div className="flex items-center gap-2 flex-wrap">
        <Link2 size={15} className="text-sky-700" />
        <b className="text-brand-ink">Lấy từ Google Sheet</b>
        {d?.mode === 'push' ? <span className="badge-green">Apps Script gửi về</span> : d?.mode === 'link' ? <span className="badge-green">Link công khai</span> : <span className="badge-slate">Chưa cài</span>}
        {p && <span className="text-xs text-slate-500 break-all">{p.sheet}{p.by ? ` · tạo mã bởi ${p.by} ${when(p.at)}` : ''}</span>}
        {d?.link && <span className="text-xs text-slate-500 break-all">{d.link.short}{d.link.own ? (d.link.by ? ` · dán bởi ${d.link.by} ${when(d.link.at)}` : '') : ` · dùng tiếp link của ${fromLabel(d.link.from)}`}</span>}
        <div className="flex-1" />
        {d?.mode && !approved && <>
          {d.mode === 'link' && <button className="btn-primary !px-3 !py-1.5" disabled={!!busy} onClick={() => go('sync')}><RefreshCw size={14} className={busy === 'sync' ? 'animate-spin' : ''} /> {busy === 'sync' ? 'Đang lấy…' : 'Cập nhật ngay'}</button>}
          {d.mode === 'push' && <button className="btn-secondary !px-3 !py-1.5" disabled={!!busy} onClick={() => st.reload()}><RefreshCw size={14} /> Kiểm tra</button>}
          <button className="btn-secondary !px-3 !py-1.5" disabled={!!busy} onClick={() => { setEditing(!editing); setScript(''); setNeedScript(false); setMsg(null) }}>{d.mode === 'push' ? 'Tạo lại mã' : 'Đổi link'}</button>
          <button className="btn-secondary !px-3 !py-1.5" disabled={!!busy} onClick={() => go('stop')}>Ngừng lấy</button>
        </>}
      </div>
      {d?.mode === 'push' && p && (
        <p className={'text-xs mt-1.5 ' + (!p.lastAt ? 'text-amber-700' : p.lastOk ? 'text-slate-600' : 'text-amber-700')}>
          {!p.lastAt ? '⏳ Đang chờ Google gửi dữ liệu lần đầu — làm xong 2 bước bên dưới là web tự báo ✅, không cần bấm gì thêm.'
            : <>{p.lastOk ? '✅' : '⚠️'} Lần nhận gần nhất: {when(p.lastAt)} — {p.lastMsg}</>}
        </p>
      )}
      {s?.at && d?.mode && (d.mode === 'link' || s.fileId != null || !s.ok) && (
        <p className={'text-xs mt-1 ' + (s.ok ? 'text-slate-600' : 'text-amber-700')}>
          {s.ok ? '✅' : '⚠️'} Kỳ T{month}/{year}: {when(s.at)}{s.by ? ` (${s.by})` : ''} — {s.ok ? (s.info ?? '') : s.error}
          {!s.ok && s.info ? <span className="block text-slate-500">Đang dùng dữ liệu lấy được trước đó: {s.info}</span> : null}
        </p>
      )}
      {d?.mode === 'push' && <p className="text-xs text-slate-400 mt-1">Google tự gửi về mỗi giờ ({d.autoFromH}h–{d.autoToH}h) cho tháng này (và tháng trước nếu chưa duyệt). Có dữ liệu mới thì bảng công tự tính — mới có call thì ra bảng sơ bộ, tải thêm file khác để chặt hơn; ô sửa tay giữ nguyên. Muốn gửi ngay: mở script.google.com → dự án → chọn hàm <b>guiNgay</b> → ▶ Chạy.</p>}
      {d?.mode === 'link' && <p className="text-xs text-slate-400 mt-1">Máy tự lấy lại mỗi {d.autoEveryH} giờ ({d.autoFromH}h–{d.autoToH}h) cho tháng này và tháng trước (nếu chưa duyệt). Có dữ liệu mới thì bảng đã tính sẽ tự tính lại; ô sửa tay giữ nguyên.</p>}
      {showForm && (
        <div className="mt-2 space-y-1.5">
          <div className="flex gap-2">
            <input className="input" value={url} placeholder="Dán link Google Sheet (copy trên thanh địa chỉ khi đang mở sheet): https://docs.google.com/spreadsheets/d/…" onChange={e => { setUrl(e.target.value); setNeedScript(false) }} />
            <button className="btn-primary whitespace-nowrap" disabled={!!busy || !url.trim()} onClick={() => go('save')}>{busy === 'save' ? 'Đang thử…' : 'Lưu & lấy dữ liệu'}</button>
          </div>
          {!needScript && <p className="text-xs text-slate-500">Dán link rồi bấm nút: sheet mở cho "bất kỳ ai có đường liên kết" thì web tự lấy luôn; sheet chỉ mở cho một số tài khoản (bạn là Người xem) thì web hướng dẫn cài Apps Script — vài phút, làm 1 lần. <button className="text-brand-accent underline" disabled={!url.trim()} onClick={() => setNeedScript(true)}>Dùng Apps Script luôn</button></p>}
        </div>
      )}
      {(needScript || script) && !approved && (
        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2.5 space-y-2 text-[13px]">
          {!script && <>
            <p><b>Sheet chỉ mở cho một số tài khoản Google</b> nên máy chủ không tự vào đọc được. Cách làm: cài 1 đoạn mã chạy bằng <b>chính tài khoản Google của bạn</b> (quyền xem là đủ) — mã chỉ đọc sheet rồi gửi về web mỗi giờ; sheet vẫn riêng tư.</p>
            <button className="btn-primary" disabled={!!busy || !url.trim()} onClick={() => go('script')}>{busy === 'script' ? 'Đang chuẩn bị…' : 'Chuẩn bị đoạn mã'}</button>
          </>}
          {script && <>
            <p><b>Sheet chỉ mở cho một số tài khoản Google</b> nên máy chủ không tự vào đọc được — web đã chuẩn bị sẵn đoạn mã chạy bằng <b>chính tài khoản Google của bạn</b> (quyền xem là đủ). Chỉ còn 2 bước, làm 1 lần duy nhất:</p>
            <div className="rounded-lg bg-white border border-amber-200 px-3 py-2 space-y-2">
              <p><b>①</b> Bấm nút này. Web <b>tự chép sẵn đoạn mã</b> vào máy (bạn không phải bôi đen hay copy gì) và mở trang Google Apps Script ở tab mới:</p>
              <button className="btn-primary" onClick={copyAndOpen}>{copied ? '✅ Đã chép mã — bấm lại nếu cần mở lại trang' : 'Chép mã & mở Google Apps Script'}</button>
            </div>
            <div className="rounded-lg bg-white border border-amber-200 px-3 py-2 space-y-1">
              <p><b>②</b> Trang Google mở ra có sẵn vài dòng chữ <code className="px-1 bg-slate-100 rounded">function myFunction() {'{ }'}</code>. Bấm chuột vào vùng chữ đó → <kbd className="px-1 border rounded">Ctrl</kbd>+<kbd className="px-1 border rounded">A</kbd> (chọn hết chữ cũ) → <kbd className="px-1 border rounded">Ctrl</kbd>+<kbd className="px-1 border rounded">V</kbd> (dán đoạn mã web vừa chép, đè lên chữ cũ) → <kbd className="px-1 border rounded">Ctrl</kbd>+<kbd className="px-1 border rounded">S</kbd> (lưu) → bấm nút <b>▶ Chạy</b> ở thanh phía trên.</p>
              <p className="pl-5">Google hỏi quyền (chỉ lần đầu): <b>Xem xét các quyền</b> → chọn tài khoản → <b>Nâng cao</b> → <b>Đi tới Dự án không có tiêu đề (không an toàn)</b> → <b>Cho phép</b>. Chữ "không an toàn" hiện với mọi đoạn mã tự cài — đây là mã của chính bạn, chỉ đọc sheet.</p>
            </div>
            <p>Xong 2 bước, quay lại trang này — web tự báo <b>✅ Xong</b> khi nhận được dữ liệu (khoảng 1 phút). Từ đó bạn chỉ việc dùng.</p>
            <details className="text-xs text-slate-500"><summary className="cursor-pointer">Xem đoạn mã / chép tay</summary>
              <textarea ref={taRef} readOnly className="input font-mono !text-[11px] h-28 mt-1" value={script} onFocus={e => e.target.select()} />
              <p className="mt-1">Mã bí mật trong đoạn mã chỉ dùng để gửi dữ liệu về web này; đừng chia sẻ cho người khác. "Tạo lại mã" thì mã cũ hết hiệu lực.</p>
            </details>
          </>}
        </div>
      )}
      {d?.off && !d.mode && <p className="text-xs text-slate-500 mt-1">Đã ngừng lấy từ Google Sheet — dán link để lấy lại.</p>}
      {msg && <div className="mt-2"><Alert kind={msg.kind}>{msg.t}</Alert></div>}
      {st.error && <div className="mt-2"><Alert>{st.error}</Alert></div>}
    </div>
  )
}

// ─── 2. Bảng chấm công: lưới sửa từng ô ───────────────────────────────────

function GridCard({ data, month, year, N, approved, reload, loading, fbDays, acks, jump, onJumpDone }: { data: Data; month: number; year: number; N: number; approved: boolean; reload: () => void; loading: boolean; fbDays: Record<string, Record<number, FbRow[]>>; acks: Record<string, FbRow>; jump: { code: string; day: number } | null; onJumpDone: () => void }) {
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const [filter, setFilter] = useState<string>('all') // all | edited | flag | rg:<nhóm lý do>
  const [brush, setBrush] = useState<{ v?: string; color?: string; reset?: boolean } | null>(null)
  const [cell, setCell] = useState<{ row: GRow; day: number } | null>(null)
  const [emp, setEmp] = useState<GRow | null>(null)
  const [err, setErr] = useState('')
  const groups = useMemo(() => [...new Set(data.grid.map(g => g.group).filter(Boolean))].sort(), [data.grid])
  const hasRg = (d: GDay, k: ReasonGroup) => d.v.includes('Ro') && d.auto.includes('Ro') && cellGroups(d.rg).includes(k)
  const rows = data.grid.filter(g => {
    if (group && g.group !== group) return false
    const s = search.trim().toLowerCase()
    if (s && !g.name.toLowerCase().includes(s) && !g.code.includes(s)) return false
    if (filter === 'edited' && !g.edited.length) return false
    if (filter === 'flag' && !g.days.some(d => d?.flag) && !g.sum.unknown.length) return false
    if (filter.startsWith('rg:') && !g.days.some(d => d && hasRg(d, filter.slice(3) as ReasonGroup))) return false
    return true
  })
  // Nhóm lý do Ro (máy): đếm số buổi + số NV theo nhóm — chỉ ô còn Ro (ô đã sửa hết Ro thì thôi)
  const rgStats = useMemo(() => REASON_GROUPS.map(gr => {
    let buoi = 0
    const emps = new Set<string>()
    for (const g of data.grid) for (const d of g.days) {
      if (!d || !d.v.includes('Ro') || !d.auto.includes('Ro')) continue
      const n = (d.rg?.am === gr.key ? 1 : 0) + (d.rg?.pm === gr.key ? 1 : 0)
      if (n) { buoi += n; emps.add(g.code) }
    }
    return { ...gr, buoi, nv: emps.size }
  }), [data.grid])
  const rgActive = filter.startsWith('rg:') ? (filter.slice(3) as ReasonGroup) : null
  const nEdited = data.grid.reduce((n, g) => n + g.edited.length, 0)
  const nFlag = data.grid.reduce((n, g) => n + g.days.filter(d => d?.flag).length, 0)
  const dow = (d: number) => new Date(year, month - 1, d).getDay()
  useEffect(() => { if (approved) setBrush(null) }, [approved])
  // Bấm ngày trong phản hồi email → mở ô công tương ứng
  useEffect(() => {
    if (!jump) return
    const row = data.grid.find(g => g.code === jump.code)
    if (row?.days[jump.day - 1]) setCell({ row, day: jump.day })
    onJumpDone()
  }, [jump]) // eslint-disable-line react-hooks/exhaustive-deps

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
    <div className="card">
      <CardHead title={<><span className="section-no">2</span>Bảng chấm công T{month}/{year}{data.grid.length ? <span className="ml-2 badge-blue">{data.grid.length} nhân viên</span> : null}</>} onReload={reload} loading={loading}>
        <a className={'btn-secondary !py-2 ' + (!data.grid.length ? 'pointer-events-none opacity-50' : '')} href={`/api/cham-cong/export?month=${month}&year=${year}`}><Download size={15} /> Xuất Excel</a>
        <a className={'btn-secondary !py-2 ' + (!data.grid.length ? 'pointer-events-none opacity-50' : '')} href={`/api/cham-cong/export-calls?month=${month}&year=${year}`}><FileSearch size={15} /> File kiểm tra call</a>
      </CardHead>
      {data.prevSource && <p className="text-xs text-slate-500 mb-2">Phép tồn trước / danh sách NV lấy từ: {data.prevSource}</p>}
      {data.warnings.length > 0 && <Alert kind="warn">{data.warnings.map((w, i) => <div key={i}>{w}</div>)}</Alert>}
      {err && <Alert>{err}</Alert>}
      {!data.grid.length ? <Empty>{loading ? 'Đang tải…' : data.files.length ? 'Bấm "Tính công" để ra bảng.' : 'Tải file đầu vào ở mục 1 trước.'}</Empty> : (<>
        <div className="flex flex-wrap items-center gap-2.5 my-3">
          <div className="relative"><Search size={15} className="absolute left-3 top-3 text-slate-400" /><input className="input !pl-9 w-60" placeholder="Tìm tên hoặc mã nhân viên" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <select className="input w-72" value={group} onChange={e => setGroup(e.target.value)}><option value="">Tất cả nhóm</option>{groups.map(g => <option key={g} value={g}>{g}</option>)}</select>
          <select className="input w-64" value={filter} onChange={e => setFilter(e.target.value as any)}>
            <option value="all">Tất cả nhân viên</option>
            <option value="edited">Có ô đã sửa tay ({nEdited})</option>
            <option value="flag">Cần xem ⚠: hết hạn duyệt, thiếu call, đi học / công tác… ({nFlag})</option>
            {rgStats.some(r => r.buoi) && <optgroup label="Lý do Ro (nhóm)">{rgStats.filter(r => r.buoi).map(r => <option key={r.key} value={'rg:' + r.key}>Lý do: {r.label} ({r.nv} NV · {r.buoi} buổi)</option>)}</optgroup>}
          </select>
        </div>
        {rgStats.some(r => r.buoi) && (
          <div className="flex flex-wrap items-center gap-1.5 mb-3 text-[13px]">
            <span className="font-bold text-brand-ink mr-1">Lý do Ro (số buổi):</span>
            {rgStats.filter(r => r.buoi).map(r => (
              <button key={r.key} title={r.hint + ' — bấm để lọc NV có lý do này'} onClick={() => setFilter(rgActive === r.key ? 'all' : 'rg:' + r.key)}
                className={'px-2.5 py-1 rounded-full border font-semibold ' + (rgActive === r.key ? 'bg-red-600 text-white border-red-600' : 'bg-white border-slate-300 text-slate-700 hover:border-red-400')}>
                {r.label} <span className="tabular-nums">{r.buoi}</span>
              </button>
            ))}
            {rgActive && <button className="ml-1 text-slate-500 underline" onClick={() => setFilter('all')}>bỏ lọc</button>}
          </div>
        )}
        {!approved && (
          <div className="flex flex-wrap items-center gap-1.5 mb-3 text-[13px] bg-[#f5f8fc] border border-slate-200 rounded-2xl px-3 py-2.5">
            <span className="flex items-center gap-1.5 font-bold text-brand-ink mr-1"><Paintbrush size={15} /> Sửa nhanh — chọn ký hiệu rồi bấm vào ô:</span>
            {QUICK.map(s => <button key={s} className={'min-w-[40px] px-2.5 py-1 rounded-lg border font-bold ' + (brush?.v === s && brush.color == null ? 'bg-brand-dark text-white border-brand-dark' : 'bg-white border-slate-300 hover:border-brand-accent ' + symCls(s))} onClick={() => setBrush(brush?.v === s && brush.color == null ? null : { v: s })}>{s}</button>)}
            <span className="mx-1 text-slate-300">|</span>
            {data.colors.map(c => <button key={c.v || 'none'} title={c.label} className={'w-8 h-7 rounded-lg border border-slate-300 ' + (brush?.color === c.v && brush.v == null ? 'ring-2 ring-brand-dark ring-offset-1' : '')} style={{ background: c.v ? '#' + c.v : '#fff' }} onClick={() => setBrush(brush?.color === c.v && brush.v == null ? null : { color: c.v })}>{c.v ? '' : '∅'}</button>)}
            <span className="mx-1 text-slate-300">|</span>
            <button className={'px-2.5 py-1 rounded-lg border border-slate-300 font-semibold flex items-center gap-1 ' + (brush?.reset ? 'bg-brand-dark text-white' : 'bg-white')} onClick={() => setBrush(brush?.reset ? null : { reset: true })}><Eraser size={13} /> Về giá trị máy</button>
            {brush && <button className="ml-auto px-3 py-1 rounded-lg bg-amber-100 text-amber-800 font-semibold" onClick={() => setBrush(null)}>✕ Tắt sửa nhanh</button>}
          </div>
        )}
        <div className="overflow-auto max-h-[72vh] rounded-2xl border border-slate-200">
          <table className="text-[13px] border-separate border-spacing-0">
            <thead className="sticky top-0 z-20">
              <tr>
                <th className="sticky left-0 z-30 px-3 text-left min-w-[230px] border-r">Nhân viên</th>
                {Array.from({ length: N }, (_, i) => i + 1).map(d => (
                  <th key={d} className={'px-1 min-w-[48px] border-r ' + (dow(d) === 0 ? '!bg-th-sun' : dow(d) === 6 ? '!bg-th-sat' : '')}>
                    <div className="text-[14px] leading-none">{d}</div><div className="text-[10px] font-semibold opacity-70 mt-0.5">{WD[dow(d)]}</div>
                  </th>
                ))}
                {['TG', 'P', 'Ro', 'R', 'TS', 'L', 'ONL', 'Tổng', 'Phép T', 'Tồn trước', 'Tồn sau', 'Tình trạng', 'Ghi chú'].map(h => <th key={h} className="px-2.5 !bg-th-sum whitespace-nowrap border-r">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((g, ri) => {
                const zebra = ri % 2 ? 'bg-slate-50' : 'bg-white'
                return (
                  <tr key={g.code} className={g.hidden ? 'opacity-40' : ''}>
                    <td className={'sticky left-0 z-10 px-3 py-1.5 border-b border-r border-slate-200 shadow-[2px_0_4px_rgba(15,42,71,0.06)] ' + zebra}>
                      <button className="text-left font-semibold text-brand-ink hover:text-brand-accent hover:underline whitespace-nowrap" title={`${g.group}${g.position ? ' · ' + g.position : ''} — bấm để sửa phép / tình trạng / ghi chú`} onClick={() => setEmp(g)}>{g.name}</button>
                      <div className="text-[11px] text-slate-400 whitespace-nowrap">{g.code}{g.isManager && <span className="ml-1.5 text-indigo-600 font-semibold">· QL</span>}{g.hidden && <span className="ml-1.5 text-red-600 font-semibold">· ẩn khi xuất</span>}{acks[g.code] && (acks[g.code].kind === 'confirm'
                        ? <span className="ml-1.5 text-emerald-700 font-semibold" title="NV đã xác nhận bảng công qua email">· ✅ đã xác nhận</span>
                        : <span className={'ml-1.5 font-semibold ' + (isOpenFb(acks[g.code]) ? 'text-red-600' : 'text-slate-500')} title="NV không xác nhận bảng công — xem tab Phản hồi ở mục Email">· ❌ không xác nhận{isOpenFb(acks[g.code]) ? '' : ' (đã xử lý)'}</span>)}</div>
                    </td>
                    {Array.from({ length: N }, (_, i) => i + 1).map(d => {
                      const c = g.days[d - 1]
                      if (!c) return <td key={d} className="border-b border-r border-slate-200 bg-slate-200/70" />
                      const bg = c.color ? '#' + c.color : undefined
                      const bad = g.sum.unknown.includes(c.v)
                      const fbs = fbDays[g.code]?.[d]
                      return (
                        <td key={d} onClick={() => clickDay(g, d)} style={{ background: bg, color: c.color === '808080' ? '#fff' : undefined }}
                          title={(fbs ? `📧 NV phản hồi qua email về ngày này (${fbs.length})\n` : '') + (c.note ? `${c.v || '∅'} — lý do:\n${c.note}` : `${c.team ? 'Call team: ' + c.team + '\n' : ''}${c.calls} call tính công`)}
                          className={'relative h-11 text-center px-1 border-b border-r border-slate-200 cursor-pointer whitespace-nowrap hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-brand-accent ' + (bg ? '' : zebra + ' ') + (bad ? 'text-red-600 font-extrabold underline ' : symCls(c.v)) + (rgActive && hasRg(c, rgActive) ? ' outline outline-2 -outline-offset-2 outline-red-500' : '')}>
                          {c.v}
                          {c.edited && <span className="absolute top-0 right-0 w-0 h-0 border-t-[8px] border-l-[8px] border-t-red-500 border-l-transparent" />}
                          {c.flag && <span className="absolute top-0 left-0 w-0 h-0 border-t-[8px] border-r-[8px] border-t-amber-500 border-r-transparent" />}
                          {fbs && <span className="absolute bottom-0.5 left-0.5 w-2 h-2 rounded-full bg-sky-500 ring-1 ring-white" />}
                        </td>
                      )
                    })}
                    {[g.sum.TG, g.sum.P, g.sum.Ro, g.sum.R, g.sum.TS, g.sum.L, g.sum.ONL, g.sum.Tong, g.phepThang, g.phepTonTruoc, g.phepTonSau].map((n, i) => (
                      <td key={i} className={'px-2.5 border-b border-r border-slate-200 text-right tabular-nums ' + (i === 7 ? 'bg-brand-soft font-extrabold text-brand-ink ' : i === 0 ? 'font-bold text-brand-ink ' + zebra : i === 2 && n ? 'text-red-600 font-bold ' + zebra : i === 10 ? (n < 0 ? 'text-red-600 font-bold ' : 'font-bold ') + zebra : zebra)}>{n ? fmt(n) : ''}</td>
                    ))}
                    <td className={'px-2.5 border-b border-r border-slate-200 whitespace-nowrap ' + zebra}><span className={/chinh thuc|chính thức/i.test(g.status) ? 'badge-green' : /thai/i.test(g.status) ? 'badge-red' : 'badge-amber'}>{g.status}</span></td>
                    <td className={'px-2.5 border-b border-r border-slate-200 min-w-[240px] max-w-[380px] truncate text-slate-600 ' + zebra} title={g.note}>{g.sum.unknown.length ? <span className="text-red-600 font-semibold">Ký hiệu lạ: {g.sum.unknown.join(', ')} · </span> : null}{g.note}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3 text-[12.5px]">
          <span className="chip !py-1" style={{ background: '#FBE5D6' }}>Họp nhóm sáng</span>
          <span className="chip !py-1" style={{ background: '#DEEBF7' }}>Họp nhóm chiều</span>
          <span className="chip !py-1" style={{ background: '#FFF2CC' }}>Họp cả ngày</span>
          <span className="chip !py-1 !text-white" style={{ background: '#808080' }}>Chưa vào làm / đã nghỉ</span>
          <span className="chip !py-1"><span className="w-0 h-0 border-t-[8px] border-l-[8px] border-t-red-500 border-l-transparent" /> Ô đã sửa tay</span>
          <span className="chip !py-1"><span className="w-0 h-0 border-t-[8px] border-r-[8px] border-t-amber-500 border-r-transparent" /> Có call &quot;hết hạn duyệt / duyệt chậm&quot; chưa tính</span>
          <span className="chip !py-1"><span className="w-2 h-2 rounded-full bg-sky-500" /> NV phản hồi email về ngày này (chưa xử lý)</span>
        </div>
        <p className="text-xs text-slate-500 mt-2">Rê chuột vào ô Ro / x/Ro / Ro/x để xem lý do — dòng đầu là nhóm lý do (Không có call · Sai giờ check · Call không được tính · Nghỉ · Khác), bên dưới là chi tiết. Khi xuất Excel lý do nằm trong comment của ô và sheet &quot;Lý do&quot; (lọc được theo nhóm). Bấm ô để xem call trong ngày và sửa. Mọi thay đổi lưu ngay; tính lại vẫn giữ ô đã sửa.</p>
      </>)}
      {cell && <CellModal data={data} month={month} year={year} row={cell.row} day={cell.day} approved={approved} fbs={fbDays[cell.row.code]?.[cell.day]} onClose={() => setCell(null)} onSave={async (ch, reason) => { await save(cell.row.code, ch, reason); setCell(null) }} />}
      {emp && <EmpModal row={emp} approved={approved} onClose={() => setEmp(null)} onSave={async (ch, reason) => { await save(emp.code, ch, reason); setEmp(null) }} />}
    </div>
  )
}

function CellModal({ data, month, year, row, day, approved, fbs, onClose, onSave }: { data: Data; month: number; year: number; row: GRow; day: number; approved: boolean; fbs?: FbRow[]; onClose: () => void; onSave: (ch: { field: string; value: string | null }[], reason?: string) => Promise<void> }) {
  const c = row.days[day - 1]!
  const [info, setInfo] = useState<any>(null)
  const [err, setErr] = useState('')
  const [v, setV] = useState(c.v)
  const [color, setColor] = useState(c.color)
  const [reason, setReason] = useState(c.reason ?? (fbs?.length ? `Theo phản hồi email của NV (${new Date(fbs[0].receivedAt).toLocaleDateString('vi-VN')})` : ''))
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
          {fbs?.map(f => (
            <div key={f.id} className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-2.5">
              <p className="font-bold text-sky-900 mb-1">📧 Nhân viên phản hồi qua email · {new Date(f.receivedAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}{f.reasons.length ? ` · ${f.reasons.join(', ')}` : ''}</p>
              <p className="whitespace-pre-wrap text-slate-700 max-h-40 overflow-auto">{f.text}</p>
              <p className="text-xs text-slate-500 mt-1">Sửa ô xong thì chuyển trạng thái phản hồi ở mục &quot;Email &amp; phản hồi nhân viên&quot;.</p>
            </div>
          ))}
          <div className="flex gap-3 flex-wrap">
            <div className="rounded-2xl bg-brand-soft px-4 py-2.5"><p className="label !mb-0">Máy tính</p><p className={'text-xl ' + symCls(c.auto)}>{c.auto || '∅'}</p></div>
            <div className="rounded-2xl bg-brand-soft px-4 py-2.5"><p className="label !mb-0">Call team</p><p className={'text-xl ' + symCls(c.team ?? '')}>{c.team ?? '—'}</p></div>
            <div className="rounded-2xl bg-brand-soft px-4 py-2.5"><p className="label !mb-0">Call tính công</p><p className="text-xl font-bold text-brand-ink">{c.calls}</p></div>
            {c.edited && <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5"><p className="label !mb-0 !text-red-600">Đang dùng (sửa tay)</p><p className={'text-xl ' + symCls(c.v)}>{c.v || '∅'}</p></div>}
          </div>
          <div>
            <p className="font-bold text-brand-ink mb-1">Vì sao máy ra kết quả này</p>
            {err && <Alert>{err}</Alert>}
            {info?.cell?.v?.includes('Ro') && reasonLine(info.cell.rg, info.cell.v) && <p className="mb-1.5 inline-block rounded-lg bg-red-50 border border-red-200 px-2.5 py-1 font-semibold text-red-700">{reasonLine(info.cell.rg, info.cell.v)}</p>}
            <ul className="list-disc pl-5 space-y-0.5 text-slate-700">{(info?.cell?.why ?? []).map((w: string, i: number) => <li key={i} className={w.startsWith('⚠') ? 'text-amber-700 font-medium' : ''}>{w}</li>)}</ul>
          </div>
          {!approved ? (
            <div className="border border-slate-200 rounded-2xl p-4 space-y-2.5 bg-[#f5f8fc]">
              <p className="font-bold text-brand-ink">Sửa ô này</p>
              <div className="flex flex-wrap gap-1">
                {data.symbols.filter(s => (wd === 6) === s.endsWith('/2') || ['L', 'TS'].includes(s)).map(s => <button key={s} className={'min-w-[42px] px-2.5 py-1 rounded-lg border text-[13px] font-bold ' + (v === s ? 'bg-brand-dark text-white border-brand-dark' : 'bg-white border-slate-300 ' + symCls(s))} onClick={() => setV(s)}>{s}</button>)}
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
          <p className="font-bold text-brand-ink mb-1">Call trong ngày ({info?.calls?.length ?? 0})</p>
          <div className="max-h-[55vh] overflow-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0"><tr><th className="px-3 text-left">Giờ</th><th className="px-3 text-left">Nơi check</th><th className="px-3">Loại call</th><th className="px-3 text-left">Duyệt</th><th className="px-2" title="Sáng ≤ giờ quy định, chiều trong khung giờ">Giờ check</th><th className="px-2">Tính</th></tr></thead>
              <tbody>
                {(info?.calls ?? []).map((k: any[], i: number) => (
                  <tr key={i} className={'border-t ' + (!/đã duyệt/i.test(k[3]) ? 'bg-amber-50' : '')} title={k[7] || undefined}>
                    <td className="px-3 py-1.5 font-bold tabular-nums">{k[0]}</td><td className="px-3">{k[1]}</td>
                    <td className="px-3 text-center whitespace-nowrap"><span className={k[2] === 'BO' || /chưa rõ/.test(k[4] ?? '') ? 'badge-red' : k[2] === 'KH' ? 'badge-blue' : 'badge-slate'}>{k[4] ?? (({ KH: 'KH', VP: 'VP', NR: 'Nhà riêng', BO: 'Không tính' } as any)[k[2]] ?? k[2])}</span></td>
                    <td className={'px-3 ' + (!/đã duyệt/i.test(k[3]) ? 'text-amber-700 font-semibold' : 'text-emerald-700')}>{k[3]}</td>
                    <td className="px-2 text-center">{k.length >= 8 ? (k[5] ? <span className="text-emerald-700 font-semibold">Đạt</span> : <span className="text-slate-400">Không đạt</span>) : ''}</td>
                    <td className="px-2 text-center">{k.length >= 8 ? (k[6] ? '✓' : <span className="text-red-500" title={k[7]}>✗</span>) : ''}</td>
                  </tr>
                ))}
                {info && !info.calls?.length && <tr><td colSpan={6} className="text-center text-slate-400 py-4">Không có call</td></tr>}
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
  { k: 'minCallsSpecial', label: 'Số call ngày họp nhóm / đào tạo / giao ban', type: 'num', hint: 'Ngày này vẫn xét giờ check như thường' },
  { k: 'amLatest', label: 'Sáng: check trước', type: 'time' },
  { k: 'pmFrom', label: 'Chiều: check từ', type: 'time' },
  { k: 'pmTo', label: 'Chiều: check đến', type: 'time' },
  { k: 'roleplayCalls', label: '1 roleplay = số call', type: 'num' },
  { k: 'countExpired', label: 'Tự tính call "Hết hạn duyệt" / "Duyệt chậm-Hủy"', type: 'bool', hint: 'Mặc định KHÔNG — chỉ tính call Đã duyệt / Đã đánh giá; ca QL duyệt ngoài thì sửa tay từng ô' },
  { k: 'holidays', label: 'Ngày lễ thêm trong tháng (Tết, Giỗ Tổ, nghỉ bù…)', type: 'list', hint: 'Ghi số ngày, cách nhau dấu phẩy. VD Tết: 16, 17, 18, 19, 20. Lễ cố định 1/1, 30/4, 1/5, 2/9, 24/11 và ngày lễ trong file call team máy tự có, không cần ghi.' },
]

function RulesCard({ data, month, year, approved, reload, loading, rc }: { data: Data; month: number; year: number; approved: boolean; reload: () => void; loading: boolean; rc: { data: RcRow[]; reload: () => void } }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState<Rules>({})
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; t: string } | null>(null)
  useEffect(() => { setF(Object.fromEntries(Object.entries(data.rules).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v]))) }, [data.rules])
  async function save(reset = false) {
    setMsg(null)
    try {
      const r = await api<{ recalculated: boolean }>('/api/cham-cong', { method: 'PUT', body: { month, year, rules: reset ? {} : f } })
      setMsg({ kind: 'ok', t: r.recalculated ? 'Đã lưu quy tắc và tự tính lại tháng này (ô sửa tay giữ nguyên).' : 'Đã lưu quy tắc của tháng này — khi tải file và tính công sẽ áp dụng.' }); reload()
    } catch (e: any) { setMsg({ kind: 'error', t: e.message }) }
  }
  return (
    <div className="card">
      <CardHead title={<button className="flex items-center" onClick={() => setOpen(!open)}><span className="section-no">3</span><Settings2 size={16} className="mr-1.5" /> Quy tắc tính công T{month}/{year} <span className="ml-2 text-slate-400">{open ? '▾' : '▸ bấm để mở'}</span></button>} onReload={reload} loading={loading} />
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
          <p className="text-xs text-slate-500">Giải thích đầy đủ cách máy chấm: xem mục <b>Hướng dẫn chấm công</b> ở đầu trang.</p>
          <RuleChangesBox rows={rc.data} grid={data.grid} reload={() => { rc.reload(); reload() }} />
        </div>
      )}
    </div>
  )
}

// Quy tắc bổ sung có ngày bắt đầu hiệu lực — dùng chung mọi tháng (quy tắc cũ đang dùng giữ nguyên).
// Thêm / xóa → máy tự tính lại các tháng chịu ảnh hưởng.
function RuleChangesBox({ rows, grid, reload }: { rows: RcRow[]; grid: GRow[]; reload: () => void }) {
  const blank = { fromDate: '', key: 'amLatest', value: '', note: '', scopeT: 'all' as ScopeType, scopeV: '' }
  const [f, setF] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error' | 'warn'; t: string } | null>(null)
  const def = RULE_CHANGE_KEYS.find(k => k.key === f.key)!
  const groups = useMemo(() => [...new Set(grid.map(g => g.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')), [grid])
  const provinces = useMemo(() => [...new Set(grid.map(g => g.province ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')), [grid])
  const scopeDef = SCOPE_TYPES.find(x => x.t === f.scopeT)!
  async function add() {
    setMsg(null)
    setBusy(true)
    try {
      const r = await api<{ recalc: Recalc }>('/api/cham-cong/rules', { body: { fromDate: f.fromDate, key: f.key, value: def.kind === 'bool' ? f.value || 'true' : f.value, note: f.note, scope: makeScope(f.scopeT, f.scopeV) ?? '' } })
      setF({ ...blank, key: f.key })
      setMsg(f.key === 'note'
        ? { kind: 'warn', t: 'Đã ghi lại. Loại quy tắc này máy chưa tự hiểu được — nhắn nội dung cho người lập trình để thêm vào máy (sau đó sẽ tự áp dụng). Trong lúc chờ, ô bị ảnh hưởng thì sửa tay.' }
        : { kind: 'ok', t: 'Đã thêm quy tắc. ' + recalcText(r.recalc) })
      reload()
    } catch (e: any) { setMsg({ kind: 'error', t: e.message }) } finally { setBusy(false) }
  }
  async function del(r: RcRow) {
    if (!confirm(`Xóa quy tắc: ${describeChange(toChange(r))}?`)) return
    setBusy(true)
    try {
      const x = await api<{ recalc: Recalc }>(`/api/cham-cong/rules?id=${r.id}`, { method: 'DELETE' })
      setMsg({ kind: 'ok', t: 'Đã xóa quy tắc. ' + (r.key === 'note' ? '' : recalcText(x.recalc)) })
      reload()
    } catch (e: any) { setMsg({ kind: 'error', t: e.message }) } finally { setBusy(false) }
  }
  return (
    <div className="border-t pt-3 mt-2">
      <p className="font-semibold text-brand-ink">Quy tắc bổ sung có ngày hiệu lực</p>
      <p className="text-xs text-slate-500 mb-2">Khi có quy tắc mới / thay đổi: chọn ngày bắt đầu hiệu lực, loại quy tắc, áp dụng cho ai. Máy áp dụng từ ngày đó về sau cho mọi tháng và <b>tự tính lại ngay</b> các tháng chưa duyệt (ô đã sửa tay giữ nguyên). Quy tắc đang dùng từ trước giữ nguyên.</p>
      <table className="w-full text-sm mb-3">
        <thead className="text-left text-xs text-slate-500"><tr><th className="py-1">Từ ngày</th><th>Quy tắc</th><th>Giá trị</th><th>Áp dụng cho</th><th>Ghi chú</th><th>Người thêm</th><th /></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id} className="border-t align-top">
              <td className="py-1.5 font-medium whitespace-nowrap">{r.fromDate.split('-').reverse().join('/')}</td>
              <td>{RULE_CHANGE_KEYS.find(k => k.key === r.key)?.label ?? r.key}{r.key === 'note' && <span className="badge-amber ml-1">máy chưa áp dụng</span>}</td>
              <td>{r.key === 'note' ? '' : valueLabel(r)}</td>
              <td className="text-xs">{scopeLabel(r.scope)}</td>
              <td className="text-slate-600">{r.note}</td>
              <td className="text-xs text-slate-400">{r.createdBy} · {new Date(r.createdAt).toLocaleDateString('vi-VN')}</td>
              <td className="text-right"><button className="text-red-500 hover:text-red-700" title="Xóa" disabled={busy} onClick={() => del(r)}><Trash2 size={14} /></button></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={7} className="py-2 text-slate-400">Chưa có quy tắc bổ sung.</td></tr>}
        </tbody>
      </table>
      <div className="grid md:grid-cols-12 gap-2 items-end">
        <label className="md:col-span-2"><span className="label">Ngày bắt đầu hiệu lực</span><input className="input" type="date" value={f.fromDate} onChange={e => setF({ ...f, fromDate: e.target.value })} /></label>
        <label className="md:col-span-4"><span className="label">Quy tắc</span>
          <select className="input" value={f.key} onChange={e => setF({ ...f, key: e.target.value, value: '' })}>{RULE_CHANGE_KEYS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
        </label>
        <label className="md:col-span-2"><span className="label">{def.kind === 'days' ? 'Số ngày liền' : 'Giá trị mới'}</span>
          {def.kind === 'bool'
            ? <select className="input" value={f.value || 'true'} onChange={e => setF({ ...f, value: e.target.value })}><option value="true">Có</option><option value="false">Không</option></select>
            : <input className="input" disabled={def.kind === 'text'} type={def.kind === 'time' ? 'time' : def.kind === 'text' ? 'text' : 'number'} value={f.value} placeholder={def.kind === 'days' ? '1' : ''} onChange={e => setF({ ...f, value: e.target.value })} />}
        </label>
        <label className="md:col-span-4"><span className="label">Áp dụng cho</span>
          <span className="flex gap-2">
            <select className="input !w-auto" value={f.scopeT} onChange={e => setF({ ...f, scopeT: e.target.value as ScopeType, scopeV: '' })}>{SCOPE_TYPES.map(x => <option key={x.t} value={x.t}>{x.label}</option>)}</select>
            {f.scopeT !== 'all' && <input className="input" value={f.scopeV} placeholder={scopeDef.placeholder} list={f.scopeT === 'group' ? 'cc-groups' : f.scopeT === 'province' ? 'cc-provinces' : undefined} onChange={e => setF({ ...f, scopeV: e.target.value })} />}
          </span>
          <datalist id="cc-groups">{groups.map(g => <option key={g} value={g} />)}</datalist>
          <datalist id="cc-provinces">{provinces.map(p => <option key={p} value={p} />)}</datalist>
        </label>
        <label className="md:col-span-10"><span className="label">Ghi chú{def.kind === 'text' ? ' (nội dung quy tắc) *' : ''}</span><input className="input" value={f.note} placeholder={def.kind === 'days' ? (f.key === 'holiday' ? 'VD: Tết Nguyên đán' : 'VD: Đào tạo sản phẩm mới') : def.kind === 'text' ? 'VD: Từ ngày này họp nhóm online được tính như họp tại VP' : 'Lý do / văn bản'} onChange={e => setF({ ...f, note: e.target.value })} /></label>
        <button className="btn-primary md:col-span-2 justify-center" disabled={busy || (f.scopeT !== 'all' && !f.scopeV.trim())} onClick={add}><Plus size={15} /> {busy ? 'Đang tính lại…' : 'Thêm'}</button>
      </div>
      <p className="text-xs text-slate-400 mt-1">{def.hint}</p>
      {msg && <div className="mt-2"><Alert kind={msg.kind}>{msg.t}</Alert></div>}
    </div>
  )
}
