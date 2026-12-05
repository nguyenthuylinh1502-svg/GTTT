// Chấm công GP: lưu file đầu vào theo kỳ, tính công, áp ô sửa tay, nối phép tồn sang tháng sau.
import { prisma } from '@/lib/prisma'
import { readFile } from '@/lib/storage'
import { HttpError } from '@/lib/auth'
import * as P from './parsers'
import { calculate, daysInMonth, DEFAULT_RULES, summarize, type DayCell, type EmpInfo, type EngineInput, type Rules } from './engine'
import { hm, norm } from './xl'

export type FileKind = P.FileKind

/** Các mục tải file — mỗi mục 1 ô tải riêng */
export const SLOTS: { kind: FileKind; label: string; hint: string; required?: boolean }[] = [
  { kind: 'CALL_DETAIL', label: 'Call chi tiết', hint: 'Báo cáo call nhân viên (VD: "Call t11.xlsx") — có thể tải nhiều file', required: true },
  { kind: 'CALL_TEAM', label: 'Call team (chấm công app)', hint: 'File tổng hoặc từng nhóm (VD: "call team.xlsx", "T11 - Nhóm A.xlsx")', required: true },
  { kind: 'LEAVE', label: 'Đăng ký lịch / nghỉ phép', hint: 'Danh sách đăng kí lịch làm việc (sheet "T11 gp")' },
  { kind: 'KQGP', label: 'Kết quả GP', hint: 'Họp nhóm, điểm danh T7, roleplay (VD: "KQ GP T11.26.xlsx")' },
  { kind: 'NOTE', label: 'Note nhân sự KDHN', hint: 'NV mới, thử việc lại, thai sản, chính thức, nghỉ việc' },
  { kind: 'ROSTER', label: 'Thông tin nhân sự', hint: 'Tình trạng (chính thức / thử việc…), địa bàn, địa chỉ nhà riêng' },
  { kind: 'PREV_SHEET', label: 'Bảng chấm công mẫu / tháng trước', hint: 'Mẫu tháng này (có phép tồn trước) hoặc bảng chốt tháng trước. Bỏ trống nếu tháng trước đã duyệt trên web' },
]

export const KIND_LABEL = P.KIND_LABEL

export function monthYear(sp: URLSearchParams | Record<string, unknown>) {
  const g = (k: string) => Number(sp instanceof URLSearchParams ? sp.get(k) : sp[k])
  const month = g('month'), year = g('year')
  if (!(month >= 1 && month <= 12) || !(year >= 2000 && year <= 2100)) throw new HttpError(400, 'Chọn tháng / năm')
  return { month, year }
}

export async function getPeriod(month: number, year: number, create = true) {
  if (!(month >= 1 && month <= 12) || !(year >= 2000 && year <= 2100)) throw new HttpError(400, 'Tháng / năm không hợp lệ')
  const p = await prisma.ccPeriod.findUnique({ where: { year_month: { year, month } } })
  if (p || !create) return p
  return prisma.ccPeriod.create({ data: { month, year } })
}

export function periodRules(rulesJson: string | null | undefined): Rules {
  let r: Partial<Rules> = {}
  try { r = JSON.parse(rulesJson || '{}') } catch {}
  return { ...DEFAULT_RULES, ...r }
}

export function assertEditable(p: { status: string }) {
  if (p.status === 'approved') throw new HttpError(409, 'Bảng công tháng này đã duyệt — bấm "Bỏ duyệt" trước khi sửa')
}

// ─── Đọc file đã tải lên ─────────────────────────────────────────────────────

