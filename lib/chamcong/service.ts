// Chấm công GP: lưu file đầu vào theo kỳ, tính công, áp ô sửa tay, nối phép tồn sang tháng sau.
import { prisma } from '@/lib/prisma'
import { readFile } from '@/lib/storage'
import { HttpError } from '@/lib/auth'
import * as P from './parsers'
import { calculateWithInfo, daysInMonth, DEFAULT_RULES, summarize, type CallCheck, type DayCell, type EmpInfo, type EngineInput, type Rules } from './engine'
import type { RuleChange } from './ruleChanges'
import { DROP_GROUPS, reasonLine, type CellReasons } from './reasons'
import { hm } from './xl'

export type FileKind = P.FileKind

/** Các mục tải file — mỗi mục 1 ô tải riêng */
export const SLOTS: { kind: FileKind; label: string; hint: string; required?: boolean }[] = [
  { kind: 'CALL_DETAIL', label: 'Call chi tiết', hint: 'Dán link Google Sheet (máy tự cập nhật hằng ngày) hoặc tải file báo cáo call nhân viên (VD: "Call t11.xlsx")', required: true },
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
  // Kỳ mới kế thừa quy tắc của kỳ gần nhất trước nó (trừ ngày lễ — riêng từng tháng)
  const before = await prisma.ccPeriod.findFirst({ where: { OR: [{ year: { lt: year } }, { year, month: { lt: month } }] }, orderBy: [{ year: 'desc' }, { month: 'desc' }] })
  let rules: string | undefined
  try { const r = JSON.parse(before?.rules || '{}'); delete r.holidays; if (Object.keys(r).length) rules = JSON.stringify(r) } catch {}
  return prisma.ccPeriod.create({ data: { month, year, rules } })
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
        const ok = c.filter(x => P.isApprovedStatus(x.status)).length
        const pend = c.filter(x => P.isPendingStatus(x.status)).length
        const miss = P.callFileInfo(buf).missing
        return `${c.length} call tháng ${month} (${ok} được tính${pend ? `, trong đó ${pend} chưa QL đánh giá` : ''}) · ${new Set(c.filter(x => !P.isInternCode(x.code)).map(x => x.code)).size} NV${c.some(x => P.isInternCode(x.code)) ? ` (+ ${new Set(c.filter(x => P.isInternCode(x.code)).map(x => x.code)).size} TTS không chấm)` : ''}${miss.length ? ` · ⚠ thiếu cột ${miss.join('; ')}` : ''}`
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

/**
 * Chọn bảng nền của kỳ: danh sách NV + phép tồn trước.
 * Phép tồn trước = "tồn sau" của bảng CHỐT tháng trước (hoặc tháng trước đã duyệt trên web);
 * bảng mẫu cùng tháng chỉ dùng thứ tự NV / bố cục (tồn trước trong mẫu hay bị cũ).
 */
export function choosePrev(sheets: P.PrevSheet[], month: number, year: number, webPrev: P.PrevSheet | null) {
  const pm = month === 1 ? 12 : month - 1, py = month === 1 ? year - 1 : year
  const same = sheets.find(s => s.month === month && s.year === year)
  const last = sheets.find(s => s.month === pm && s.year === py) ?? webPrev
  const warnings: string[] = []
  if (same) {
    const prev: P.PrevSheet = { ...same, employees: same.employees.map(e => ({ ...e })) }
    let source = 'Bảng mẫu tháng này (danh sách NV)'
    if (last) {
      const by = new Map(last.employees.map(e => [e.code, e]))
      let n = 0
      for (const e of prev.employees) { const o = by.get(e.code); if (o && o.phepTonSau != null) { e.phepTonTruoc = o.phepTonSau; n++ } }
      source += ` · phép tồn trước = tồn sau ${last === webPrev ? 'tháng trước đã duyệt trên web' : `bảng chốt T${pm}/${py}`} (${n} NV)`
    } else {
      source += ' · phép tồn trước lấy trong bảng mẫu (chưa có bảng chốt tháng trước để đối chiếu)'
      warnings.push(`Chưa có bảng chốt tháng ${pm}/${py} — phép tồn trước lấy theo bảng mẫu, nên kiểm tra lại`)
    }
    return { prev, layout: same, source, warnings }
  }
  if (last) return { prev: last, layout: last === webPrev ? null : last, source: last === webPrev ? `Bảng tháng ${pm}/${py} đã duyệt trên web` : `Bảng chốt tháng ${pm}/${py} (phép tồn sau → tồn trước)`, warnings }
  if (sheets[0]) {
    const source = `Bảng tháng ${sheets[0].month}/${sheets[0].year} (không phải tháng trước — kiểm tra lại phép tồn)`
    return { prev: sheets[0], layout: sheets[0], source, warnings: [source] }
  }
  return { prev: null, layout: null, source: '', warnings: ['Chưa có bảng chấm công mẫu / tháng trước — danh sách NV lấy từ Thông tin nhân sự, phép tồn trước = 0'] }
}

/** Quy tắc bổ sung có ngày hiệu lực đến hết tháng (cái bắt đầu sau tháng này chưa áp dụng) */
export async function ruleChangesUpTo(month: number, year: number): Promise<RuleChange[]> {
  const end = `${year}-${String(month).padStart(2, '0')}-31`
  const rows = await prisma.ccRuleChange.findMany({ where: { fromDate: { lte: end } }, orderBy: [{ fromDate: 'asc' }, { id: 'asc' }] })
  return rows.map(r => ({ id: r.id, from: r.fromDate, key: r.key, value: r.value, note: r.note, scope: r.scope }))
}

/** File call chi tiết đang lấy từ Google Sheet của kỳ (xem sheetSync.ts) */
async function sheetFileIdOf(month: number, year: number): Promise<number | null> {
  const v = (await prisma.appSetting.findUnique({ where: { key: `cc.callSheet.sync.${year}-${String(month).padStart(2, '0')}` } }))?.value
  try { return v ? Number(JSON.parse(v).fileId) || null : null } catch { return null }
}

async function loadInput(periodId: number, month: number, year: number, rules: Rules): Promise<Loaded> {
  const files = await prisma.ccFile.findMany({ where: { periodId }, orderBy: { createdAt: 'asc' } })
  // Bản lấy từ Google Sheet là mới nhất → đọc trước, call trùng với file tải tay thì lấy theo sheet (trạng thái duyệt mới hơn)
  const sheetId = await sheetFileIdOf(month, year)
  if (sheetId) files.sort((a, b) => Number(b.id === sheetId) - Number(a.id === sheetId))
  const inp: EngineInput = { month, year, calls: [], team: [], leaves: [], note: null, meetings: [], trainings: [], trainingDays: [], roleplays: [], roster: [], prev: null, joinDates: {}, rules, ruleChanges: await ruleChangesUpTo(month, year) }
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

  const pm = month === 1 ? 12 : month - 1, py = month === 1 ? year - 1 : year
  // Tháng trước đã duyệt trên web → lấy phép tồn sau + danh sách NV từ đó
  const approvedPrev = await prisma.ccPeriod.findUnique({ where: { year_month: { year: py, month: pm } }, include: { overrides: true } })
  const webPrev = approvedPrev?.status === 'approved' && approvedPrev.result ? gridToPrevSheet(buildGrid(approvedPrev as any), pm, py) : null
  let pick = choosePrev(sheets.map(x => x.s), month, year, webPrev)
  if (!pick.prev) {
    // Chưa có bảng tháng trước (tải lên / đã duyệt): tạm lấy bảng gần nhất trên web (kể cả chưa duyệt) để có danh sách NV + phép tồn — bảng sơ bộ
    const last = await prisma.ccPeriod.findFirst({ where: { result: { not: null }, OR: [{ year: { lt: year } }, { year, month: { lt: month } }] }, orderBy: [{ year: 'desc' }, { month: 'desc' }], include: { overrides: true } })
    const ps = last ? gridToPrevSheet(buildGrid(last as any), last.month, last.year) : null
    if (last && ps?.employees.length) {
      const adj = last.month === pm && last.year === py
      pick = { prev: ps, layout: null, source: `Bảng T${last.month}/${last.year} trên web (${last.status === 'approved' ? 'đã duyệt' : 'chưa duyệt'}) — tạm lấy danh sách NV, tình trạng, phép tồn`, warnings: [`Chưa có bảng chốt tháng trước — tạm lấy danh sách NV + phép tồn từ bảng T${last.month}/${last.year} trên web${last.status === 'approved' ? '' : ' (chưa duyệt)'}${adj ? '' : ' (không phải tháng liền trước — phép tồn cần xem lại)'}`] }
    }
  }
  inp.prev = pick.prev
  const prevSource = pick.source
  warnings.push(...pick.warnings)
  const template = (sheets.find(x => x.s === pick.layout) ?? sheets[0])?.buf ?? null

  if (!inp.calls.length) warnings.push('Chưa có call chi tiết')
  if (!inp.team.length) warnings.push('Bảng SƠ BỘ: chưa có file call team — máy xét theo call chi tiết (giờ check sáng / chiều, số call). Tải thêm call team, nghỉ phép, KQ GP, thông tin nhân sự để chặt hơn (nghỉ phép, họp nhóm, lễ của nhóm, NV mới…)')
  if (!inp.prev && !inp.roster.length && inp.calls.length) warnings.push('Danh sách NV lấy theo người có call (chưa có bảng tháng trước / thông tin nhân sự) — tình trạng tạm coi là Chính thức, phép tồn = 0')
  // Tháng đang chạy: chỉ chấm tới ngày đã có call (ngày chưa tới / sheet chưa cập nhật để trống — không chấm Ro)
  const now = vnToday()
  if (now.y === year && now.m === month) {
    const lastCall = inp.calls.reduce((m, c) => Math.max(m, c.day), 0)
    inp.dataUntil = inp.calls.length ? Math.min(now.d, lastCall) : now.d
    inp.today = now.d
    if (inp.dataUntil < daysInMonth(month, year)) warnings.push(`Tháng đang chạy: chấm tới ngày ${inp.dataUntil}/${month}${inp.dataUntil < now.d ? ' (ngày có call mới nhất)' : ''} — các ngày sau để trống, tự điền khi có dữ liệu`)
  }
  return { input: inp, template, warnings, prevSource }
}

/** Hôm nay theo giờ Việt Nam */
function vnToday() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).map(x => [x.type, x.value]))
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) }
}

