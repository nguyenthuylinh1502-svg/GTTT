'use client'
// Email chấm công: phản hồi của NV (tự đọc từ Gmail) · gửi bảng công cá nhân · danh bạ email · cài đặt Gmail (admin)
import { useEffect, useMemo, useState } from 'react'
import { Mail, Send, RefreshCw, Settings2, Eye, Upload, ShieldCheck } from 'lucide-react'
import { api, useApi, CardHead, Alert, Empty, Modal } from '@/components/ui'

export type FbDay = { d: number; s?: 'AM' | 'PM' }
export type FbRow = {
  id: number; periodId: number | null; code: string | null; fromEmail: string; fromName: string | null; subject: string; text: string
  receivedAt: string; days: FbDay[]; reasons: string[]; status: string; adminNote: string | null; handledBy: string | null; thisPeriod: boolean
  kind: 'confirm' | 'reject' | 'reply'; deadline: string | null; late: boolean; beforeResend: boolean
}
type MailCfg = { address: string; senderName: string; hasPassword: boolean; enabled: boolean; state: { lastCheck?: string; lastError?: string | null; lastAdded?: number } }
type Contact = { code: string; name: string | null; email: string; source: string }
type Log = { code: string; email: string; sentAt: string; sentBy: string | null; deadline: string | null }
type Emp = { code: string; name: string; group: string; hidden: boolean; days: ({ v: string } | null)[] }
type Msg = { kind: 'ok' | 'error' | 'warn'; text: React.ReactNode } | null