/** Tóm tắt nhanh nội dung 1 file (hiện cạnh tên file) */
export function describeFile(kind: FileKind, buf: Buffer, month: number, year: number): string {
  try {
    switch (kind) {
      case 'CALL_DETAIL': {
        const c = P.parseCallDetail(buf, month, year)
        const ok = c.filter(x => /da duyet/.test(norm(x.status))).length
        return `${c.length} call tháng ${month} (${ok} đã duyệt) · ${new Set(c.map(x => x.code)).size} NV`
      }
      case 'CALL_TEAM': return `${P.parseCallTeam(buf, month).length} NV`
      case 'LEAVE': return `${P.parseLeaves(buf, month, year).length} buổi nghỉ / lịch trong tháng ${month}`
      case 'NOTE': { const n = P.parseNote(buf); return `${n.newHires.length} NV mới · ${n.tvLai.length} TV lại · ${n.maternity.length} thai sản · ${n.official.length} chính thức · ${n.quits.length} nghỉ việc` }
      case 'KQGP': { const q = P.parseKQGP(buf, month, year); return `${q.meetings.length} buổi họp nhóm · ${q.trainings.length} lượt điểm danh T7 · ${q.roleplays.length} roleplay` }
      case 'ROSTER': return `${P.parseRoster(buf).length} NV`
      case 'PREV_SHEET': { const s = P.parsePrevSheet(buf); return s ? `Bảng tháng ${s.month}/${s.year} · ${s.employees.length} NV` : 'Không đọc được bảng' }
    }
  } catch (e: any) {
    return 'Lỗi đọc file: ' + (e?.message ?? e)
  }
  return ''
}

/** Nhận loại file theo nội dung; trả về loại đầu tiên hợp lệ */
export function detectKind(buf: Buffer): FileKind | null {
  const kinds = P.detectKinds(buf).filter(k => k !== 'PREV_SHEET' || (P.parsePrevSheet(buf)?.employees.length ?? 0) > 0)
  return kinds[0] ?? null
}

interface Loaded { input: EngineInput; template: Buffer | null; warnings: string[]; prevSource: string }

