// Bộ máy tính công GP: từ call chi tiết + call team + nghỉ phép + họp nhóm/đào tạo/roleplay + note nhân sự
// → ký hiệu từng ô ngày (x, x/Ro, Ro/x, Ro, P, P/x, x/P, R, TS, ... ; thứ 7 là nửa công: x/2, Ro/2, P/2)
// kèm màu họp nhóm và lý do cho từng ô để người chấm kiểm tra / sửa tay.
import { groupKey, isApprovedStatus, isExpiredStatus, isInternCode, isPendingStatus, type CallRec, type Half, type LeaveRec, type Meeting, type NoteData, type PrevSheet, type Roleplay, type RosterRec, type TeamRec, type Training } from './parsers'
import { hm, minutes, norm } from './xl'
import { appliesTo, ruleDays, rulesForDay, type RuleChange } from './ruleChanges'
import type { CellReasons, DropGroup, ReasonGroup } from './reasons'

export const DEFAULT_RULES = {
  minCallsDay: 12, // tối thiểu call KH / ngày
  minCallsSat: 6, // thứ 7 không đào tạo: đủ 6 call / buổi
  minCallsSpecial: 2, // ngày họp nhóm / đào tạo / giao ban: chỉ cần 2 call
  amLatest: '09:30', // sáng: có call trước 9h30
  pmFrom: '13:00', // chiều: có call từ 13h
  pmTo: '15:00', // đến 15h
  roleplayCalls: 3, // 1 role = 3 call
  minCallsAffectsWork: false, // v2: số call/ngày chỉ là KPI (ghi chú), công tính khi mỗi buổi có ≥1 check Đạt
  baseOnTeam: true, // lấy call team làm nền rồi soi call chi tiết; false = chỉ xét call chi tiết
  countExpired: false, // chỉ tính call "Đã duyệt"; call "Hết hạn duyệt" mà QL đã duyệt ngoài → người chấm sửa tay từng ô
  newHireOfficeDays: 3, // NV mới: 3 ngày đầu check tại VP vẫn tính
  officeProvinces: ['Hà Nội', 'Thanh Hóa', 'Nghệ An', 'Hải Phòng'],
  homeMeetingGroups: [] as string[], // nhóm được họp/giao ban tại nhà riêng dù địa bàn có VP
  holidays: [] as string[], // ngày lễ thêm trong tháng (Tết, Giỗ Tổ, nghỉ bù...) — lễ cố định máy tự có
  vpnrNeedReason: false, // true = call VP / nhà riêng chỉ tính khi máy thấy lý do; false (mặc định) = vẫn tính, buổi chỉ đạt nhờ call đó thì đánh ⚠
  excludeProspect: false, // true = call ở tổ chức "Khách hàng khai phá" không tính (không xét giờ, không đếm số call) — bật bằng quy tắc bổ sung có ngày hiệu lực
}

/** Lễ dương lịch cố định (Bộ luật Lao động + Ngày Văn hóa Việt Nam 24/11 từ 2026). Tết, Giỗ Tổ, nghỉ bù: nhập ở quy tắc tháng. */
export function fixedHolidays(month: number, year: number): number[] {
  const f: Record<number, number[]> = { 1: [1], 4: [30], 5: [1], 9: [2] }
  const out = [...(f[month] ?? [])]
  if (month === 11 && year >= 2026) out.push(24)
  return out
}
export type Rules = typeof DEFAULT_RULES

export const COLORS = { AM: 'FBE5D6', PM: 'DEEBF7', FULL: 'FFF2CC', GRAY: '808080' } as const

export interface EmpInfo {
  code: string
  name: string
  order: number
  group: string
  position: string
  status: string // Chính thức | Thử việc | Thử việc lại
  province: string
  hasOffice: boolean
  isManager: boolean
  leaveEligible: boolean
  startDay: number | null // vào làm trong tháng (ngày)
  endDay: number | null // nghỉ việc trong tháng (ngày cuối)
  maternityFrom: number | null // thai sản từ ngày (0 = từ trước tháng)
  newHire: boolean
  phepThang: number
  phepTonTruoc: number
  notes: string[]
}

export interface DayCell {
  v: string // ký hiệu tự tính
  color?: string
  why: string[] // giải thích
  am?: { n: number; first?: string }
  pm?: { n: number; first?: string }
  calls: number // số call tính công trong ngày (gồm roleplay quy đổi)
  team?: string // call team ghi gì
  rg?: CellReasons // nhóm lý do của buổi bị Ro (Không có call / Sai giờ check / Call không được tính / Nghỉ / Khác)
}

/** Đánh giá từng call: giờ, nơi check, loại gốc (KH/VP/NR/BO), trạng thái duyệt, loại call (như cột "Loại call" khi chấm tay),
 *  đạt giờ (1/0: sáng ≤ giờ quy định, chiều trong khung), được tính (1/0: đã duyệt + loại hợp lệ), lý do không tính */
export type CallCheck = [string, string, string, string, string, 0 | 1, 0 | 1, string]

export interface EmpResult { emp: EmpInfo; days: (DayCell | null)[] } // index 0 = ngày 1; null = Chủ nhật

export interface EngineInput {
  month: number
  year: number
  calls: CallRec[]
  team: TeamRec[]
  leaves: LeaveRec[]
  note: NoteData | null
  meetings: Meeting[]
  trainings: Training[]
  trainingDays: number[]
  roleplays: Roleplay[]
  roster: RosterRec[]
  prev: PrevSheet | null
  joinDates?: Record<string, Date>
  rules?: Partial<Rules>
  ruleChanges?: RuleChange[] // quy tắc bổ sung có ngày hiệu lực (áp dụng theo từng ngày)
  dataUntil?: number // tháng đang chạy: chỉ chấm tới ngày này (ngày có call mới nhất), ngày sau để trống
  today?: number // tháng đang chạy: hôm nay (dữ liệu trong ngày còn đang cập nhật)
}

const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m }
const isManagerPos = (p: string) => /giam sat|quan ly|asm|truong nhom|^ss\b|supervisor/.test(norm(p))
const nameKey = (s: string) => norm(s).replace(/\s+/g, ' ')

