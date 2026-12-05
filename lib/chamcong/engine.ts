// Bộ máy tính công GP: từ call chi tiết + call team + nghỉ phép + họp nhóm/đào tạo/roleplay + note nhân sự
// → ký hiệu từng ô ngày (x, x/Ro, Ro/x, Ro, P, P/x, x/P, R, TS, ... ; thứ 7 là nửa công: x/2, Ro/2, P/2)
// kèm màu họp nhóm và lý do cho từng ô để người chấm kiểm tra / sửa tay.
import { groupKey, type CallRec, type Half, type LeaveRec, type Meeting, type NoteData, type PrevSheet, type Roleplay, type RosterRec, type TeamRec, type Training } from './parsers'
import { hm, minutes, norm } from './xl'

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
}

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
  const add = (c: string) => { if (c && !codes.includes(c)) codes.push(c) }
  prev?.employees.forEach(e => add(e.code))
  roster.filter(r => r.status).forEach(r => add(r.code))
  note?.newHires.filter(h => inMonth(h.date) || (h.date && h.date < first)).forEach(h => {
    const t = teamBy.get(h.code)
    if (t && /gp/i.test(t.group + ' ' + t.position)) add(h.code)
  })

  const quitBy = new Map((note?.quits ?? []).map(q => [q.code, q.date]))
  const out: EmpInfo[] = []
  for (const code of codes) {
    const p = prevBy.get(code), r = rosterBy.get(code), t = teamBy.get(code)
    const quit = quitBy.get(code) ?? null
    if (quit && quit < first) continue // đã nghỉ trước kỳ
    const notes: string[] = []
    let status = r?.status || p?.status || 'Chính thức'
    const tv = note?.tvLai.find(x => x.code === code)
    if (tv && tv.date && tv.date <= last) status = 'Thử việc lại'
    const off = note?.official.find(x => x.code === code)
    if (off && off.date && off.date <= last && !/thu viec lai/.test(norm(status))) { if (norm(status) !== 'chinh thuc') notes.push(`Lên chính thức từ ${off.date.getDate()}/${off.date.getMonth() + 1}`); status = 'Chính thức' }
    const hire = note?.newHires.find(x => x.code === code)
    const startDay = hire && inMonth(hire.date) ? hire.date!.getDate() : null
    if (startDay) notes.push(`NV mới, nhận việc ${startDay}/${month}`)
    const endDay = quit && inMonth(quit) ? quit.getDate() : null
    if (endDay) notes.push(`Nghỉ việc ${endDay}/${month}`)
    const ts = note?.maternity.find(x => x.code === code)
    const prevTS = !samePeriod && !!p && /^TS/.test([...p.days].reverse().find(v => v) ?? '')
    const maternityFrom = ts ? (ts.date && inMonth(ts.date) ? ts.date.getDate() : ts.date && ts.date < first ? 0 : null) : prevTS ? 0 : null
    if (maternityFrom != null) notes.push(maternityFrom ? `Thai sản từ ${maternityFrom}/${month}` : 'Đang thai sản' + (ts?.note ? ` (${ts.note})` : ''))
    const position = t?.position ?? ''
    const province = (r?.province ?? '').trim()
    const hasOffice = rules.officeProvinces.some(pv => norm(pv) === norm(province))
    const isManager = isManagerPos(position) || (!!t && nameKey(groupKey(t.group)) === nameKey(t.name))
    // Phép: chính thức / TV lại (có phép ở bảng trước) mới có
    const s = norm(status)
    const join = inp.joinDates?.[code]
    const underYear = !!join && (last.getTime() - join.getTime()) / 86400000 < 365
    const leaveEligible = s === 'chinh thuc' || (s === 'thu viec lai' && !underYear)
    if (s === 'thu viec lai') notes.push(underYear ? 'TV lại < 1 năm: không tính phép, lễ' : 'TV lại > 1 năm: có phép như chính thức')
    const phepTonTruoc = samePeriod ? p?.phepTonTruoc ?? 0 : p?.phepTonSau ?? 0
    out.push({
      code, name: p?.name || r?.name || t?.name || code, order: p?.order ?? 1000 + out.length, group: t?.group ?? '', position, status,
      province, hasOffice, isManager, leaveEligible, startDay, endDay, maternityFrom,
      phepThang: leaveEligible ? 1 : 0, phepTonTruoc: leaveEligible ? phepTonTruoc : 0, notes,
    })
  }
  return out.sort((a, b) => a.order - b.order)
}

// ─── Tính từng ngày ───────────────────────────────────────────────────────────

const LEAVE_OK = /da duyet|da chinh sua/