async function loadInput(periodId: number, month: number, year: number, rules: Rules): Promise<Loaded> {
  const files = await prisma.ccFile.findMany({ where: { periodId }, orderBy: { createdAt: 'asc' } })
  const inp: EngineInput = { month, year, calls: [], team: [], leaves: [], note: null, meetings: [], trainings: [], trainingDays: [], roleplays: [], roster: [], prev: null, joinDates: {}, rules }
  const warnings: string[] = []
  const callSeen = new Set<string>()
  const leaveSeen = new Set<string>()
  const teamBy = new Map<string, P.TeamRec>()
  const rosterBy = new Map<string, P.RosterRec>()
  const sheets: { s: P.PrevSheet; buf: Buffer }[] = []
  for (const f of files) {
    let buf: Buffer
    try { buf = await readFile(f.fileKey) } catch { warnings.push(`Không mở được file ${f.fileName}`); continue }
    try {
      switch (f.kind as FileKind) {
        case 'CALL_DETAIL':
          for (const c of P.parseCallDetail(buf, month, year)) { const k = c.code + '|' + +c.at; if (!callSeen.has(k)) { callSeen.add(k); inp.calls.push(c) } }
          break
        case 'CALL_TEAM':
          for (const t of P.parseCallTeam(buf, month)) teamBy.set(t.code, t)
          break
        case 'LEAVE':
          for (const l of P.parseLeaves(buf, month, year)) if (!leaveSeen.has(l.id)) { leaveSeen.add(l.id); inp.leaves.push(l) }
          break
        case 'NOTE': {
          const n = P.parseNote(buf)
          inp.note = inp.note ? { newHires: [...inp.note.newHires, ...n.newHires], tvLai: [...inp.note.tvLai, ...n.tvLai], maternity: [...inp.note.maternity, ...n.maternity], official: [...inp.note.official, ...n.official], quits: [...inp.note.quits, ...n.quits] } : n
          break
        }
        case 'KQGP': {
          const q = P.parseKQGP(buf, month, year)
          inp.meetings.push(...q.meetings); inp.trainings.push(...q.trainings); inp.roleplays.push(...q.roleplays)
          inp.trainingDays = [...new Set([...inp.trainingDays, ...q.trainingDays])]
          Object.assign(inp.joinDates!, q.joinDates)
          break
        }
        case 'ROSTER':
          for (const r of P.parseRoster(buf)) { const o = rosterBy.get(r.code); rosterBy.set(r.code, { ...o, ...Object.fromEntries(Object.entries(r).filter(([, v]) => v)) } as P.RosterRec) }
          break
        case 'PREV_SHEET': {
          const s = P.parsePrevSheet(buf)
          if (s?.employees.length) sheets.push({ s, buf })
          else warnings.push(`${f.fileName}: không đọc được bảng chấm công`)
          break
        }
      }
    } catch (e: any) {
      warnings.push(`${f.fileName}: lỗi đọc — ${e?.message ?? e}`)
    }
  }
  inp.team = [...teamBy.values()]
  inp.roster = [...rosterBy.values()]

  // Bảng nền: ưu tiên mẫu cùng tháng (đã có phép tồn trước), rồi bảng chốt tháng trước
  const pm = month === 1 ? 12 : month - 1, py = month === 1 ? year - 1 : year
  const same = sheets.find(x => x.s.month === month && x.s.year === year)
  const prevM = sheets.find(x => x.s.month === pm && x.s.year === py)
  let prevSource = ''
  // Tháng trước đã duyệt trên web → lấy phép tồn sau + danh sách NV từ đó
  const approvedPrev = await prisma.ccPeriod.findUnique({ where: { year_month: { year: py, month: pm } }, include: { overrides: true } })
  const webPrev = approvedPrev?.status === 'approved' && approvedPrev.result ? gridToPrevSheet(buildGrid(approvedPrev as any), pm, py) : null
  if (same) {
    inp.prev = same.s
    prevSource = 'Bảng mẫu tháng này (phép tồn trước lấy trong bảng)'
    if (webPrev) {
      // Mẫu cùng tháng nhưng thiếu tồn trước → bổ sung từ tháng trước đã duyệt
      const by = new Map(webPrev.employees.map(e => [e.code, e]))
      for (const e of same.s.employees) if (e.phepTonTruoc == null && by.get(e.code)) e.phepTonTruoc = by.get(e.code)!.phepTonSau
    }
  } else if (prevM) {
    inp.prev = prevM.s
    prevSource = `Bảng chốt tháng ${pm}/${py} đã tải lên (phép tồn sau → tồn trước)`
  } else if (webPrev) {
    inp.prev = webPrev
    prevSource = `Bảng tháng ${pm}/${py} đã duyệt trên web`
  } else if (sheets[0]) {
    inp.prev = sheets[0].s
    prevSource = `Bảng tháng ${sheets[0].s.month}/${sheets[0].s.year} (không phải tháng trước — kiểm tra lại phép tồn)`
    warnings.push(prevSource)
  } else {
    warnings.push('Chưa có bảng chấm công mẫu / tháng trước — danh sách NV lấy từ Thông tin nhân sự, phép tồn trước = 0')
  }
  const template = (same ?? prevM ?? sheets[0])?.buf ?? null

  if (!inp.calls.length) warnings.push('Chưa có call chi tiết')
  if (!inp.team.length) warnings.push('Chưa có call team — sẽ xét hoàn toàn theo call chi tiết')
  return { input: inp, template, warnings, prevSource }
}

// ─── Tính & lưu kết quả ─────────────────────────────────────────────────────

type CallBrief = [string, string, string, string] // giờ, nơi check, loại, trạng thái
export interface StoredResult {
  month: number
  year: number
  employees: { emp: EmpInfo; days: (DayCell | null)[] }[]
  calls: Record<string, Record<number, CallBrief[]>>
  warnings: string[]
  prevSource: string
  counts: Record<string, number>
}

