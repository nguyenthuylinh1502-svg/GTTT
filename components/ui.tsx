'use client'
import { useCallback, useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { X, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react'
import { findNav } from '@/components/nav'

/** Gọi API, tự ném lỗi tiếng Việt từ server. */
export async function api<T = any>(url: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(url, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
  })
  if (res.status === 401) {
    window.location.href = '/login'
    throw new Error('Phiên đăng nhập đã hết hạn')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok && !data.error && [502, 503, 504, 521, 522, 523, 524, 530].includes(res.status)) {
    throw new Error(`Mất kết nối tới máy chủ (lỗi ${res.status}). Máy chủ đang khởi động lại hoặc đường link đã đổi — chờ 1 phút rồi thử lại, hoặc mở file "LINK WEB APP.txt" trong SynologyDrive để lấy link mới.`)
  }
  if (!res.ok) throw new Error(data.error ?? `Lỗi ${res.status}`)
  return data
}

/** Tải dữ liệu GET + hàm tải lại. */
export function useApi<T>(url: string | null, init: T) {
  const [data, setData] = useState<T>(init)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    if (!url) return
    setLoading(true)
    setError('')
    try {
      setData(await api<T>(url))
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [url])
  useEffect(() => {
    reload()
  }, [reload])
  return { data, setData, loading, error, reload }
}

/** Banner đầu trang (nền navy): chip nhóm · tên mục, tiêu đề lớn in hoa, mô tả, nút bên phải */
export function PageHeader({ title, desc, children, chip }: { title: string; desc?: React.ReactNode; children?: React.ReactNode; chip?: React.ReactNode }) {
  const { group, item } = findNav(usePathname())
  const autoChip = group ? `${group.label}${item && item.label.toLowerCase() !== title.toLowerCase() ? ' · ' + item.label : ''}` : null
  return (
    <div className="hero">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {(chip ?? autoChip) && <span className="hero-chip">{chip ?? autoChip}</span>}
          <h2 className="text-2xl md:text-[28px] leading-tight font-extrabold uppercase tracking-tight mt-2.5">{title}</h2>
          {desc && <p className="text-sm text-blue-100/85 mt-2 max-w-4xl">{desc}</p>}
        </div>
        {children && <div className="flex flex-wrap gap-2 flex-shrink-0 items-center">{children}</div>}
      </div>
    </div>
  )
}

/** Thẻ số liệu dạng viên: "Nhân viên: 55" */
export function StatChip({ label, value, tone }: { label: React.ReactNode; value?: React.ReactNode; tone?: 'green' | 'amber' | 'red' | 'blue' }) {
  const t = tone === 'green' ? '!border-emerald-200 !bg-emerald-50' : tone === 'amber' ? '!border-amber-200 !bg-amber-50' : tone === 'red' ? '!border-red-200 !bg-red-50' : tone === 'blue' ? '!border-blue-200 !bg-blue-50' : ''
  return <span className={'chip ' + t}>{label}{value != null && <>: <b>{value}</b></>}</span>
}

export function Field({ label, children, hint, className }: { label: string; children: React.ReactNode; hint?: string; className?: string }) {
  return (
    <label className={'block ' + (className ?? '')}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-400 mt-1">{hint}</span>}
    </label>
  )
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center overflow-y-auto p-6" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={'bg-white rounded-2xl shadow-2xl w-full overflow-hidden ' + (wide ? 'max-w-6xl' : 'max-w-2xl')}>
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#13304f] text-white">
          <h2 className="font-bold">{title}</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-white/15" aria-label="Đóng">
            <X size={18} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'warn' | 'ok'; children: React.ReactNode }) {
  if (!children) return null
  const cls = kind === 'ok' ? 'bg-green-50 text-green-800 border-green-200' : kind === 'warn' ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-red-50 text-red-700 border-red-200'
  const Icon = kind === 'ok' ? CheckCircle2 : AlertTriangle
  return (
    <div className={`flex gap-2 items-start border rounded-lg px-3 py-2 text-sm ${cls}`}>
      <Icon size={16} className="mt-0.5 flex-shrink-0" />
      <div className="space-y-0.5">{children}</div>
    </div>
  )
}

/** Nút tải lại riêng 1 mục (không tải lại cả trang). */
export function RefreshButton({ onClick, loading }: { onClick: () => void; loading?: boolean }) {
  return (
    <button type="button" className="btn-secondary !px-2 !py-1" onClick={onClick} disabled={loading} title="Tải lại mục này" aria-label="Tải lại mục này">
      <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
    </button>
  )
}

/** Tiêu đề 1 mục (card) có nút tải lại + các nút khác bên phải. */
export function CardHead({ title, onReload, loading, children }: { title: React.ReactNode; onReload?: () => void; loading?: boolean; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
      <h2 className="font-bold text-[16px] text-[#0f2a47] flex items-center">{title}</h2>
      <div className="flex items-center gap-2">
        {children}
        {onReload && <RefreshButton onClick={onReload} loading={loading} />}
      </div>
    </div>
  )
}

/** Chọn tháng (giá trị "yyyy-mm") — 2 ô Tháng / Năm, chạy trên mọi trình duyệt (Firefox không có ô type=month). */
export function MonthPicker({ value, onChange, allowEmpty, className }: { value: string; onChange: (v: string) => void; allowEmpty?: boolean; className?: string }) {
  const [y, m] = value && /^\d{4}-\d{2}$/.test(value) ? value.split('-') : ['', '']
  const now = new Date().getFullYear()
  const years: number[] = []
  for (let i = now + 1; i >= now - 6; i--) years.push(i)
  const set = (yy: string, mm: string) => onChange(yy && mm ? `${yy}-${mm}` : '')
  return (
    <div className={'flex gap-2 ' + (className ?? '')}>
      <select className="input" value={m} onChange={e => set(y || String(now), e.target.value)}>
        {(allowEmpty || !m) && <option value="">{allowEmpty ? 'Mọi tháng' : '— Tháng —'}</option>}
        {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map(x => <option key={x} value={x}>Tháng {Number(x)}</option>)}
      </select>
      <select className="input" value={y} onChange={e => set(e.target.value, m || String(new Date().getMonth() + 1).padStart(2, '0'))}>
        {!y && <option value="">— Năm —</option>}
        {years.map(x => <option key={x} value={x}>{x}</option>)}
      </select>
    </div>
  )
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="text-center text-[15px] text-slate-400 py-12">{children}</div>
}

export const money = (n: number | null | undefined) => new Intl.NumberFormat('vi-VN').format(Math.round(n ?? 0))
export const dmy = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '')
/** Date (từ API) → "yyyy-mm-dd" cho ô input type=date */
export const ymd = (d: string | Date | null | undefined) => {
  if (!d) return ''
  const x = new Date(d)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`
}