function leaveSymbol(l: LeaveRec, emp: EmpInfo): { sym: string; work?: boolean } | null {
  const t = norm(l.type)
  if (/nghi phep/.test(t)) return { sym: emp.leaveEligible ? 'P' : 'Ro' }
  if (/viec rieng co huong luong/.test(t)) return { sym: 'R' }
  if (/khong luong/.test(t)) return { sym: 'Ro' }
  if (/online/.test(t)) return { sym: 'ONL' }
  if (/om|bhxh/.test(t)) return { sym: 'Ô' }
  if (/thai san/.test(t)) return { sym: 'TS' }
  if (/hoc|dao tao|cong tac/.test(t)) return { sym: 'x', work: true }
  if (/lam bu/.test(t)) return { sym: 'B' }
  return null
}

const join = (a: string, b: string) => (a === b ? a : canonical(`${a}/${b}`))

export function calculate(inp: EngineInput): EmpResult[] {
  const rules: Rules = { ...DEFAULT_RULES, ...inp.rules }
  const { month, year } = inp
  const N = daysInMonth(month, year)
  const emps = buildEmployees(inp, rules)
  const amLatest = toMin(rules.amLatest), pmFrom = toMin(rules.pmFrom), pmTo = toMin(rules.pmTo)

  const callsBy = new Map<string, CallRec[]>()
  const okStatus = (s: string) => /da duyet/.test(norm(s)) || (rules.countExpired && /het han duyet/.test(norm(s)))
  for (const c of inp.calls) {
    if (!okStatus(c.status)) continue
    const k = `${c.code}-${c.day}`
    if (!callsBy.has(k)) callsBy.set(k, [])
    callsBy.get(k)!.push(c)
  }
  const rejectedBy = new Map<string, number>()
  for (const c of inp.calls) if (!okStatus(c.status)) rejectedBy.set(`${c.code}-${c.day}`, (rejectedBy.get(`${c.code}-${c.day}`) ?? 0) + 1)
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
  const holidays = new Set(inp.team.flatMap(t => t.holidays))
  const meetBy = new Map<string, Half>()
  for (const m of inp.meetings) {
    const k = `${m.key}-${m.day}`
    const old = meetBy.get(k)
    meetBy.set(k, old && old !== m.half ? 'FULL' : m.half)
  }

  return emps.map(emp => {
    const team = teamBy.get(emp.code)
    const gk = team ? groupKey(team.group) : ''
    const quitLeave = Math.min(...(inp.leaves.filter(l => l.code === emp.code && /^nghi viec$/.test(norm(l.type)) && LEAVE_OK.test(norm(l.status))).map(l => l.day)), 99)
    const days: (DayCell | null)[] = []
    for (let d = 1; d <= N; d++) {
      const date = new Date(year, month - 1, d)
      const dow = date.getDay()
      if (dow === 0) { days.push(null); continue }
      const sat = dow === 6
      const half = sat ? '/2' : ''
      const why: string[] = []
      const meeting = gk ? meetBy.get(`${gk}-${d}`) : undefined
      const color = meeting ? COLORS[meeting] : undefined
      const teamMark = team ? (team.noCall ? 'chưa call' : team.off.includes(d) ? 'Ro' : team.am.includes(d) ? 'x/Ro' : team.pm.includes(d) ? 'Ro/x' : 'x') : undefined
      const cell = (v: string, extra: Partial<DayCell> = {}): DayCell => ({ v, color, why, calls: 0, team: teamMark, ...extra })

      // 1. Chưa vào làm / đã nghỉ việc
      if ((emp.startDay && d < emp.startDay) || (emp.endDay && d >= emp.endDay) || d >= quitLeave) { days.push({ v: '', color: COLORS.GRAY, why: [emp.startDay && d < emp.startDay ? 'Chưa vào làm' : d >= quitLeave ? 'Đơn nghỉ việc' : 'Đã nghỉ việc (theo note)'], calls: 0 }); continue }
      // 2. Ngày lễ (không phải CN)
      if (holidays.has(d)) { why.push('Ngày nghỉ lễ'); days.push(cell(emp.leaveEligible ? 'L' + half : 'Ro' + half)); continue }

      const calls = callsBy.get(`${emp.code}-${d}`) ?? []
      const rejected = rejectedBy.get(`${emp.code}-${d}`) ?? 0
      const leaves = leavesBy.get(`${emp.code}-${d}`) ?? []
      const training = trainBy.get(`${emp.code}-${d}`)
      const roles = roleBy.get(`${emp.code}-${d}`) ?? 0

      // 3. Thai sản (không có call ngày đó)
      if (emp.maternityFrom != null && d >= emp.maternityFrom && !calls.length) { why.push('Thai sản'); days.push(cell('TS' + half)); continue }

      // 4. Nghỉ phép / việc riêng / không lương... theo buổi
      let amLeave: { sym: string; work?: boolean } | null = null
      let pmLeave: { sym: string; work?: boolean } | null = null
      for (const l of leaves) {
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
      const special = !!meeting || (sat && !!training && /dat/.test(norm(training.result)))
      const newHireOffice = !!emp.startDay && d < emp.startDay + rules.newHireOfficeDays + 2
      const allowHome = !emp.hasOffice || rules.homeMeetingGroups.some(g => norm(g) && gk.includes(norm(g)))
      const valid = calls.filter(c => c.kind !== 'BO')
      // Giờ có mặt: call đầu buổi ở bất kỳ đâu (KH / VP / nhà riêng), trừ di chuyển, thể thao, bếp ăn
      const presence = (c: CallRec) => c.kind !== 'BO'
      void allowHome; void newHireOffice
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

      const expiredAll = inp.calls.filter(c => c.code === emp.code && c.day === d && /het han duyet/.test(norm(c.status))).length
      const expired = rules.countExpired ? expiredAll : 0
      if (rejected - (rules.countExpired ? 0 : expiredAll) > 0) why.push(`${rejected - (rules.countExpired ? 0 : expiredAll)} call bị hủy (không tính)`)
      if (expiredAll) why.push(rules.countExpired ? `${expiredAll} call hết hạn duyệt (vẫn tính)` : `⚠ ${expiredAll} call "Hết hạn duyệt" chưa tính — nếu quản lý đã duyệt ngoài thì sửa tay ô này`)
      if (ignored) why.push(`${ignored} call di chuyển / thể thao / bếp ăn (không tính)`)
      if (roles) why.push(`Roleplay ${roles} lần = +${roles * rules.roleplayCalls} call`)
      if (meeting) why.push(`Họp nhóm ${meeting === 'AM' ? 'buổi sáng' : meeting === 'PM' ? 'buổi chiều' : 'cả ngày'} — chỉ cần ${rules.minCallsSpecial} call`)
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
      if (!team) why.push('Không có trong file call team — xét theo call chi tiết')
      if (expired && team && !team.noCall) {
        if (!amOk && amCalls.length && amOnTime && nCalls >= need) { amOk = true; why.push('Call team ghi nghỉ sáng do call chưa duyệt kịp → vẫn tính') }
        if (!sat && !pmOk && pmInWin && nCalls >= need) { pmOk = true; why.push('Call team ghi nghỉ chiều do call chưa duyệt kịp → vẫn tính') }
      }
      // Hạ công theo quy định giờ
      if (amOk && amCalls.length && !amOnTime && !amLeave && !emp.isManager) { amOk = false; why.push(`Sáng check lúc ${amFirst ? hm(amFirst.at) : am.first} — sau ${rules.amLatest}`) }
      if (amOk && !amCalls.length && !emp.isManager) { amOk = false; why.push('Sáng không có call') }
      if (!sat && pmOk && !pmInWin && !pmLeave && !emp.isManager) { pmOk = false; why.push(pmCalls.length ? `Chiều không có call trong ${rules.pmFrom}–${rules.pmTo}` : 'Chiều không có call') }
      // Không đủ số call: bỏ buổi có ít call hơn
      if (!rules.minCallsAffectsWork && nCalls < need && (amOk || pmOk)) why.push(`KPI: ${nCalls}/${need} call — chỉ ghi chú, không trừ công`)
      if (rules.minCallsAffectsWork && nCalls < need && (amOk || pmOk)) {
        if (sat || !nCalls) { amOk = false; pmOk = false; why.push(`Không đủ ${need} call → không tính`) }
        else if (amOk && pmOk) {
          if (pmCalls.length > amCalls.length) amOk = false
          else pmOk = false
          why.push(`Không đủ ${need} call → chỉ tính buổi ${amOk ? 'sáng' : 'chiều'} (nhiều call hơn)`)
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

      let v: string
      if (sat) {
        v = (amLeave ? (amLeave.work ? 'x' : amLeave.sym) : amOk ? 'x' : 'Ro') + '/2'
      } else {
        const a = amLeave ? (amLeave.work ? 'x' : amLeave.sym) : amOk ? 'x' : 'Ro'
        const p = pmLeave ? (pmLeave.work ? 'x' : pmLeave.sym) : pmOk ? 'x' : 'Ro'
        v = join(a, p)
      }
      days.push(cell(v, { am, pm, calls: nCalls }))
    }
    return { emp, days }
  })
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