export async function computePeriod(month: number, year: number) {
  const p = (await getPeriod(month, year))!
  assertEditable(p)
  const rules = periodRules(p.rules)
  const { input, warnings, prevSource } = await loadInput(p.id, month, year, rules)
  const res = calculate(input)
  const codes = new Set(res.map(r => r.emp.code))
  const calls: StoredResult['calls'] = {}
  for (const c of input.calls) {
    if (!codes.has(c.code)) continue
    const byDay = (calls[c.code] ??= {})
    ;(byDay[c.day] ??= []).push([hm(c.at), c.org.slice(0, 60), c.kind, c.status])
  }
  for (const d of Object.values(calls)) for (const k in d) d[k].sort((a, b) => a[0].localeCompare(b[0]))
  const stored: StoredResult = {
    month, year, employees: res, calls, warnings, prevSource,
    counts: { calls: input.calls.length, team: input.team.length, leaves: input.leaves.length, meetings: input.meetings.length, trainings: input.trainings.length, roleplays: input.roleplays.length, roster: input.roster.length, prev: input.prev?.employees.length ?? 0 },
  }
  await prisma.ccPeriod.update({ where: { id: p.id }, data: { result: JSON.stringify(stored), computedAt: new Date() } })
  return stored
}

export async function loadTemplate(periodId: number, month: number, year: number): Promise<Buffer | null> {
  const files = await prisma.ccFile.findMany({ where: { periodId, kind: 'PREV_SHEET' }, orderBy: { createdAt: 'asc' } })
  let fallback: Buffer | null = null
  for (const f of files) {
    try {
      const buf = await readFile(f.fileKey)
      const s = P.parsePrevSheet(buf)
      if (s?.month === month && s.year === year) return buf
      fallback ??= buf
    } catch {}
  }
  return fallback
}

// ─── Bảng cuối = kết quả máy + ô sửa tay ─────────────────────────────────────

export const SYMBOLS = ['x', 'x/Ro', 'Ro/x', 'Ro', 'P', 'P/x', 'x/P', 'P/Ro', 'Ro/P', 'R', 'x/R', 'ONL', 'x/ONL', 'ONL/x', 'L', 'T', 'CT', 'TS', 'Ô', 'CL', 'B', 'B/Ro', 'Ro/B', 'x/2', 'Ro/2', 'P/2', 'R/2', 'TS/2', 'L/2', 'ONL/2', 'B/2']
export const COLOR_OPTIONS: { v: string; label: string }[] = [
  { v: '', label: 'Không màu' },
  { v: 'FBE5D6', label: 'Họp nhóm sáng (cam)' },
  { v: 'DEEBF7', label: 'Họp nhóm chiều (xanh)' },
  { v: 'FFF2CC', label: 'Họp nhóm cả ngày (vàng)' },
  { v: '808080', label: 'Chưa vào làm / đã nghỉ (xám)' },
]

export interface GridDay { v: string; auto: string; color: string; autoColor: string; edited: boolean; reason?: string; flag?: boolean; calls: number; team?: string; why?: string[]; note?: string }

// Dòng lý do đưa vào comment (bỏ các dòng chỉ mang tính thông tin)
const SHOW = /^(Call team|Sáng |Chiều |Không đủ|Đào tạo|Đơn |Điểm danh|Thai sản|Ngày nghỉ lễ|⚠|\d+ call bị hủy|Không có trong file call team|Chưa vào làm|Đã nghỉ việc|Đơn nghỉ việc)/