// ─── Tính & lưu kết quả ─────────────────────────────────────────────────────

type CallBrief = [string, string, string, string] // (bản cũ) giờ, nơi check, loại, trạng thái
export interface StoredResult {
  month: number
  year: number
  employees: { emp: EmpInfo; days: (DayCell | null)[] }[]
  calls: Record<string, Record<number, (CallBrief | CallCheck)[]>> // bản mới: CallCheck (thêm loại call, đạt giờ, được tính, lý do)
  rulesUsed?: { base: Rules; changes: RuleChange[] } // quy tắc đã dùng khi tính — để xuất file kiểm tra
  warnings: string[]
  prevSource: string
  counts: Record<string, number>
}

export async function computePeriod(month: number, year: number) {
  const p = (await getPeriod(month, year))!
  assertEditable(p)
  const rules = periodRules(p.rules)
  const { input, warnings, prevSource } = await loadInput(p.id, month, year, rules)
  const { results: res, dropped, checks } = calculateWithInfo(input)
  if (dropped.length) {
    // Gom theo nhóm: Không có call · Thực tập sinh · Đã nghỉ việc
    const parts = DROP_GROUPS.map(g => {
      const ds = dropped.filter(d => d.group === g)
      if (!ds.length) return ''
      const when = g === 'Không có call' && ds.every(d => d.reason === ds[0].reason) ? ` — ${ds[0].reason}` : ''
      return `${g} (${ds.length}${when}): ${ds.map(d => (g === 'Đã nghỉ việc' || (g === 'Không có call' && !when)) ? `${d.name} (${d.reason})` : d.name).join(', ')}`
    }).filter(Boolean)
    warnings.push(`Không đưa vào bảng ${dropped.length} NV — ${parts.join(' · ')}`)
  }
  const codes = new Set(res.map(r => r.emp.code))
  const calls: StoredResult['calls'] = Object.fromEntries(Object.entries(checks).filter(([code]) => codes.has(code)))
  const stored: StoredResult = {
    month, year, employees: res, calls, warnings, prevSource, rulesUsed: { base: rules, changes: input.ruleChanges ?? [] },
    counts: { calls: input.calls.length, team: input.team.length, leaves: input.leaves.length, meetings: input.meetings.length, trainings: input.trainings.length, roleplays: input.roleplays.length, roster: input.roster.length, prev: input.prev?.employees.length ?? 0 },
  }
  await prisma.ccPeriod.update({ where: { id: p.id }, data: { result: JSON.stringify(stored), computedAt: new Date() } })
  return stored
}