export const FB_STATUS: Record<string, [string, string]> = {
  new: ['Mới', 'badge-amber'], doing: ['Đang xử lý', 'badge-blue'], done: ['Đã sửa công', 'badge-green'], nochange: ['Giữ nguyên', 'badge-slate'],
}
export const isOpenFb = (f: FbRow) => f.status === 'new' || f.status === 'doing'
export const FB_KIND: Record<string, [string, string]> = {
  confirm: ['✅ Xác nhận đúng', 'badge-green'], reject: ['❌ Không xác nhận', 'badge-red'], reply: ['💬 Trả lời khác', 'badge-slate'],
}
/** Câu trả lời của NV cho lần gửi gần nhất: ưu tiên xác nhận / không xác nhận mới nhất (fb đã xếp mới → cũ) */
export function ackOf(fb: FbRow[], code: string): FbRow | undefined {
  const mine = fb.filter(f => f.thisPeriod && f.code === code && !f.beforeResend)
  return mine.find(f => f.kind !== 'reply') ?? mine[0]
}
const THU = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
/** "17:00 T6 18/12" */
const fmtDl = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${THU[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
const CFG0: MailCfg = { address: '', senderName: '', hasPassword: false, enabled: false, state: {} }
const when = (d?: string | null) => (d ? new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '')
const dd = (n: number) => String(n).padStart(2, '0')
const daysText = (ds: FbDay[]) => ds.map(x => `${x.d}${x.s === 'AM' ? ' sáng' : x.s === 'PM' ? ' chiều' : ''}`).join(', ')
function parseDays(s: string): FbDay[] {
  return s.split(/[,;]+/).map(p => p.trim().toLowerCase()).filter(Boolean).flatMap(p => {
    const m = /^(\d{1,2})\s*(s|sáng|sang|c|chiều|chieu)?$/.exec(p)
    if (!m) return []
    const s = m[2] ? (m[2].startsWith('s') ? 'AM' : 'PM') : undefined
    return [{ d: Number(m[1]), ...(s ? { s } : {}) } as FbDay]
  })
}
function addDaysFrom(base: Date, n: number) {
  const d = new Date(base); d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}`
}
const addDays = (n: number) => addDaysFrom(new Date(), n)

export default function MailCard({ month, year, grid, fb, onOpenCell }: { month: number; year: number; grid: Emp[]; fb: { data: FbRow[]; reload: () => void; loading: boolean }; onOpenCell: (code: string, day: number) => void }) {
  const [tab, setTab] = useState<'fb' | 'send' | 'contacts'>('fb')
  const cfg = useApi<MailCfg>('/api/cham-cong/mail/settings', CFG0)
  const me = useApi<{ isAdmin: boolean } | null>('/api/auth/me', null)
  const contacts = useApi<Contact[]>('/api/cham-cong/contacts', [])
  const [showCfg, setShowCfg] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const [busy, setBusy] = useState('')
  const isAdmin = !!me.data?.isAdmin
  const nOpen = fb.data.filter(isOpenFb).length
  const st = cfg.data.state

  async function checkNow() {
    setBusy('check'); setMsg(null)
    try {
      const r = await api<{ checked: number; added: number }>('/api/cham-cong/feedback', { method: 'POST' })
      setMsg({ kind: 'ok', text: `Đã xem ${r.checked} thư mới trong hộp thư — ${r.added ? `${r.added} phản hồi mới của nhân viên` : 'không có phản hồi mới'}.` })
      fb.reload(); cfg.reload()
    } catch (e: any) { setMsg({ kind: 'error', text: e.message }); cfg.reload() } finally { setBusy('') }
  }

  const status = !cfg.data.address || !cfg.data.hasPassword
    ? <span className="badge-amber">Chưa kết nối Gmail{isAdmin ? ' — bấm "Cài đặt email"' : ' — nhờ admin cài đặt'}</span>
    : <span className="text-xs text-slate-500">
        <span className="badge-green mr-1.5">Đã kết nối</span>{cfg.data.address}
        {' · '}{cfg.data.enabled ? 'tự đọc hộp thư 5 phút/lần' : 'chưa bật tự đọc hộp thư'}
        {st.lastCheck ? ` · lần đọc cuối ${when(st.lastCheck)}` : ''}
        {st.lastError ? <span className="text-red-600 font-semibold"> · lỗi: {st.lastError}</span> : null}
      </span>

  return (
    <div className="card">
      <CardHead title={<><span className="section-no"><Mail size={15} /></span>Email &amp; phản hồi nhân viên{nOpen ? <span className="ml-2 badge-amber">{nOpen} chưa xử lý</span> : null}</>} onReload={() => { fb.reload(); cfg.reload(); contacts.reload() }} loading={fb.loading}>
        {cfg.data.hasPassword && <button className="btn-secondary !py-2" disabled={!!busy} onClick={checkNow}><RefreshCw size={15} className={busy === 'check' ? 'animate-spin' : ''} /> Kiểm tra hộp thư ngay</button>}
        {isAdmin && <button className="btn-secondary !py-2" onClick={() => setShowCfg(true)}><Settings2 size={15} /> Cài đặt email</button>}
      </CardHead>
      <div className="mb-3">{status}</div>
      <div className="flex gap-1.5 mb-3 border-b border-slate-200">
        {([['fb', `Phản hồi (${fb.data.length})`], ['send', 'Gửi bảng công cho NV'], ['contacts', `Danh bạ email (${contacts.data.length})`]] as const).map(([k, l]) => (
          <button key={k} className={'px-3.5 py-2 -mb-px border-b-2 font-semibold text-sm ' + (tab === k ? 'border-brand-dark text-brand-ink' : 'border-transparent text-slate-500 hover:text-brand-ink')} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {tab === 'fb' && <FeedbackTab month={month} year={year} grid={grid} fb={fb} onOpenCell={onOpenCell} />}
      {tab === 'send' && <SendTab month={month} year={year} grid={grid} cfg={cfg.data} contacts={contacts.data} fb={fb.data} setMsg={setMsg} />}
      {tab === 'contacts' && <ContactsTab grid={grid} contacts={contacts} setMsg={setMsg} />}
      {showCfg && <SettingsModal cfg={cfg.data} onClose={() => setShowCfg(false)} onSaved={() => cfg.reload()} onConnected={checkNow} />}
    </div>
  )
}

// ─── Phản hồi ────────────────────────────────────────────────────────────────

function FeedbackTab({ month, year, grid, fb, onOpenCell }: { month: number; year: number; grid: Emp[]; fb: { data: FbRow[]; reload: () => void }; onOpenCell: (code: string, day: number) => void }) {
  const [filter, setFilter] = useState<'open' | 'confirm' | 'done' | 'all'>('open')
  const inF = (f: FbRow, k: typeof filter) => k === 'all' || (k === 'open' ? isOpenFb(f) : k === 'confirm' ? f.kind === 'confirm' : !isOpenFb(f) && f.kind !== 'confirm')
  const rows = fb.data.filter(f => inF(f, filter))
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <select className="input w-56" value={filter} onChange={e => setFilter(e.target.value as any)}>
          <option value="open">Cần xử lý ({fb.data.filter(f => inF(f, 'open')).length})</option>
          <option value="confirm">NV xác nhận đúng ({fb.data.filter(f => inF(f, 'confirm')).length})</option>
          <option value="done">Đã xử lý ({fb.data.filter(f => inF(f, 'done')).length})</option>
          <option value="all">Tất cả ({fb.data.length})</option>
        </select>
        <span className="text-xs text-slate-500">Máy tự đọc thư nhân viên trả lời bảng công: <b>✅ xác nhận đúng</b> (không cần làm gì) hoặc <b>❌ không xác nhận</b> kèm <b>ngày + lý do</b>. Bấm vào ngày để mở ô công và sửa; xong thì chọn trạng thái. Máy hiểu sai loại thì đổi ở ô loại.</span>
      </div>
      {!rows.length ? <Empty>{fb.data.length ? 'Không có phản hồi ở mục này.' : 'Chưa có phản hồi nào trong tháng này.'}</Empty> : (
        <div className="space-y-2.5">{rows.map(f => <FeedbackItem key={f.id} f={f} month={month} year={year} grid={grid} reload={fb.reload} onOpenCell={onOpenCell} />)}</div>
      )}
    </div>
  )
}

function FeedbackItem({ f, month, year, grid, reload, onOpenCell }: { f: FbRow; month: number; year: number; grid: Emp[]; reload: () => void; onOpenCell: (code: string, day: number) => void }) {
  const [open, setOpen] = useState(false)
  const [editDays, setEditDays] = useState<string | null>(null)
  const [note, setNote] = useState(f.adminNote ?? '')
  const [err, setErr] = useState('')
  const row = grid.find(g => g.code === f.code)
  const patch = async (body: any) => { setErr(''); try { await api(`/api/cham-cong/feedback/${f.id}`, { method: 'PATCH', body }); reload() } catch (e: any) { setErr(e.message) } }
  const lines = f.text.split('\n')
  return (
    <div className={'rounded-2xl border px-4 py-3 ' + (isOpenFb(f) ? 'border-amber-200 bg-amber-50/40' : f.kind === 'confirm' ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200 bg-white')}>
      <div className="flex flex-wrap items-center gap-2">
        <select className={'!py-0.5 !px-2 rounded-lg text-[13px] font-bold border cursor-pointer ' + (f.kind === 'confirm' ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : f.kind === 'reject' ? 'bg-red-50 border-red-300 text-red-700' : 'bg-slate-50 border-slate-300 text-slate-700')} value={f.kind} onChange={e => patch({ kind: e.target.value })} title="Loại phản hồi — đổi nếu máy hiểu sai">
          {Object.entries(FB_KIND).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {f.kind !== 'confirm' && <span className={FB_STATUS[f.status]?.[1] ?? 'badge-slate'}>{FB_STATUS[f.status]?.[0] ?? f.status}</span>}
        {row ? <b className="text-brand-ink">{row.name}</b> : f.code ? <b className="text-brand-ink">{f.code}</b> : <span className="badge-red">Chưa rõ nhân viên</span>}
        {f.code && <span className="text-xs text-slate-400">{f.code}</span>}
        <span className="text-xs text-slate-500">· {f.fromName ? `${f.fromName} ` : ''}&lt;{f.fromEmail}&gt; · {when(f.receivedAt)}</span>
        {!f.thisPeriod && <span className="badge-amber">Chưa rõ kỳ</span>}
        {f.late && f.deadline && <span className="badge-red" title={`Hạn phản hồi: ${fmtDl(new Date(f.deadline))}`}>Trễ hạn</span>}
        {f.beforeResend && <span className="badge-slate" title="Thư này trả lời trước lần gửi bảng công gần nhất — không tính là câu trả lời mới nhất">Trước lần gửi lại</span>}
        <div className="flex-1" />
        {f.kind !== 'confirm' && <select className="input !py-1 w-40 text-sm" value={f.status} onChange={e => patch({ status: e.target.value })}>
          {Object.entries(FB_STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>}
      </div>
      <div className="text-xs text-slate-500 mt-1 truncate" title={f.subject}>{f.subject}</div>
      {(f.kind !== 'confirm' || f.days.length > 0) && <div className="flex flex-wrap items-center gap-1.5 mt-2">
        <span className="text-xs font-semibold text-slate-600">Ngày nhắc tới:</span>
        {editDays === null ? (<>
          {f.days.length ? f.days.map(x => {
            const c = row?.days[x.d - 1]
            const can = !!(f.thisPeriod && row && c)
            return (
              <button key={x.d} disabled={!can} onClick={() => can && onOpenCell(f.code!, x.d)} title={can ? 'Mở ô công ngày này để xem call và sửa' : 'Không mở được (chưa rõ NV / kỳ khác)'}
                className={'px-2 py-0.5 rounded-lg border text-[13px] font-semibold ' + (can ? 'bg-white border-sky-300 text-sky-800 hover:bg-sky-50' : 'bg-slate-50 border-slate-200 text-slate-500')}>
                {dd(x.d)}/{dd(month)}{x.s === 'AM' ? ' sáng' : x.s === 'PM' ? ' chiều' : ''}{c ? <span className="ml-1 text-slate-500">· {c.v || '∅'}</span> : null}
              </button>
            )
          }) : <span className="text-xs text-slate-400">máy không thấy ngày cụ thể</span>}
          <button className="text-xs text-brand-link hover:underline ml-1" onClick={() => setEditDays(daysText(f.days))}>sửa ngày</button>
        </>) : (<>
          <input className="input !py-1 w-64 text-sm" value={editDays} onChange={e => setEditDays(e.target.value)} placeholder="VD: 5, 6 sáng, 12 chiều" autoFocus />
          <button className="btn-primary !py-1 !px-3 text-sm" onClick={async () => { await patch({ days: parseDays(editDays) }); setEditDays(null) }}>Lưu</button>
          <button className="btn-secondary !py-1 !px-3 text-sm" onClick={() => setEditDays(null)}>Hủy</button>
        </>)}
        {f.reasons.map(r => <span key={r} className="badge-slate">{r}</span>)}
      </div>}
      <div className="mt-2 text-[13px] text-slate-700 whitespace-pre-wrap bg-white/70 rounded-xl border border-slate-100 px-3 py-2">
        {open || lines.length <= 4 ? f.text : lines.slice(0, 4).join('\n') + ' …'}
        {lines.length > 4 && <button className="block text-xs text-brand-link hover:underline mt-1" onClick={() => setOpen(!open)}>{open ? 'Thu gọn' : 'Xem đầy đủ'}</button>}
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-2">
        {!f.code && <select className="input !py-1 w-64 text-sm" value="" onChange={e => e.target.value && patch({ code: e.target.value })}><option value="">Gán cho nhân viên…</option>{grid.map(g => <option key={g.code} value={g.code}>{g.code} · {g.name}</option>)}</select>}
        {!f.thisPeriod && <button className="btn-secondary !py-1 !px-3 text-sm" onClick={() => patch({ month, year })}>Gán vào kỳ T{month}/{year}</button>}
        <input className="input !py-1 flex-1 min-w-[240px] text-sm" value={note} onChange={e => setNote(e.target.value)} onBlur={() => note !== (f.adminNote ?? '') && patch({ adminNote: note })} placeholder="Ghi chú xử lý (VD: đã sửa ngày 5 thành x, QL xác nhận)" />
        {f.handledBy && <span className="text-xs text-slate-400">Xử lý: {f.handledBy}</span>}
      </div>
      {err && <Alert>{err}</Alert>}
    </div>
  )
}

// ─── Gửi bảng công ───────────────────────────────────────────────────────────

type Ack = { label: string; cls: string; tip?: string; waiting: boolean }

function SendTab({ month, year, grid, cfg, contacts, fb, setMsg }: { month: number; year: number; grid: Emp[]; cfg: MailCfg; contacts: Contact[]; fb: FbRow[]; setMsg: (m: Msg) => void }) {
  const logs = useApi<Log[]>(`/api/cham-cong/mail/send?month=${month}&year=${year}`, [])
  // Hạn phản hồi & chốt: admin tự chọn ngày + giờ (không đặt sẵn). Có lần gửi trước còn hạn → lấy lại hạn đó.
  const [dDate, setDDate] = useState('')
  const [dTime, setDTime] = useState('')
  const lastDl = logs.data.find(l => l.deadline)?.deadline ?? null
  useEffect(() => {
    if (!lastDl || dDate || dTime) return
    const d = new Date(lastDl)
    if (+d > Date.now()) { setDDate(addDaysFrom(d, 0)); setDTime(`${dd(d.getHours())}:${dd(d.getMinutes())}`) }
  }, [lastDl]) // eslint-disable-line react-hooks/exhaustive-deps
  const deadline = dDate && dTime ? `${dDate}T${dTime}` : ''
  const dlDate = deadline ? new Date(`${deadline}:00`) : null
  const dlOk = !!dlDate && !isNaN(+dlDate) && +dlDate > Date.now()
  const setQuick = (days: number, time: string) => { setDDate(addDays(days)); setDTime(time) }
  const nowH = new Date().getHours()

  const [who, setWho] = useState('')
  const [busy, setBusy] = useState('')
  const [preview, setPreview] = useState<{ code: string; to: string; subject: string; html: string } | null>(null)
  const emails = useMemo(() => new Map(contacts.map(c => [c.code, c.email])), [contacts])
  const emps = grid.filter(g => !g.hidden)
  const withMail = emps.filter(g => emails.has(g.code))
  const noMail = emps.filter(g => !emails.has(g.code))
  const lastSent = useMemo(() => { const m = new Map<string, Log>(); for (const l of logs.data) if (!m.has(l.code)) m.set(l.code, l); return m }, [logs.data])
  const ready = cfg.hasPassword && !!cfg.address

  // Tình trạng phản hồi của từng NV (theo lần gửi gần nhất)
  const ackMap = useMemo(() => {
    const m = new Map<string, Ack>()
    for (const g of emps) {
      const l = lastSent.get(g.code)
      const a = ackOf(fb, g.code)
      const late = a?.late ? ' · trễ hạn' : ''
      if (a?.kind === 'confirm') m.set(g.code, { label: '✅ Đã xác nhận', cls: 'text-emerald-700', tip: `Lúc ${when(a.receivedAt)}${late}`, waiting: false })
      else if (a?.kind === 'reject') m.set(g.code, isOpenFb(a) ? { label: '❌ Không xác nhận — chờ xử lý', cls: 'text-red-600', tip: `Lúc ${when(a.receivedAt)}${late}`, waiting: false } : { label: '❌→✔ Không xác nhận — đã xử lý', cls: 'text-slate-600', tip: `Lúc ${when(a.receivedAt)}${late}`, waiting: false })
      else if (a) m.set(g.code, { label: '💬 Có trả lời (chưa rõ xác nhận)', cls: 'text-sky-700', tip: `Lúc ${when(a.receivedAt)} — xem tab Phản hồi`, waiting: false })
      else if (l) {
        const over = l.deadline && +new Date(l.deadline) < Date.now()
        m.set(g.code, over ? { label: '⌛ Quá hạn, chưa phản hồi', cls: 'text-amber-700 font-semibold', tip: `Hạn ${fmtDl(new Date(l.deadline!))}`, waiting: true } : { label: '⏳ Chờ phản hồi', cls: 'text-slate-500', tip: l.deadline ? `Hạn ${fmtDl(new Date(l.deadline))}` : undefined, waiting: true })
      }
    }
    return m
  }, [emps, fb, lastSent])
  const cnt = (p: (a: Ack) => boolean) => [...ackMap.values()].filter(p).length
  const waitingCodes = emps.filter(g => ackMap.get(g.code)?.waiting && emails.has(g.code)).map(g => g.code)

  async function doPreview(code: string) {
    setBusy('preview')
    try { setPreview(await api('/api/cham-cong/mail/send', { body: { month, year, preview: code, deadline } })) } catch (e: any) { setMsg({ kind: 'error', text: e.message }) } finally { setBusy('') }
  }
  async function send(codes: string[] | null, what?: string) {
    if (!dlOk) { setMsg({ kind: 'warn', text: 'Chọn ngày + giờ hạn phản hồi (phải sau thời điểm hiện tại) trước khi gửi.' }); return }
    const n = codes ? codes.length : withMail.length
    if (!confirm(`Gửi email bảng công tháng ${month}/${year} cho ${n} nhân viên${what ? ` (${what})` : ''}?\n\nHạn phản hồi & chốt: ${fmtDl(dlDate!)}/${dlDate!.getFullYear()}\nMỗi người chỉ nhận bảng công của chính mình, gửi từ ${cfg.address}.`)) return
    setBusy('send'); setMsg(null)
    try {
      const r = await api<{ sent: number; failed: { code: string; error: string }[]; noEmail: string[] }>('/api/cham-cong/mail/send', { body: { month, year, codes, deadline } })
      setMsg({ kind: r.failed.length ? 'warn' : 'ok', text: <>Đã gửi {r.sent} email.{r.failed.length ? <> Lỗi {r.failed.length}: {r.failed.slice(0, 5).map(f => `${f.code} (${f.error})`).join('; ')}</> : null}{r.noEmail.length ? <> · {r.noEmail.length} NV chưa có email (xem tab Danh bạ).</> : null}</> })
      setPreview(null); logs.reload()
    } catch (e: any) { setMsg({ kind: 'error', text: e.message }) } finally { setBusy('') }
  }

  if (!emps.length) return <Empty>Tính công tháng này trước, rồi gửi bảng công cho nhân viên.</Empty>
  return (
    <div className="space-y-3 text-sm">
      {!ready && <Alert kind="warn">Chưa kết nối Gmail — admin bấm &quot;Cài đặt email&quot; để nhập mật khẩu ứng dụng trước khi gửi.</Alert>}
      <div className="rounded-2xl border border-slate-200 bg-[#f5f8fc] p-3">
        <p className="label">Hạn nhân viên phản hồi &amp; chốt công (bạn tự chọn ngày + giờ)</p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" className="input w-44" value={dDate} onChange={e => setDDate(e.target.value)} />
          <input type="time" className="input w-32" step={300} value={dTime} onChange={e => setDTime(e.target.value)} />
          <span className="text-xs text-slate-500">Chọn nhanh:</span>
          {nowH < 16 && <button className="btn-secondary !py-1 !px-2.5 text-xs" onClick={() => setQuick(0, '17:00')}>Hôm nay 17:00</button>}
          <button className="btn-secondary !py-1 !px-2.5 text-xs" onClick={() => setQuick(1, '12:00')}>Mai 12:00</button>
          <button className="btn-secondary !py-1 !px-2.5 text-xs" onClick={() => setQuick(1, '17:00')}>Mai 17:00</button>
          <button className="btn-secondary !py-1 !px-2.5 text-xs" onClick={() => setQuick(2, '17:00')}>Ngày kia 17:00</button>
        </div>
        <p className={'text-xs mt-1.5 font-semibold ' + (dlOk ? 'text-emerald-700' : 'text-amber-700')}>
          {dlOk ? <>Email sẽ ghi: &quot;Hạn phản hồi: trước {fmtDl(dlDate!)}/{dlDate!.getFullYear()}. Sau thời hạn này bảng công sẽ được chốt.&quot;</>
            : deadline ? 'Thời điểm này đã qua — chọn lại.' : 'Chưa chọn hạn — chọn ngày + giờ trước khi gửi.'}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div><p className="label">Xem trước thư của</p>
          <select className="input w-72" value={who} onChange={e => setWho(e.target.value)}><option value="">{withMail[0] ? `${withMail[0].code} · ${withMail[0].name}` : 'Chọn nhân viên'}</option>{emps.map(g => <option key={g.code} value={g.code}>{g.code} · {g.name}{emails.has(g.code) ? '' : ' (chưa có email)'}</option>)}</select>
        </div>
        <button className="btn-secondary" disabled={!!busy} onClick={() => doPreview(who || withMail[0]?.code || emps[0].code)}><Eye size={15} /> Xem trước</button>
        <button className="btn-primary" disabled={!!busy || !ready || !withMail.length || !dlOk} onClick={() => send(null)}><Send size={15} /> {busy === 'send' ? 'Đang gửi…' : `Gửi cho ${withMail.length} NV có email`}</button>
        {waitingCodes.length > 0 && <button className="btn-secondary" disabled={!!busy || !ready || !dlOk} onClick={() => send(waitingCodes, 'nhắc người chưa phản hồi')}><RefreshCw size={15} /> Nhắc {waitingCodes.length} NV chưa phản hồi</button>}
      </div>
      <p className="text-xs text-slate-500">Mỗi nhân viên nhận <b>riêng bảng công của mình</b> kèm 2 nút <b className="text-emerald-700">✅ Xác nhận đúng</b> / <b className="text-red-600">❌ Không xác nhận</b>. Bấm nút sẽ mở sẵn thư trả lời: xác nhận thì chỉ cần bấm Gửi; không xác nhận thì ghi ngày + buổi + lý do. Máy tự đọc và cập nhật cột Phản hồi bên dưới. Gmail cho gửi tối đa khoảng 500 thư/ngày.</p>
      {lastSent.size > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="badge-slate">Đã gửi: {lastSent.size}</span>
          <span className="badge-green">✅ Xác nhận: {cnt(a => a.label.startsWith('✅'))}</span>
          <span className="badge-red">❌ Không xác nhận: {cnt(a => a.label.startsWith('❌'))}</span>
          {cnt(a => a.label.startsWith('💬')) > 0 && <span className="badge-blue">💬 Trả lời khác: {cnt(a => a.label.startsWith('💬'))}</span>}
          <span className="badge-slate">⏳ Chờ: {cnt(a => a.label.startsWith('⏳'))}</span>
          {cnt(a => a.label.startsWith('⌛')) > 0 && <span className="badge-amber">⌛ Quá hạn chưa phản hồi: {cnt(a => a.label.startsWith('⌛'))}</span>}
        </div>
      )}
      {noMail.length > 0 && <Alert kind="warn">{noMail.length} nhân viên chưa có email nên sẽ không nhận được thư: {noMail.slice(0, 12).map(g => g.name).join(', ')}{noMail.length > 12 ? '…' : ''} — bổ sung ở tab Danh bạ email.</Alert>}
      <div className="max-h-[45vh] overflow-auto border border-slate-200 rounded-2xl">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0"><tr><th className="px-3 text-left">Nhân viên</th><th className="px-3 text-left">Email</th><th className="px-3 text-left">Đã gửi</th><th className="px-3 text-left">Phản hồi</th><th className="px-3"></th></tr></thead>
          <tbody>{emps.map(g => { const l = lastSent.get(g.code); const a = ackMap.get(g.code); return (
            <tr key={g.code} className="border-t">
              <td className="px-3 py-1.5"><b>{g.name}</b> <span className="text-slate-400">{g.code}</span></td>
              <td className="px-3">{emails.get(g.code) ?? <span className="text-amber-700">chưa có</span>}</td>
              <td className="px-3 text-slate-600">{l ? <>{when(l.sentAt)}{l.deadline ? <span className="text-slate-400"> · hạn {fmtDl(new Date(l.deadline))}</span> : null}</> : '—'}</td>
              <td className={'px-3 ' + (a?.cls ?? 'text-slate-400')} title={a?.tip}>{a?.label ?? '—'}</td>
              <td className="px-3 text-right whitespace-nowrap">
                <button className="text-brand-link hover:underline text-xs mr-3" onClick={() => doPreview(g.code)}>xem</button>
                {emails.has(g.code) && ready && <button className="text-brand-link hover:underline text-xs disabled:opacity-40" disabled={!!busy || !dlOk} title={dlOk ? '' : 'Chọn hạn phản hồi trước'} onClick={() => send([g.code])}>{l ? 'gửi lại' : 'gửi'}</button>}
              </td>
            </tr>) })}</tbody>
        </table>
      </div>
      {preview && (
        <Modal title={`Xem trước — ${preview.subject}`} onClose={() => setPreview(null)} wide>
          <p className="text-sm mb-2">Gửi tới: <b>{preview.to || '(chưa có email)'}</b> · Từ: <b>{cfg.address || '(chưa cài Gmail)'}</b>{!dlOk && <span className="text-amber-700"> · chưa chọn hạn phản hồi</span>}</p>
          {/* sandbox: nội dung thư hiển thị cô lập, không chạy script, không bấm được nút trong thư */}
          <iframe sandbox="" srcDoc={preview.html} className="w-full h-[65vh] border border-slate-200 rounded-xl bg-white" title="Xem trước email" />
          <div className="flex gap-2 mt-3">
            {preview.to && ready && <button className="btn-primary" disabled={!!busy || !dlOk} onClick={() => send([preview.code])}><Send size={15} /> Gửi cho người này</button>}
            <button className="btn-secondary" onClick={() => setPreview(null)}>Đóng</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// ─── Danh bạ email ───────────────────────────────────────────────────────────

function ContactsTab({ grid, contacts, setMsg }: { grid: Emp[]; contacts: { data: Contact[]; reload: () => void }; setMsg: (m: Msg) => void }) {
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const by = useMemo(() => new Map(contacts.data.map(c => [c.code, c])), [contacts.data])
  const rows = useMemo(() => {
    const m = new Map<string, { code: string; name: string; c?: Contact }>()
    for (const g of grid) m.set(g.code, { code: g.code, name: g.name, c: by.get(g.code) })
    for (const c of contacts.data) if (!m.has(c.code)) m.set(c.code, { code: c.code, name: c.name ?? '', c })
    return [...m.values()].filter(r => !onlyMissing || !r.c)
  }, [grid, contacts.data, by, onlyMissing])
  const nGridWith = grid.filter(g => by.has(g.code)).length

  async function upload(fl: FileList | null) {
    if (!fl?.[0]) return
    setBusy(true); setMsg(null)
    try {
      const form = new FormData(); form.append('file', fl[0])
      const r = await api<{ added: number; updated: number; kept: number; total: number }>('/api/cham-cong/contacts', { form })
      setMsg({ kind: 'ok', text: `Đọc được ${r.total} email: thêm mới ${r.added}, cập nhật ${r.updated}${r.kept ? `, giữ nguyên ${r.kept} email đã nhập tay` : ''}.` })
      contacts.reload()
    } catch (e: any) { setMsg({ kind: 'error', text: e.message }) } finally { setBusy(false) }
  }
  async function save(code: string, name: string) {
    const v = edits[code]
    if (v === undefined || v === (by.get(code)?.email ?? '')) return
    try { await api('/api/cham-cong/contacts', { method: 'PUT', body: { code, name, email: v } }); setEdits(e => { const n = { ...e }; delete n[code]; return n }); contacts.reload() } catch (e: any) { setMsg({ kind: 'error', text: `${code}: ${e.message}` }) }
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span><b>{nGridWith}</b>/{grid.length} nhân viên trong bảng đã có email</span>
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} /> Chỉ hiện NV chưa có email</label>
        <div className="flex-1" />
        <label className={'btn-secondary cursor-pointer ' + (busy ? 'opacity-50 pointer-events-none' : '')}><Upload size={15} /> {busy ? 'Đang đọc…' : 'Lấy email từ file Thông tin nhân sự'}<input type="file" accept=".xlsx,.xls" className="hidden" onChange={e => { upload(e.target.files); e.target.value = '' }} /></label>
      </div>
      <p className="text-xs text-slate-500">Máy đọc cột <b>Mã NV</b> + <b>Mail</b> ở mọi sheet (VD sheet 2 của file Thông tin nhân sự). Tải file vào mục Thông tin nhân sự ở phần 1 cũng tự cập nhật. Email sửa tay ở đây được giữ, file không ghi đè.</p>
      <div className="max-h-[50vh] overflow-auto border border-slate-200 rounded-2xl">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0"><tr><th className="px-3 text-left">Mã NV</th><th className="px-3 text-left">Tên</th><th className="px-3 text-left w-[45%]">Email</th><th className="px-3">Nguồn</th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.code} className="border-t">
              <td className="px-3 py-1 tabular-nums">{r.code}</td>
              <td className="px-3">{r.name}</td>
              <td className="px-3 py-1"><input className="input !py-1 text-sm" value={edits[r.code] ?? r.c?.email ?? ''} placeholder="chưa có — nhập email" onChange={e => setEdits({ ...edits, [r.code]: e.target.value })} onBlur={() => save(r.code, r.name)} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /></td>
              <td className="px-3 text-center">{r.c ? <span className={r.c.source === 'tay' ? 'badge-blue' : 'badge-slate'}>{r.c.source === 'tay' ? 'nhập tay' : 'file'}</span> : ''}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
}

// ─── Cài đặt Gmail (admin) ───────────────────────────────────────────────────

function SettingsModal({ cfg, onClose, onSaved, onConnected }: { cfg: MailCfg; onClose: () => void; onSaved: () => void; onConnected: () => void }) {
  const [address, setAddress] = useState(cfg.address)
  const [senderName, setSenderName] = useState(cfg.senderName)
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const pw = password.replace(/[\s\u200b-\u200d\ufeff]+/g, '')
  const pwHint = !pw ? null
    : /^[a-z]{16}$/.test(pw) ? <span className="text-emerald-700">✅ Đúng dạng mật khẩu ứng dụng (16 chữ thường) — bấm &quot;Lưu &amp; kết nối&quot;.</span>
    : /[A-Z]/.test(pw) ? <span className="text-red-600">⚠ Có chữ HOA → đây không phải mật khẩu ứng dụng (có thể là mật khẩu Gmail). Xóa đi, dán lại 16 chữ Google cấp.</span>
    : <span className="text-red-600">⚠ Mới có {pw.length} ký tự{/[^a-z]/.test(pw) ? ', có số / ký hiệu' : ''} — mật khẩu ứng dụng là đúng 16 chữ cái thường.</span>
  const [enabled, setEnabled] = useState(cfg.enabled)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<Msg>(null)
  async function save(extra: any = {}) {
    setBusy('save'); setMsg(null)
    try {
      await api('/api/cham-cong/mail/settings', { method: 'PUT', body: { address, senderName, password, enabled, ...extra } })
      setPassword(''); onSaved()
      setMsg({ kind: 'ok', text: extra.clearPassword ? 'Đã xóa mật khẩu ứng dụng — ngắt kết nối Gmail.' : 'Đã lưu.' })
      return true
    } catch (e: any) { setMsg({ kind: 'error', text: e.message }); return false } finally { setBusy('') }
  }
  /** Lưu → thử gửi/đọc → nếu cả 2 được thì tự bật đọc hộp thư và đọc ngay lần đầu */
  async function connect() {
    if ((password || address !== cfg.address || senderName !== cfg.senderName) && !(await save())) return
    setBusy('test'); setMsg(null)
    try {
      const r = await api<{ smtp: string; imap: string }>('/api/cham-cong/mail/settings', { method: 'POST' })
      const ok = r.smtp === 'ok' && r.imap === 'ok'
      const lines = <>Gửi thư: {r.smtp === 'ok' ? '✅ được' : '❌ ' + r.smtp}<br />Đọc thư: {r.imap === 'ok' ? '✅ được' : '❌ ' + r.imap}</>
      if (!ok) {
        const authFail = /từ chối|535|AUTHENTICATIONFAILED|Invalid credentials/i.test(r.smtp + r.imap)
        // Gmail báo sai mật khẩu → không giữ mật khẩu sai trong máy, tắt tự đọc
        if (authFail) { await api('/api/cham-cong/mail/settings', { method: 'PUT', body: { clearPassword: true, enabled: false } }).catch(() => {}); setEnabled(false); onSaved() }
        setMsg({ kind: 'error', text: <>{lines}{authFail && <><br /><br /><b>Hay gặp nhất:</b> mật khẩu ứng dụng được tạo trên <b>tài khoản Google khác</b>. Trên trang tạo mật khẩu của Google, bấm ảnh đại diện góc phải trên — phải là <b>{address || cfg.address}</b>. Nếu khác: chuyển sang đúng tài khoản, tạo mật khẩu mới, dán lại. (Mật khẩu tạo nhầm ở tài khoản khác nên xoá đi ở trang đó.)<br />Mật khẩu vừa dán <b>đã được xoá khỏi web</b>, chưa lưu gì.</>}</> })
        return
      }
      await api('/api/cham-cong/mail/settings', { method: 'PUT', body: { enabled: true } })
      setEnabled(true); onSaved()
      setMsg({ kind: 'ok', text: <>{lines}<br /><b>Đã kết nối xong</b> — web tự đọc hộp thư 5 phút/lần. Đang đọc hộp thư lần đầu…</> })
      onConnected()
    } catch (e: any) { setMsg({ kind: 'error', text: e.message }) } finally { setBusy('') }
  }
  return (
    <Modal title="Cài đặt email chấm công (chỉ admin)" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <div className="grid sm:grid-cols-2 gap-3">
          <div><p className="label">Địa chỉ Gmail</p><input className="input" value={address} onChange={e => setAddress(e.target.value)} placeholder="ten@gmail.com" autoComplete="off" /></div>
          <div><p className="label">Tên người gửi hiển thị</p><input className="input" value={senderName} onChange={e => setSenderName(e.target.value)} placeholder="Chấm công GP" /></div>
        </div>
        <div><p className="label">Mật khẩu ứng dụng (16 chữ cái do Google cấp — KHÔNG phải mật khẩu Gmail)</p>
          <div className="flex gap-2">
            <input className="input font-mono flex-1" type={showPw ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} autoComplete="off" spellCheck={false} data-lpignore="true" placeholder={cfg.hasPassword ? '•••••••• đã lưu — để trống nếu không đổi' : 'abcd efgh ijkl mnop'} />
            <button type="button" className="btn-secondary !py-2" onClick={() => setShowPw(x => !x)}>{showPw ? 'Ẩn' : 'Hiện'}</button>
          </div>
          {pwHint && <p className="text-xs mt-1 font-semibold">{pwHint}</p>}
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Tự động đọc hộp thư 5 phút/lần để lấy phản hồi của nhân viên</label>
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!!busy || (!cfg.hasPassword && !password)} onClick={connect}>{busy === 'save' ? 'Đang lưu…' : busy === 'test' ? 'Đang kết nối Gmail…' : cfg.hasPassword && !password ? 'Kiểm tra kết nối' : 'Lưu & kết nối'}</button>
          <button className="btn-secondary" disabled={!!busy} onClick={() => save()}>Chỉ lưu</button>
          {cfg.hasPassword && <button className="btn-secondary !text-red-600" disabled={!!busy} onClick={() => confirm('Xóa mật khẩu ứng dụng đã lưu? Web sẽ ngừng gửi / đọc email.') && save({ clearPassword: true, enabled: false })}>Ngắt kết nối</button>}
        </div>
        <div className="rounded-2xl bg-[#f5f8fc] border border-slate-200 p-4">
          <p className="font-bold text-brand-ink mb-1.5">Cách lấy mật khẩu ứng dụng (làm 1 lần, miễn phí)</p>
          <ol className="list-decimal pl-5 space-y-1 text-slate-700">
            <li>Đăng nhập Gmail trên máy tính (góc phải trên phải là đúng tài khoản Gmail ở ô trên) → mở <a className="font-bold text-brand-dark underline" href="https://myaccount.google.com/security" target="_blank" rel="noopener noreferrer">myaccount.google.com → Bảo mật</a>.</li>
            <li>Bật <b>Xác minh 2 bước</b> (nếu chưa bật) — bắt buộc để tạo mật khẩu ứng dụng.</li>
            <li>Mở <a className="font-bold text-brand-dark underline" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer">myaccount.google.com/apppasswords</a> → đặt tên &quot;Cham cong&quot; → <b>Tạo</b> → Google hiện 16 chữ cái <b>thường</b>. Bôi đen / bấm sao chép, <b>không gõ tay, không dùng mật khẩu Gmail</b>.</li>
            <li>Dán 16 chữ vào ô trên → bấm <b>Lưu &amp; kết nối</b>. Thấy 2 dòng ✅ là xong — web tự bật đọc hộp thư.</li>
          </ol>
          <p className="mt-2 text-xs text-slate-600 flex gap-1.5"><ShieldCheck size={14} className="shrink-0 mt-0.5 text-emerald-600" /><span>Bảo mật: mật khẩu ứng dụng được <b>mã hóa</b> khi lưu và không bao giờ hiện lại. Web chỉ <b>đọc</b> thư (không xóa, không đánh dấu đã đọc) và chỉ lưu thư của nhân viên có trong danh bạ hoặc thư trả lời bảng công. Muốn ngắt hẳn: bấm &quot;Ngắt kết nối&quot; hoặc xóa mật khẩu ứng dụng tại myaccount.google.com/apppasswords. Nếu báo lỗi đọc thư: Gmail → Cài đặt → Chuyển tiếp và POP/IMAP → bật IMAP.</span></p>
        </div>
      </div>
    </Modal>
  )
}