/** Lý do ngắn gọn của 1 ô (giống comment người chấm hay ghi: "sáng k có call", "k có call 13-15h"...) */
export function cellReason(c: GridDay): string {
  const lines: string[] = []
  if (c.edited) lines.push(`Sửa tay: máy ${c.auto || '∅'} → ${c.v || '∅'}${c.reason ? ' — ' + c.reason : ''}`)
  for (const w of c.why ?? []) if (SHOW.test(w)) lines.push(w.replace(/ — nếu quản lý.*$/, '').replace(/^⚠ /, ''))
  const cnt = (c.why ?? []).find(w => /^\d+ call \(sáng/.test(w))
  if (cnt) lines.push(/^0 call/.test(cnt) ? 'Không có call đã duyệt' : cnt.replace(/ — cần .*$/, ''))
  return lines.join('\n') || 'Không có call'
}
export const needsNote = (c: GridDay | null | undefined): c is GridDay => !!c && (c.v.includes('Ro') || c.edited || !!c.flag)

export interface GridRow {
  code: string; name: string; group: string; position: string; isManager: boolean
  status: string; autoStatus: string
  days: (GridDay | null)[]
  sum: ReturnType<typeof summarize>
  phepThang: number; phepTonTruoc: number; phepTong: number; phepTonSau: number
  note: string; edited: string[]; hidden: boolean
}

type PeriodWithOv = { result: string | null; overrides: { code: string; field: string; value: string; reason: string | null }[]; month: number; year: number }

/** withWhy: kèm lý do từng ô (dùng khi xuất Excel ghi comment) */
export function buildGrid(p: PeriodWithOv, withWhy = false): GridRow[] {
  if (!p.result) return []
  const r: StoredResult = JSON.parse(p.result)
  const ov = new Map<string, Map<string, { value: string; reason: string | null }>>()
  for (const o of p.overrides) {
    if (!ov.has(o.code)) ov.set(o.code, new Map())
    ov.get(o.code)!.set(o.field, { value: o.value, reason: o.reason })
  }
  return r.employees.map(({ emp, days }) => {
    const o = ov.get(emp.code) ?? new Map()
    const gd = days.map((c, i): GridDay | null => {
      if (!c) return null
      const d = i + 1
      const ev = o.get(`d${d}`), ec = o.get(`color:d${d}`)
      const g: GridDay = {
        v: ev ? ev.value : c.v, auto: c.v, color: ec ? ec.value : c.color ?? '', autoColor: c.color ?? '',
        edited: !!ev || !!ec, reason: ev?.reason ?? ec?.reason ?? undefined,
        flag: !ev && c.why.some(w => w.startsWith('⚠')), calls: c.calls, team: c.team, why: c.why,
      }
      if (needsNote(g)) g.note = cellReason(g) // lý do ngắn (hiện khi rê chuột / comment Excel)
      if (!withWhy) delete g.why
      return g
    })
    const num = (f: string, def: number) => { const v = o.get(f)?.value; return v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : def }
    const sum = summarize(gd.map(x => x?.v))
    const phepThang = num('phepThang', emp.phepThang), phepTonTruoc = num('phepTonTruoc', emp.phepTonTruoc)
    const phepTong = phepThang + phepTonTruoc
    return {
      code: emp.code, name: emp.name, group: emp.group, position: emp.position, isManager: emp.isManager,
      status: o.get('status')?.value || emp.status, autoStatus: emp.status,
      days: gd, sum, phepThang, phepTonTruoc, phepTong, phepTonSau: phepTong - sum.P,
      note: o.has('note') ? o.get('note')!.value : emp.notes.join('; '),
      edited: [...o.keys()], hidden: o.get('hidden')?.value === '1',
    }
  })
}

/** Bảng đã duyệt → dạng "bảng tháng trước" để tháng sau lấy phép tồn + danh sách NV */
export function gridToPrevSheet(grid: GridRow[], month: number, year: number): P.PrevSheet {
  return {
    month, year,
    employees: grid.filter(g => !g.hidden).map((g, i) => ({
      code: g.code, name: g.name, order: i, status: g.status, phepThang: g.phepThang, phepTonTruoc: g.phepTonTruoc, phepTonSau: g.phepTonSau,
      days: g.days.map(d => d?.v ?? ''),
    })),
  }
}

export function dayInfo(p: { result: string | null }, code: string, day: number) {
  if (!p.result) return null
  const r: StoredResult = JSON.parse(p.result)
  const e = r.employees.find(x => x.emp.code === code)
  if (!e) return null
  const c = e.days[day - 1]
  return { emp: e.emp, cell: c, calls: r.calls[code]?.[day] ?? [], weekday: new Date(r.year, r.month - 1, day).getDay(), days: daysInMonth(r.month, r.year) }
}