/** Quy tắc đổi → tính lại các tháng chịu ảnh hưởng (từ tháng của ngày hiệu lực trở đi, đã có file đầu vào).
 *  Tháng đã duyệt giữ nguyên (khóa). Ô sửa tay luôn được giữ (nằm riêng ở CcOverride). */
export async function recalcFrom(fromYmd: string): Promise<{ done: string[]; locked: string[]; failed: string[] }> {
  const [fy, fm] = fromYmd.split('-').map(Number)
  const periods = await prisma.ccPeriod.findMany({ where: { files: { some: {} } }, orderBy: [{ year: 'asc' }, { month: 'asc' }] })
  const out = { done: [] as string[], locked: [] as string[], failed: [] as string[] }
  for (const p of periods) {
    if (p.year * 12 + p.month < fy * 12 + fm) continue
    const name = `T${p.month}/${p.year}`
    if (p.status === 'approved') { out.locked.push(name); continue }
    try {
      await computePeriod(p.month, p.year)
      out.done.push(name)
    } catch (e: any) {
      console.error('[cham-cong] tính lại', name, e?.message ?? e)
      out.failed.push(name)
    }
  }
  return out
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

export interface GridDay { v: string; auto: string; color: string; autoColor: string; edited: boolean; reason?: string; flag?: boolean; calls: number; team?: string; why?: string[]; note?: string; rg?: CellReasons /* nhóm lý do buổi Ro (theo máy) */ }

// Dòng lý do đưa vào comment (bỏ các dòng chỉ mang tính thông tin)
const SHOW = /^(Call team|Sáng |Chiều |Không đủ|Đào tạo|Đơn |Điểm danh|Thai sản|Ngày nghỉ lễ|⚠|Call không được tính|\d+ call bị hủy|\d+ call "Khách hàng khai phá"|Không có trong file call team|Chưa vào làm|Đã nghỉ việc|Đơn nghỉ việc)/

/** Lý do ngắn gọn của 1 ô (giống comment người chấm hay ghi: "sáng k có call", "k có call 13-15h"...) */
export function cellReason(c: GridDay): string {
  const lines: string[] = []
  // Dòng đầu: nhóm lý do lớn (máy) — chỉ khi ô máy tính có Ro
  const head = c.auto.includes('Ro') ? reasonLine(c.rg, c.auto) : ''
  if (head) lines.push(head)
  if (c.edited) lines.push(`Sửa tay: máy ${c.auto || '∅'} → ${c.v || '∅'}${c.reason ? ' — ' + c.reason : ''}`)
  for (const w of c.why ?? []) if (SHOW.test(w)) lines.push(w.replace(/ — nếu quản lý.*$/, '').replace(/^⚠ /, ''))
  const cnt = (c.why ?? []).find(w => /^\d+ call \(sáng/.test(w))
  if (cnt) lines.push(/^0 call/.test(cnt) ? 'Không có call đã duyệt' : cnt.replace(/ — cần .*$/, ''))
  return lines.join('\n') || 'Không có call'
}
export const needsNote = (c: GridDay | null | undefined): c is GridDay => !!c && (c.v.includes('Ro') || c.edited || !!c.flag)
/** Ô ghi comment trong file Excel xuất: chỉ ô không đủ công / sửa tay (ô ⚠ cần xem nhưng vẫn đủ công thì chỉ báo trên web) */
export const exportNote = (c: GridDay | null | undefined): c is GridDay => !!c && (c.v.includes('Ro') || c.edited)

export interface GridRow {
  code: string; name: string; group: string; position: string; isManager: boolean
  status: string; autoStatus: string
  days: (GridDay | null)[]
  sum: ReturnType<typeof summarize>
  phepThang: number; phepTonTruoc: number; phepTong: number; phepTonSau: number
  note: string; edited: string[]; hidden: boolean
  province?: string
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
        flag: !ev && c.why.some(w => w.startsWith('⚠')), calls: c.calls, team: c.team, why: c.why, ...(c.rg ? { rg: c.rg } : {}),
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
      code: emp.code, name: emp.name, group: emp.group, province: emp.province, position: emp.position, isManager: emp.isManager,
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
      days: g.days.map(d => d?.v ?? ''), group: g.group || undefined, position: g.position || undefined, province: g.province || undefined,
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