export function daysInMonth(month: number, year: number) { return new Date(year, month, 0).getDate() }

// ─── Danh sách nhân viên của kỳ ───────────────────────────────────────────────

export function buildEmployees(inp: EngineInput, rules: Rules): EmpInfo[] {
  const { month, year, prev, note, roster, team } = inp
  const N = daysInMonth(month, year)
  const first = new Date(year, month - 1, 1), last = new Date(year, month - 1, N)
  const inMonth = (d: Date | null) => !!d && d >= first && d <= last
  const teamBy = new Map(team.map(t => [t.code, t]))
  const rosterBy = new Map(roster.map(r => [r.code, r]))
  const prevBy = new Map((prev?.employees ?? []).map(e => [e.code, e]))
  const samePeriod = prev && prev.month === month && prev.year === year

  // Ai có mặt trong kỳ: bảng tháng trước/mẫu + NV mới GP trong note + roster
  const codes: string[] = []
  const add = (c: string) => { if (c && !isInternCode(c) && !codes.includes(c)) codes.push(c) } // thực tập sinh (mã TTS…) không chấm
  prev?.employees.forEach(e => add(e.code))
  roster.filter(r => r.status).forEach(r => add(r.code))
  note?.newHires.filter(h => inMonth(h.date) || (h.date && h.date < first)).forEach(h => {
    const t = teamBy.get(h.code)
    if (t && /gp/i.test(t.group + ' ' + t.position)) add(h.code)
  })

  // Chưa có file call team (bảng SƠ BỘ — VD mới có call chi tiết từ Google Sheet): thêm cả NV có call trong tháng mà chưa có trong danh sách
  const callInfo = new Map<string, { name: string; position: string; groups: Map<string, number> }>()
  for (const c of inp.calls) {
    let o = callInfo.get(c.code)
    if (!o) callInfo.set(c.code, o = { name: c.name, position: c.position ?? '', groups: new Map() })
    else { if (!o.name && c.name) o.name = c.name; if (!o.position && c.position) o.position = c.position }
    if (c.group) o.groups.set(c.group, (o.groups.get(c.group) ?? 0) + 1)
  }
  // Nhóm hay gặp nhất của NV trong call (sheet có cột Nhóm GP)
  const callGroup = (code: string) => [...(callInfo.get(code)?.groups.entries() ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  const listed = codes.length
  const fromCalls = new Set<string>()
  if (!team.length) {
    const extra = [...callInfo.entries()].filter(([c]) => !codes.includes(c)).sort((a, b) => a[1].name.localeCompare(b[1].name, 'vi'))
    for (const [c] of extra) { add(c); fromCalls.add(c) }
  }

  const quitBy = new Map((note?.quits ?? []).map(q => [q.code, q.date]))
  const out: EmpInfo[] = []
  for (const code of codes) {
    const p = prevBy.get(code), r = rosterBy.get(code), t = teamBy.get(code)
    const quit = quitBy.get(code) ?? null
    if (quit && quit < first) continue // đã nghỉ trước kỳ
    const notes: string[] = []
    const hire = note?.newHires.find(x => x.code === code)
    const newHire = !!hire && !p
    let status = r?.status && p?.status && norm(p.status).startsWith(norm(r.status)) ? p.status : r?.status || p?.status || (newHire ? 'Thử việc' : 'Chính thức')
    const tv = note?.tvLai.find(x => x.code === code)
    if (tv && tv.date && tv.date <= last) status = 'Thử việc lại'
    const off = note?.official.find(x => x.code === code)
    if (off && off.date && off.date <= last && !/thu viec lai/.test(norm(status))) { if (norm(status) !== 'chinh thuc') notes.push(`Lên chính thức từ ${off.date.getDate()}/${off.date.getMonth() + 1}`); status = 'Chính thức' }
    const startDay = hire && inMonth(hire.date) ? hire.date!.getDate() : null
    if (startDay) notes.push(`NV mới, nhận việc ${startDay}/${month}`)
    const endDay = quit && inMonth(quit) ? quit.getDate() : null
    if (endDay) notes.push(`Nghỉ việc ${endDay}/${month}`)
    const ts = note?.maternity.find(x => x.code === code)
    const prevTS = !samePeriod && !!p && /^TS/.test([...p.days].reverse().find(v => v) ?? '')
    const maternityFrom = ts ? (ts.date && inMonth(ts.date) ? ts.date.getDate() : ts.date && ts.date < first ? 0 : null) : prevTS ? 0 : null
    if (maternityFrom != null) notes.push(maternityFrom ? `Thai sản từ ${maternityFrom}/${month}` : 'Đang thai sản' + (ts?.note ? ` (${ts.note})` : ''))
    const position = t?.position || p?.position || callInfo.get(code)?.position || ''
    const province = (r?.province || p?.province || '').trim()
    if (fromCalls.has(code) && listed) notes.push('⚠ Có call nhưng chưa có trong danh sách NV (bảng tháng trước / thông tin nhân sự) — kiểm tra NV mới, tình trạng')
    const hasOffice = rules.officeProvinces.some(pv => norm(pv) === norm(province))
    const isManager = isManagerPos(position) || (!!t && nameKey(groupKey(t.group)) === nameKey(t.name))
    // Phép: chính thức / TV lại (có phép ở bảng trước) mới có
    const s = norm(status)
    const join = inp.joinDates?.[code]
    const underYear = !!join && (last.getTime() - join.getTime()) / 86400000 < 365
    const tvLai = /^thu viec lai/.test(s)
    const tvLaiOver = tvLai && (/tren 1 nam/.test(s) || (!/duoi 1 nam/.test(s) && !underYear))
    const leaveEligible = s === 'chinh thuc' || tvLaiOver
    if (tvLai) notes.push(tvLaiOver ? 'TV lại > 1 năm: có phép như chính thức' : 'TV lại < 1 năm: không tính phép, lễ')
    const phepTonTruoc = samePeriod ? p?.phepTonTruoc ?? 0 : p?.phepTonSau ?? 0
    out.push({
      code, name: p?.name || r?.name || t?.name || callInfo.get(code)?.name || code, order: p?.order ?? 1000 + out.length, group: t?.group ?? p?.group ?? callGroup(code), position, status,
      province, hasOffice, isManager, leaveEligible, startDay, endDay, maternityFrom, newHire,
      phepThang: leaveEligible ? 1 : 0, phepTonTruoc: leaveEligible ? phepTonTruoc : 0, notes,
    })
  }
  return out.sort((a, b) => a.order - b.order)
}

// ─── Tính từng ngày ───────────────────────────────────────────────────────────

const LEAVE_OK = /da duyet|da chinh sua/
const WORK_LEAVE = /hoc|dao tao|cong tac/ // đơn đi học / đào tạo / công tác: không tự cho công, xét theo call team + call

function leaveSymbol(l: LeaveRec, emp: EmpInfo): { sym: string; work?: boolean } | null {
  const t = norm(l.type)
  if (/nghi phep/.test(t)) return { sym: emp.leaveEligible ? 'P' : 'Ro' }
  if (/viec rieng co huong luong/.test(t)) return { sym: 'R' }
  if (/khong luong/.test(t)) return { sym: 'Ro' }
  if (/online/.test(t)) return { sym: 'ONL' }
  if (/om|bhxh/.test(t)) return { sym: 'Ô' }
  if (/thai san/.test(t)) return { sym: 'TS' }
  if (/lam bu/.test(t)) return { sym: 'B' }
  return null
}

const join = (a: string, b: string) => (a === b ? a : canonical(`${a}/${b}`))

export interface Dropped { code: string; name: string; group: DropGroup; reason: string }

export function calculate(inp: EngineInput): EmpResult[] { return calculateWithInfo(inp).results }

export function calculateWithInfo(inp: EngineInput): { results: EmpResult[]; dropped: Dropped[]; checks: Record<string, Record<number, CallCheck[]>> } {
  const rules: Rules = { ...DEFAULT_RULES, ...inp.rules }
  const { month, year } = inp
  const N = daysInMonth(month, year)
  const emps = buildEmployees(inp, rules)
  const amLatest = toMin(rules.amLatest), pmFrom = toMin(rules.pmFrom), pmTo = toMin(rules.pmTo)

  // Call "Đã duyệt" / "Đã đánh giá" / "Đã hoàn thành" luôn tính; "Hết hạn duyệt" / "Duyệt chậm-Hủy" tính hay không theo quy tắc của từng ngày (countExpired)
  const approvedSt = isApprovedStatus
  const expiredSt = isExpiredStatus
  const okStatus = (s: string, r: Rules) => approvedSt(s) || (r.countExpired && expiredSt(s))
  const callsBy = new Map<string, CallRec[]>() // đã duyệt + hết hạn duyệt (lọc lại theo quy tắc của ngày)
  for (const c of inp.calls) {
    if (!approvedSt(c.status) && !expiredSt(c.status)) continue
    const k = `${c.code}-${c.day}`
    if (!callsBy.has(k)) callsBy.set(k, [])
    callsBy.get(k)!.push(c)
  }
  const allBy = new Map<string, CallRec[]>() // mọi call (kể cả hủy / hết hạn) — để xuất file kiểm tra
  for (const c of inp.calls) { const k = `${c.code}-${c.day}`; if (!allBy.has(k)) allBy.set(k, []); allBy.get(k)!.push(c) }
  const checks: Record<string, Record<number, CallCheck[]>> = {}
  const leavesBy = new Map<string, LeaveRec[]>()
  for (const l of inp.leaves) {
    if (!LEAVE_OK.test(norm(l.status))) continue
    const k = `${l.code}-${l.day}`
    if (!leavesBy.has(k)) leavesBy.set(k, [])
    leavesBy.get(k)!.push(l)
  }
  const trainBy = new Map(inp.trainings.map(t => [`${t.code}-${t.day}`, t]))
  const roleBy = new Map<string, number>()
  for (const r of inp.roleplays) if (!/khong dat/.test(norm(r.status))) roleBy.set(`${r.code}-${r.day}`, (roleBy.get(`${r.code}-${r.day}`) ?? 0) + 1)
  const teamBy = new Map(inp.team.map(t => [t.code, t]))
  const changes = inp.ruleChanges ?? []
  // Lễ chung; lễ từ quy tắc bổ sung cộng thêm theo phạm vi từng NV (empHolidays)
  const holidays = new Set([...inp.team.flatMap(t => t.holidays), ...fixedHolidays(month, year), ...(rules.holidays ?? []).map(Number).filter(n => n >= 1 && n <= N)])
  const baseRules = rules
  const anyCallDays = new Map<string, Set<number>>() // ngày có bất kỳ call nào (mọi trạng thái)
  for (const c of inp.calls) { if (!anyCallDays.has(c.code)) anyCallDays.set(c.code, new Set()); anyCallDays.get(c.code)!.add(c.day) }
  const hasLeave = new Set(inp.leaves.map(l => l.code))
  const prevBy = new Map((inp.prev?.employees ?? []).map(e => [e.code, e]))
  const samePeriod = !!inp.prev && inp.prev.month === month && inp.prev.year === year
  const dropped: Dropped[] = []
  // Thực tập sinh (mã TTS…) không chấm — liệt kê ở "Không đưa vào bảng" (nhóm Thực tập sinh)
  const interns = new Map<string, string>()
  for (const x of [...inp.calls, ...inp.team, ...(inp.prev?.employees ?? []), ...inp.roster]) if (isInternCode(x.code) && !interns.get(x.code)) interns.set(x.code, x.name || '')
  for (const [code, name] of interns) dropped.push({ code, name: name || code, group: 'Thực tập sinh (mã TTS)', reason: 'mã NV bắt đầu TTS' })
  const meetBy = new Map<string, Half>()
  for (const m of inp.meetings) {
    const k = `${m.key}-${m.day}`
    const old = meetBy.get(k)
    meetBy.set(k, old && old !== m.half ? 'FULL' : m.half)
  }

  const results: EmpResult[] = []
  for (const emp of emps) {
    const team = teamBy.get(emp.code)
    const callDays = anyCallDays.get(emp.code) ?? new Set<number>()
    // Quy tắc bổ sung áp dụng cho NV này (theo phạm vi) → quy tắc từng ngày
    const empChanges = changes.filter(c => appliesTo(c, emp))
    const dayRules: Rules[] = Array.from({ length: N }, (_, i) => rulesForDay(baseRules, empChanges, year, month, i + 1))
    const empHolidays = new Set([...holidays, ...ruleDays(empChanges, 'holiday', month, year)])
    const ruleMeet = new Set(ruleDays(empChanges, 'meetingDay', month, year))
    const callsOf = (d: number) => (callsBy.get(`${emp.code}-${d}`) ?? []).filter(c => okStatus(c.status, dayRules[d - 1]))
    const okDay = (d: number) => callsOf(d).length > 0
    // Đã nghỉ từ tháng trước: cuối dòng bảng tháng trước để trống + tháng này không có call / call team / đơn
    const pv = prevBy.get(emp.code)
    const teamWorked = !!team && !team.noCall // call team có ghi ngày làm
    if (pv && !samePeriod && !teamWorked && !callDays.size && !hasLeave.has(emp.code) && emp.maternityFrom == null && !emp.startDay) {
      const pd = new Date(inp.prev!.year, inp.prev!.month - 1, 1)
      const work = pv.days.map((v, i) => ({ v, dow: new Date(pd.getFullYear(), pd.getMonth(), i + 1).getDay(), ok: i < daysInMonth(pd.getMonth() + 1, pd.getFullYear()) })).filter(x => x.ok && x.dow !== 0)
      if (work.slice(-5).every(x => !x.v)) { dropped.push({ code: emp.code, name: emp.name, group: 'Đã nghỉ việc', reason: 'cuối tháng trước đã để trống, tháng này không có call / call team / đơn' }); continue }
    }
    // Nghỉ việc trong tháng mà trước ngày nghỉ không có call đã duyệt / call team / đơn nào → bỏ khỏi bảng
    const quitLeave = Math.min(...(inp.leaves.filter(l => l.code === emp.code && /^nghi viec$/.test(norm(l.type)) && LEAVE_OK.test(norm(l.status))).map(l => l.day)), 99)
    const quitAt = Math.min(emp.endDay || 99, quitLeave)
    if (quitAt < 99 && !teamWorked && emp.maternityFrom == null && ![...callDays].some(d => d < quitAt && okDay(d))
      && !inp.leaves.some(l => l.code === emp.code && l.day < quitAt && !/^nghi viec$/.test(norm(l.type)))) {
      dropped.push({ code: emp.code, name: emp.name, group: 'Đã nghỉ việc', reason: `nghỉ việc ${quitAt}/${month}, trước đó trong tháng không có call / call team / đơn` }); continue
    }
    // Không có call nào trong tháng (mọi trạng thái), không có đơn, không thai sản, call team không ghi ngày làm → không đưa vào bảng (user chốt 22/12/2026)
    if (!teamWorked && !callDays.size && !hasLeave.has(emp.code) && emp.maternityFrom == null) {
      dropped.push({ code: emp.code, name: emp.name, group: 'Không có call', reason: inp.dataUntil != null ? `chưa có call nào tới ngày ${inp.dataUntil}/${month}` : team ? 'không có call, call team ghi "chưa thực hiện call"' : 'tháng này không có call nào' }); continue
    }
    // NV mới: note ghi ngày nhận việc nhưng ngày đó chưa có call nào → tính từ ngày đầu có call
    let startDay = emp.startDay
    if (startDay && !callDays.has(startDay)) {
      const first = [...callDays].filter(d => d > startDay!).sort((a, b) => a - b)[0]
      if (first) { emp.notes.push(`Note ghi nhận việc ${startDay}/${month}, ngày đầu có call ${first}/${month}`); startDay = first }
    }
    // Thai sản kéo từ trước: ngày có call đầu tiên = đi làm lại
    const workDays = Array.from({ length: N }, (_, i) => i + 1).filter(d => new Date(year, month - 1, d).getDay() !== 0)
    const backDay = emp.maternityFrom === 0 ? workDays.find(d => {
      if (!okDay(d)) return false
      const rest = workDays.filter(x => x > d)
      return !rest.length || rest.filter(okDay).length >= rest.length / 2
    }) ?? null : null
    if (backDay) emp.notes.push(`Đi làm lại sau thai sản từ ${backDay}/${month}`)
    const gk = team ? groupKey(team.group) : !inp.team.length && emp.group ? groupKey(emp.group) : '' // bảng sơ bộ (chưa có call team): nhóm lấy từ bảng trước / cột Nhóm GP của sheet
    const days: (DayCell | null)[] = []
    for (let d = 1; d <= N; d++) {
      // Quy tắc của ngày này: quy tắc tháng + quy tắc bổ sung đã có hiệu lực
      const rules = dayRules[d - 1]
      const amLatest = toMin(rules.amLatest), pmFrom = toMin(rules.pmFrom), pmTo = toMin(rules.pmTo)
      const date = new Date(year, month - 1, d)
      const dow = date.getDay()
      if (dow === 0) {
        const sun = allBy.get(`${emp.code}-${d}`)
        if (sun?.length) (checks[emp.code] ??= {})[d] = [...sun].sort((a, b) => +a.at - +b.at).map(c => [hm(c.at), c.org.slice(0, 60), c.kind, c.status, c.kind === 'BO' ? c.why ?? 'Không tính' : c.kind, 0, 0, 'Chủ nhật — không xét'])
        days.push(null); continue
      }
      const sat = dow === 6
      const half = sat ? '/2' : ''
      const why: string[] = []
      const groupMeeting = gk ? meetBy.get(`${gk}-${d}`) : undefined
      const meetRule = !groupMeeting && ruleMeet.has(d) // ngày họp / đào tạo chung nhập ở quy tắc bổ sung
      const meeting: Half | undefined = groupMeeting ?? (meetRule ? 'FULL' : undefined)
      const color = meeting ? COLORS[meeting] : undefined
      const teamMark = team ? (team.noCall ? 'chưa call' : team.off.includes(d) ? 'Ro' : team.am.includes(d) ? 'x/Ro' : team.pm.includes(d) ? 'Ro/x' : 'x') : undefined
      const cell = (v: string, extra: Partial<DayCell> = {}): DayCell => ({ v, color, why, calls: 0, team: teamMark, ...extra })

      // Loại call (giống cột "Loại call" khi chấm tay): call VP / nhà riêng chỉ tính khi có lý do
      const training = trainBy.get(`${emp.code}-${d}`)
      const roles = roleBy.get(`${emp.code}-${d}`) ?? 0
      const leaves = leavesBy.get(`${emp.code}-${d}`) ?? []
      const meetLeave = leaves.some(l => WORK_LEAVE.test(norm(l.type)) && /hop|giao ban|dao tao|tap huan|\bhoc\b|hoi thao|training/.test(norm(l.reason))) // đơn đi họp / đào tạo
      const trainOk = !!training && /\bdat\b/.test(norm(training.result)) && !/khong dat/.test(norm(training.result))
      const newHireOffice = !!emp.startDay && d < emp.startDay + rules.newHireOfficeDays + 2
      const prospectOut = (c: CallRec) => rules.excludeProspect && !!c.prospect
      const kindOf = (c: CallRec): { t: string; ok: boolean; why?: string } => {
        if (c.kind === 'BO') return { t: c.why ?? 'Không tính', ok: false, why: `${c.why ?? 'Di chuyển / thể thao / bếp ăn'} — không tính` }
        if (prospectOut(c)) return { t: 'KH khai phá', ok: false, why: 'Khách hàng khai phá — không tính (quy tắc bổ sung)' }
        if (c.kind === 'KH') return { t: 'KH', ok: true }
        const p = c.kind
        if (meeting || meetLeave) return { t: `${p} - họp nhóm`, ok: true }
        if (trainOk) return { t: `${p} - ĐT đạt`, ok: true }
        if (roles) return { t: `${p} - RPL`, ok: true }
        if (emp.isManager) return { t: `${p} - SS`, ok: true }
        if (p === 'VP' && dow === 1 && minutes(c.at) < 12 * 60) return { t: 'VP - Giao ban', ok: true }
        if (p === 'VP' && newHireOffice) return { t: 'VP - NV mới', ok: true }
        return { t: `${p} (chưa rõ lý do)`, ok: false, why: `${p === 'VP' ? 'Văn phòng' : 'Nhà riêng'}: máy không thấy họp nhóm / đào tạo / roleplay / giao ban — ${rules.vpnrNeedReason ? 'không tính' : 'vẫn tính, cần xem (khám SK, công tác…)'}` }
      }
      /** Call được tính công: mặc định mọi call trừ di chuyển / thể thao / bếp ăn; bật vpnrNeedReason thì VP / nhà riêng phải có lý do */
      const counts = (c: CallRec) => !prospectOut(c) && (rules.vpnrNeedReason ? kindOf(c).ok : c.kind !== 'BO')
      const inTime = (c: CallRec) => { const t = Math.floor(minutes(c.at)); return t < 12 * 60 ? t <= amLatest : t >= pmFrom && t <= pmTo }
      /** Ghi đánh giá từng call của ngày (dayWhy: ngày không xét call — lễ, thai sản, chưa vào làm…) */
      const record = (dayWhy?: string) => {
        const all = [...(allBy.get(`${emp.code}-${d}`) ?? [])].sort((a, b) => +a.at - +b.at)
        if (!all.length) return
        ;(checks[emp.code] ??= {})[d] = all.map(c => {
          const k = kindOf(c), st = okStatus(c.status, rules)
          const why = dayWhy ?? (!st ? (isExpiredStatus(c.status) ? `Quá hạn duyệt ("${c.status}") — không tính` : `Bị hủy / chưa duyệt ("${c.status || 'trống'}") — không tính`) : k.why ?? '')
          return [hm(c.at), c.org.slice(0, 60), c.kind, c.status, k.t, inTime(c) ? 1 : 0, st && counts(c) && !dayWhy ? 1 : 0, why]
        })
      }

      // 0. Tháng đang chạy: ngày chưa có dữ liệu để trống (tự điền khi sheet / file có call ngày đó)
      if (inp.dataUntil != null && d > inp.dataUntil) { record('Chưa tới ngày chấm'); days.push({ v: '', why: [`Chưa có dữ liệu — bảng đang chấm tới ngày ${inp.dataUntil}/${month}`], calls: 0 }); continue }
      if (inp.today && d === inp.today && d === inp.dataUntil) why.push('⏳ Hôm nay — call còn đang cập nhật, ký hiệu có thể còn đổi')
      // 1. Chưa vào làm / đã nghỉ việc (ngày vẫn có call đã duyệt thì vẫn tính)
      const notYet = !!startDay && d < startDay
      const gone = ((!!emp.endDay && d >= emp.endDay) || d >= quitLeave) && !okDay(d)
      if (notYet || gone) { record(notYet ? 'Chưa vào làm' : 'Đã nghỉ việc'); days.push({ v: '', color: COLORS.GRAY, why: [notYet ? 'Chưa vào làm' : d >= quitLeave ? 'Đơn nghỉ việc' : 'Đã nghỉ việc (theo note)'], calls: 0 }); continue }
      // 2. Ngày lễ (không phải CN)
      const onTS = emp.maternityFrom != null && d >= emp.maternityFrom && !(backDay && d >= backDay) && !okDay(d)
      if (onTS) { record('Thai sản'); why.push('Thai sản'); days.push(cell('TS' + half)); continue }
      if (empHolidays.has(d)) { record('Ngày nghỉ lễ'); why.push(emp.leaveEligible ? 'Ngày nghỉ lễ' : 'Ngày nghỉ lễ — thử việc không hưởng lễ nên tính Ro'); days.push(emp.leaveEligible ? cell('L' + half) : cell('Ro' + half, { rg: sat ? { am: 'leave' } : { am: 'leave', pm: 'leave' } })); continue }

      const calls = callsOf(d)
      const rejected = (allBy.get(`${emp.code}-${d}`) ?? []).filter(c => !okStatus(c.status, rules)).length

      // 4. Nghỉ phép / việc riêng / không lương... theo buổi
      let amLeave: { sym: string; work?: boolean } | null = null
      let pmLeave: { sym: string; work?: boolean } | null = null
      let workLeave = ''
      for (const l of leaves) {
        if (WORK_LEAVE.test(norm(l.type))) { workLeave = `Đơn "${l.type}" ${l.half === 'AM' ? 'buổi sáng' : l.half === 'PM' ? 'buổi chiều' : 'cả ngày'}${l.reason ? ` (${l.reason})` : ''}`; continue }
        const s = leaveSymbol(l, emp)
        if (!s) continue
        why.push(`Đơn "${l.type}" ${l.half === 'AM' ? 'buổi sáng' : l.half === 'PM' ? 'buổi chiều' : 'cả ngày'}${l.reason ? ` (${l.reason})` : ''}${s.sym === 'Ro' && /phep/.test(norm(l.type)) ? ' — chưa có phép (thử việc) nên tính Ro' : ''}`)
        if (l.half !== 'PM') amLeave = s
        if (l.half !== 'AM') pmLeave = s
      }
      // Kết quả đào tạo thứ 7 ghi nghỉ phép / thai sản...
      if (training && !amLeave) {
        const r = norm(training.result)
        if (/nghi phep/.test(r)) amLeave = { sym: emp.leaveEligible ? 'P' : 'Ro' }
        else if (/thai san/.test(r)) amLeave = { sym: 'TS' }
        else if (/viec rieng/.test(r)) amLeave = { sym: 'R' }
        else if (/khong luong/.test(r)) amLeave = { sym: 'Ro' }
        if (amLeave) { pmLeave = amLeave; why.push(`Điểm danh T7: ${training.result}`) }
      }

      // 5. Đánh giá call: nền = call team (app TCKH), soi call chi tiết để hạ công
      const meetLike = calls.filter(c => c.kind === 'VP' || c.kind === 'NR').length >= 2 // giao ban / họp tại VP hoặc online
      // Ngày họp nhóm / đào tạo / giao ban: vẫn xét giờ check như thường, chỉ cần ít call hơn
      const special = !!meeting || meetLeave || (meetLike && !sat) || (sat && !!training && /dat/.test(norm(training.result)))
      record()
      // Call được tính: đã duyệt, trừ di chuyển / thể thao / bếp ăn (xem counts)
      const valid = calls.filter(counts)
      const presence = counts
      const ignored = calls.length - valid.length
      const nCalls = valid.length + roles * rules.roleplayCalls
      const sorted = [...valid].sort((a, b) => +a.at - +b.at)
      const amCalls = sorted.filter(c => minutes(c.at) < 12 * 60)
      const pmCalls = sorted.filter(c => minutes(c.at) >= 12 * 60)
      const hmMin = (c: CallRec) => Math.floor(minutes(c.at)) // so theo giờ:phút như công thức Excel
      const amFirst = amCalls.find(presence)
      const amOnTime = !!amFirst && hmMin(amFirst) <= amLatest
      const pmInWin = pmCalls.some(c => presence(c) && hmMin(c) >= pmFrom && hmMin(c) <= pmTo)
      const need = emp.isManager ? 1 : special ? rules.minCallsSpecial : sat ? rules.minCallsSat : rules.minCallsDay
      const am = { n: amCalls.length, first: amCalls[0] ? hm(amCalls[0].at) : undefined }
      const pm = { n: pmCalls.length, first: pmCalls[0] ? hm(pmCalls[0].at) : undefined }

      const expCalls = inp.calls.filter(c => c.code === emp.code && c.day === d && isExpiredStatus(c.status)), expiredAll = expCalls.length
      const expLabel = expCalls.length && expCalls.every(c => /duyet cham/.test(norm(c.status))) ? 'Duyệt chậm-Hủy' : 'Hết hạn duyệt'
      const expired = rules.countExpired ? expiredAll : 0
      // Call không được tính — gom về 1 dòng theo loại: bị hủy · quá hạn duyệt · khách hàng khai phá · di chuyển / thể thao / bếp ăn
      const nProspect = calls.filter(prospectOut).length
      const nHuy = rejected - (rules.countExpired ? 0 : expiredAll)
      const outParts = [
        nHuy > 0 ? `${nHuy} bị hủy` : '',
        expiredAll && !rules.countExpired ? `${expiredAll} quá hạn duyệt ("${expLabel}")` : '',
        nProspect ? `${nProspect} khách hàng khai phá` : '',
        ignored - nProspect > 0 ? `${ignored - nProspect} ${rules.vpnrNeedReason ? 'di chuyển / thể thao / bếp ăn / VP, nhà riêng không lý do' : 'di chuyển / thể thao / bếp ăn'}` : '',
      ].filter(Boolean)
      if (outParts.length) why.push(`Call không được tính: ${outParts.join(' · ')}`)
      if (expiredAll) why.push(rules.countExpired ? `${expiredAll} call ${expLabel.toLowerCase()} (vẫn tính)` : `⚠ ${expiredAll} call "${expLabel}" chưa tính — nếu quản lý đã duyệt ngoài thì sửa tay ô này`)
      const nPending = valid.filter(c => isPendingStatus(c.status)).length
      if (nPending) why.push(`${nPending} call "Đã hoàn thành" — QL chưa đánh giá, đang tạm tính`)
      if (roles) why.push(`Roleplay ${roles} lần = +${roles * rules.roleplayCalls} call`)
      if (meetRule) why.push(`Ngày họp / đào tạo chung (quy tắc bổ sung) — chỉ cần ${rules.minCallsSpecial} call (vẫn xét giờ check)`)
      else if (meeting) why.push(`Họp nhóm ${meeting === 'AM' ? 'buổi sáng' : meeting === 'PM' ? 'buổi chiều' : 'cả ngày'} — chỉ cần ${rules.minCallsSpecial} call`)
      else if (meetLeave) why.push(`Đơn đi họp / đào tạo — chỉ cần ${rules.minCallsSpecial} call (vẫn xét giờ check)`)
      else if (meetLike && !sat) why.push(`Giao ban / họp tại VP — chỉ cần ${rules.minCallsSpecial} call (vẫn xét giờ check)`)
      if (training) why.push(`Đào tạo T7: ${training.result}`)
      why.push(`${nCalls} call (sáng ${am.n}${am.first ? ' từ ' + am.first : ''}, chiều ${pm.n}${pm.first ? ' từ ' + pm.first : ''}) — cần ${need}${emp.isManager ? ' (quản lý)' : ''}`)

      // Nền: call team; không có call team thì xét theo call
      let amOk: boolean, pmOk: boolean
      if (rules.baseOnTeam && team && !team.noCall) {
        amOk = !team.off.includes(d) && !team.pm.includes(d)
        pmOk = !team.off.includes(d) && !team.am.includes(d)
        if (!amLeave && !pmLeave) {
          if (team.off.includes(d)) why.push('Call team ghi nghỉ')
          else if (!amOk) why.push('Call team ghi nghỉ sáng')
          else if (!pmOk && !sat) why.push('Call team ghi nghỉ chiều')
        }
        if (sat) pmOk = false
      } else {
        amOk = amCalls.some(presence)
        pmOk = !sat && pmCalls.some(presence)
        if (team?.noCall) why.push('Call team: chưa thực hiện call')
      }
      if (!team && inp.team.length) why.push('Không có trong file call team — xét theo call chi tiết') // chưa có file call team nào thì chỉ báo 1 lần ở đầu bảng
      if (expired && team && !team.noCall) {
        if (!amOk && amCalls.length && amOnTime && nCalls >= need) { amOk = true; why.push('Call team ghi nghỉ sáng do call chưa duyệt kịp → vẫn tính') }
        if (!sat && !pmOk && pmInWin && nCalls >= need) { pmOk = true; why.push('Call team ghi nghỉ chiều do call chưa duyệt kịp → vẫn tính') }
      }
      // Hạ công theo quy định giờ — áp dụng cho tất cả (kể cả quản lý, ngày họp / đào tạo / giao ban)
      if (amOk && amCalls.length && !amOnTime && !amLeave) { amOk = false; why.push(`Sáng check lúc ${amFirst ? hm(amFirst.at) : am.first} — sau ${rules.amLatest}`) }
      if (amOk && !amCalls.length) { amOk = false; why.push('Sáng không có call') }
      if (!sat && pmOk && !pmInWin && !pmLeave) { pmOk = false; why.push(pmCalls.length ? `Chiều không có call trong ${rules.pmFrom}–${rules.pmTo}` : 'Chiều không có call') }
      // Buổi chỉ đạt giờ nhờ call VP / nhà riêng mà máy không thấy lý do → vẫn tính (bảng chốt cũng thường tính), ghi chú để tra
      if (!rules.vpnrNeedReason) {
        const why0 = (cs: CallRec[]) => cs.map(c => `${hm(c.at)} ${c.kind === 'VP' ? 'VP' : 'nhà riêng'}`).join(', ')
        const amOn = amCalls.filter(c => presence(c) && hmMin(c) <= amLatest)
        if (amOk && !amLeave && amOn.length && !amOn.some(c => kindOf(c).ok)) why.push(`Sáng đạt giờ nhờ call ${why0(amOn)} (máy không thấy họp / đào tạo / roleplay / giao ban) — vẫn tính; nếu không có lý do thì sửa Ro buổi sáng`)
        const pmOn = pmCalls.filter(c => presence(c) && hmMin(c) >= pmFrom && hmMin(c) <= pmTo)
        if (!sat && pmOk && !pmLeave && pmOn.length && !pmOn.some(c => kindOf(c).ok)) why.push(`Chiều đạt giờ nhờ call ${why0(pmOn)} (máy không thấy họp / đào tạo / roleplay) — vẫn tính; nếu không có lý do thì sửa Ro buổi chiều`)
      }
      // Không đủ số call: bỏ buổi có ít call hơn
      // Chỉ làm 1 buổi (buổi kia nghỉ / phép / Ro) → chỉ cần nửa số call
      const amWork = amOk && !amLeave, pmWork = pmOk && !pmLeave
      const needNow = !sat && amWork !== pmWork ? Math.ceil(need / 2) : need
      if (!rules.minCallsAffectsWork && nCalls < needNow && (amWork || pmWork)) {
        const fewer = sat ? 'Ro/2' : amWork && pmWork ? (pmCalls.length < amCalls.length ? 'x/Ro' : 'Ro/x') : amWork ? 'buổi sáng → Ro' : 'buổi chiều → Ro'
        if (!special && !emp.isManager && nCalls > 0) why.push(`⚠ Thiếu call: ${nCalls}/${needNow}${needNow < need ? ' (làm 1 buổi)' : ''} — máy chưa trừ; nếu trừ thì thường bỏ buổi ít call hơn (${fewer})`)
        else why.push(`KPI: ${nCalls}/${needNow} call — chỉ ghi chú, không trừ công`)
      }
      if (rules.minCallsAffectsWork && nCalls < needNow && (amWork || pmWork)) {
        if (sat || !nCalls) { amOk = false; pmOk = false; why.push(`Không đủ ${needNow} call → không tính`) }
        else if (amWork && pmWork) {
          if (pmCalls.length > amCalls.length) amOk = false
          else pmOk = false
          why.push(`Không đủ ${needNow} call → chỉ tính buổi ${amOk ? 'sáng' : 'chiều'} (nhiều call hơn)`)
        }
      }

      // Đào tạo T7: Đạt + check trước 9h30 mới tính; không đạt không tính
      if (sat && training && !amLeave) {
        const r = norm(training.result)
        if (/khong dat/.test(r)) { amOk = false; why.push('Đào tạo không đạt → không tính công') }
        else if (/dat/.test(r)) {
          const early = valid.some(c => hmMin(c) <= amLatest)
          amOk = early
          if (!early) why.push(`Đào tạo đạt nhưng check sau ${rules.amLatest} → không tính`)
        }
      }

      const symA = amLeave ? (amLeave.work ? 'x' : amLeave.sym) : amOk ? 'x' : 'Ro'
      const symP = pmLeave ? (pmLeave.work ? 'x' : pmLeave.sym) : pmOk ? 'x' : 'Ro'
      const v = sat ? symA + '/2' : join(symA, symP)
      if (workLeave) why.unshift(v.includes('Ro') ? `⚠ ${workLeave} — máy xét theo call team + call; nếu đúng đi học / công tác thì sửa tay` : `${workLeave} — đã đủ công theo call`)
      // Nhóm lý do của buổi bị Ro (xét lần lượt: nghỉ → đào tạo T7 không đạt → không có call → call không được tính → sai giờ → call team ghi nghỉ → khác)
      const halfGroup = (isAm: boolean): ReasonGroup => {
        if (isAm ? amLeave : pmLeave) return 'leave'
        if (isAm && sat && training && /khong dat/.test(norm(training.result))) return 'other'
        const any = (allBy.get(`${emp.code}-${d}`) ?? []).some(c => (minutes(c.at) < 12 * 60) === isAm)
        if (!any) return 'nocall'
        const ok = isAm ? amCalls : pmCalls // call được tính (trạng thái + loại)
        if (!ok.length) return 'notcount'
        if (!(isAm ? ok.some(c => hmMin(c) <= amLatest) : ok.some(c => hmMin(c) >= pmFrom && hmMin(c) <= pmTo))) return 'time'
        if (rules.baseOnTeam && team && !team.noCall && (team.off.includes(d) || (isAm ? team.pm.includes(d) : team.am.includes(d)))) return 'leave'
        return 'other'
      }
      const rg: CellReasons = {}
      if (symA === 'Ro') rg.am = halfGroup(true)
      if (!sat && symP === 'Ro') rg.pm = halfGroup(false)
      days.push(cell(v, { am, pm, calls: nCalls, ...(rg.am || rg.pm ? { rg } : {}) }))
    }
    // Cả tháng đều chưa vào làm / đã nghỉ → bỏ khỏi bảng
    if (days.every(c => !c || (c.v === '' && c.color === COLORS.GRAY))) { dropped.push({ code: emp.code, name: emp.name, group: 'Đã nghỉ việc', reason: 'đã nghỉ việc trước ngày làm việc đầu tháng' }); continue }
    results.push({ emp, days })
  }
  return { results, dropped, checks }
}

// ─── Tổng hợp cuối hàng: đúng như công thức COUNTIFS của bảng mẫu ───────────

type SumKey = 'X' | 'P' | 'ONL' | 'CL' | 'Ro' | 'R' | 'L' | 'T' | 'CT' | 'TS' | 'O'
const H = 0.5
/** Trọng số từng ký hiệu theo công thức cột AJ..AT của bảng mẫu (ký hiệu ngoài bảng → Excel không đếm) */
export const SYMBOL_WEIGHTS: Record<string, Partial<Record<SumKey, number>>> = {
  'x': { X: 1 }, 'x/2': { X: H }, 'x/Ro': { X: H, Ro: H }, 'Ro/x': { X: H, Ro: H },
  'x/P': { X: H, P: H }, 'P/x': { X: H, P: H },
  'B': { X: 1 }, 'B/2': { X: H }, 'B/Ro': { X: H }, 'Ro/B': { X: H }, 'B/P': { X: H, P: H }, 'P/B': { X: H, P: H },
  'x/ONL': { X: H, ONL: H }, 'ONL/x': { X: H, ONL: H }, 'x/R': { X: H, R: H },
  'P': { P: 1 }, 'P/2': { P: H }, 'P/Ro': { P: H, Ro: H }, 'Ro/P': { P: H, Ro: H },
  'ONL': { ONL: 1 }, 'ONL/2': { ONL: H }, 'ONL/Ro': { ONL: H }, 'Ro/ONL': { ONL: H },
  'CL': { CL: 1 }, 'CL/2': { CL: H },
  'Ro': { Ro: 1 }, 'Ro/2': { Ro: H },
  'R': { R: 1 }, 'R/2': { R: H },
  'L': { L: 1 }, 'L/2': { L: H }, 'T': { T: 1 }, 'T/2': { T: H }, 'CT': { CT: 1 }, 'CT/2': { CT: H },
  'TS': { TS: 1 }, 'TS/2': { TS: H }, 'Ô': { O: 1 }, 'Ô/2': { O: H },
}

/** Ghép sáng/chiều theo đúng ký hiệu có trong công thức (VD "R/x" → "x/R") */
export function canonical(v: string): string {
  if (SYMBOL_WEIGHTS[v]) return v
  const parts = v.split('/')
  if (parts.length === 2 && parts[1] !== '2') { const f = `${parts[1]}/${parts[0]}`; if (SYMBOL_WEIGHTS[f]) return f }
  return v
}

export function summarize(days: (string | null | undefined)[]) {
  const s: Record<SumKey, number> = { X: 0, P: 0, ONL: 0, CL: 0, Ro: 0, R: 0, L: 0, T: 0, CT: 0, TS: 0, O: 0 }
  const unknown: string[] = []
  for (const raw of days) {
    const v = (raw ?? '').replace(/\s+/g, '')
    if (!v) continue
    const w = SYMBOL_WEIGHTS[v]
    if (!w) { unknown.push(v); continue }
    for (const k in w) s[k as SumKey] += w[k as SumKey]!
  }
  const TG = s.X
  return { ...s, TG, Tong: TG + s.P + s.L + s.T + s.R + s.ONL + s.CT, unknown }
}
