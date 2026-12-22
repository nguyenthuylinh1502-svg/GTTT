// Đọc các file đầu vào chấm công GP. Nhận loại file theo NỘI DUNG (tiêu đề cột / tên sheet), không phụ thuộc tên file.
import type { WorkBook } from 'xlsx'
import { col, dayList, empCode, findHeader, norm, parseDate, readBook, rows, str, type Row } from './xl'

export type FileKind = 'CALL_DETAIL' | 'CALL_TEAM' | 'LEAVE' | 'NOTE' | 'KQGP' | 'ROSTER' | 'PREV_SHEET'
export const KIND_LABEL: Record<FileKind, string> = {
  CALL_DETAIL: 'Call chi tiết (Báo cáo call nhân viên)',
  CALL_TEAM: 'Call team / Chấm công app (TCKH)',
  LEAVE: 'Đăng ký lịch làm việc / nghỉ phép',
  NOTE: 'Note nhân sự KDHN',
  KQGP: 'Kết quả GP (họp nhóm, điểm danh T7, roleplay)',
  ROSTER: 'Thông tin nhân sự / địa chỉ nhà riêng',
  PREV_SHEET: 'Bảng chấm công (tháng trước / mẫu)',
}

export type CallKind = 'KH' | 'VP' | 'NR' | 'BO'
export interface CallRec { code: string; name: string; at: Date; day: number; org: string; orgCode: string; task: string; note: string; status: string; kind: CallKind; why?: string; prospect?: boolean /* tổ chức "Khách hàng khai phá" */; position?: string /* chức danh NV (sheet có cột Chức danh) */; group?: string /* nhóm (sheet có cột Nhóm GP) */ }
export interface TeamRec { code: string; name: string; position: string; group: string; am: number[]; pm: number[]; off: number[]; holidays: number[]; noCall: boolean }
export type Half = 'AM' | 'PM' | 'FULL'
export interface LeaveRec { id: string; code: string; name: string; group: string; type: string; day: number; half: Half; status: string; reason: string }
export interface NoteData {
  newHires: { code: string; name: string; date: Date | null }[]
  tvLai: { code: string; name: string; date: Date | null }[]
  maternity: { code: string; name: string; date: Date | null; note: string }[]
  official: { code: string; name: string; date: Date | null }[]
  quits: { code: string; name: string; date: Date | null }[]
}
export interface Meeting { group: string; key: string; day: number; half: Half }
export interface Training { code: string; name: string; day: number; result: string }
export interface Roleplay { code: string; name: string; day: number; status: string }
export interface RosterRec { code: string; name: string; status?: string; province?: string; address?: string; email?: string }
export interface PrevEmp { code: string; name: string; order: number; status: string; phepThang: number | null; phepTonTruoc: number | null; phepTonSau: number | null; days: string[]; group?: string; position?: string; province?: string /* có khi lấy từ bảng trên web */ }
export interface PrevSheet { month: number; year: number; employees: PrevEmp[] }

// ─── Nhận loại file ───────────────────────────────────────────────────────────

function headerOf(wb: WorkBook, pats: RegExp[], minHits: number) {
  for (const n of wb.SheetNames) {
    const rs = rows(wb.Sheets[n])
    const h = findHeader(rs, pats, minHits)
    if (h >= 0) return { sheet: n, rs, h }
  }
  return null
}

export function detectKinds(buf: Buffer): FileKind[] {
  let wb: WorkBook
  try { wb = readBook(buf) } catch { return [] }
  const kinds: FileKind[] = []
  const names = wb.SheetNames.map(norm)
  if (wb.SheetNames.some(n => callHeader(rows(wb.Sheets[n])).h >= 0)) kinds.push('CALL_DETAIL')
  if (headerOf(wb, [/ngay lam buoi sang/, /ngay lam buoi chieu/, /ngay nghi/, /ma nhan vien/], 3)) kinds.push('CALL_TEAM')
  if (headerOf(wb, [/ma phieu/, /loai nghi/, /so buoi nghi/, /ngay nghi/], 3)) kinds.push('LEAVE')
  if (names.some(n => /hop nhom|diem danh|role ?play|^role/.test(n))) kinds.push('KQGP')
  const first = rows(wb.Sheets[wb.SheetNames[0]]).slice(0, 12).flat().map(norm).join(' | ')
  if (/bang cham cong/.test(first) && /ma nv/.test(first)) kinds.push('PREV_SHEET')
  const all = wb.SheetNames.flatMap(n => rows(wb.Sheets[n]).slice(0, 120).map(r => norm(r[0]))).join(' | ')
  if (!kinds.length && /thu viec lai/.test(all) && /(thai san|nghi viec|nhan vien moi)/.test(all)) kinds.push('NOTE')
  if (!kinds.length && headerOf(wb, [/^ma nv$|ma nhan vien/, /ten nv|ho va ten|ho ten/], 2)) kinds.push('ROSTER')
  return kinds
}

// ─── Call chi tiết ────────────────────────────────────────────────────────────

/** Từ khóa nhận call tại văn phòng công ty (cấu hình CC_OFFICE_KEYWORDS trong .env, cách nhau dấu phẩy; "^abc" = bắt đầu bằng abc) */
const officeKeywords = () => (process.env.CC_OFFICE_KEYWORDS || '^van phong').split(',').map(k => norm(k)).filter(Boolean)

/** Phân loại call: KH (khách hàng) | VP (văn phòng công ty) | NR (nhà riêng) | BO (không tính: di chuyển, thể thao, bếp ăn) */
export function classifyCall(org: string, orgCode: string, note: string, task: string): { kind: CallKind; why?: string } {
  const o = norm(org), n = norm(note), t = norm(task)
  if (/di chuyen/.test(n)) return { kind: 'BO', why: 'Di chuyển' }
  if (/the thao/.test(o + ' ' + n + ' ' + t)) return { kind: 'BO', why: 'Thể thao' }
  if (/bep an/.test(o + ' ' + n + ' ' + t)) return { kind: 'BO', why: 'Bếp ăn' }
  if (/rieng/.test(o)) return { kind: 'NR' }
  if (/^vp/i.test(orgCode) || officeKeywords().some(k => (k.startsWith('^') ? o.startsWith(k.slice(1)) : o.includes(k)))) return { kind: 'VP' }
  return { kind: 'KH' }
}

/** Trạng thái call được tính: "Đã duyệt" (báo cáo call) · "Đã đánh giá" (sheet, QL đã đánh giá) · "Đã hoàn thành" (sheet, chưa đánh giá — tạm tính) */
export const isApprovedStatus = (s: string) => /da duyet|da danh gia|da hoan thanh/.test(norm(s))
/** Call chưa QL đánh giá (sheet: "Đã hoàn thành") — vẫn tạm tính, ghi chú để biết */
export const isPendingStatus = (s: string) => /da hoan thanh/.test(norm(s))
/** Quá hạn duyệt: "Hết hạn duyệt" (báo cáo call) · "Duyệt chậm-Hủy" (sheet) — tính hay không theo quy tắc countExpired */
export const isExpiredStatus = (s: string) => /het han duyet|duyet cham/.test(norm(s))

/** Thực tập sinh (mã NV bắt đầu "TTS") — không chấm công (user chốt 22/12/2026) */
export const isInternCode = (code: string) => /^tts/i.test(String(code ?? '').trim())

/** Call ở tổ chức "Khách hàng khai phá" (tìm khách mới) — có quy tắc riêng (excludeProspect) */
export const isProspectOrg = (org: string) => /khai pha/.test(norm(org))

/** Dòng tiêu đề của file call chi tiết. Nhận 2 dạng:
 *  A — "Báo cáo call nhân viên": Thời gian check In (ngày + giờ), Mã nhân viên, Tên tổ chức, Trạng thái…
 *  B — sheet "DL call hàng ngày": Ngày + Giờ check-in tách 2 cột, Mã nhân viên, Họ tên NV… */
export function callHeader(rs: Row[]): { h: number; fmt: 'A' | 'B' | null } {
  const a = findHeader(rs, [/thoi gian check ?-?in/, /ma nhan vien/, /ten to chuc/, /trang thai/], 3)
  if (a >= 0) return { h: a, fmt: 'A' }
  for (let i = 0; i < Math.min(rs.length, 30); i++) {
    const c = rs[i].map(norm)
    if (c.some(x => /^gio check ?-?in$/.test(x)) && c.some(x => /^ngay( check ?-?in)?$/.test(x)) && c.some(x => /^ma nhan vien$|^ma nv$/.test(x))) return { h: i, fmt: 'B' }
  }
  return { h: -1, fmt: null }
}

/** Cột của file call chi tiết (-1 = không có) */
function callCols(H: Row) {
  return {
    code: col(H, /^ma nhan vien$/, /ma nhan vien/, /^ma nv$/),
    name: col(H, /^ten nhan vien$/, /ten nhan vien/, /^ho ten nv$/, /^ho (va )?ten/),
    org: col(H, /^ten to chuc$/, /ten to chuc/, /khach hang to chuc/, /^to chuc$/, /^ten don vi$/, /^don vi\b/, /^ten co so$/, /^ten nha thuoc$/, /^nha thuoc$/),
    orgCode: col(H, /^ma to chuc$/, /^ma don vi$/),
    cust: col(H, /^loai khach hang$/, /^ten khach hang$/, /^khach hang$/),
    at: col(H, /^thoi gian check ?-?in$/, /thoi gian check ?-?in/),
    date: col(H, /^ngay$/, /^ngay check ?-?in$/),
    time: col(H, /^gio check ?-?in$/),
    status: col(H, /^trang thai$/, /^trang thai duyet$/, /^tinh trang duyet$/),
    note: col(H, /^ghi chu$/, /^ghi chu/, /^noi dung$/, /^noi dung/),
    task: col(H, /^ten nhiem vu$/, /nhiem vu/),
    kind: col(H, /^loai call$/),
    pos: col(H, /^chuc danh$/, /^chuc vu$/, /^vi tri$/),
    group: col(H, /^nhom( gp)?$/, /^ten nhom$/),
  }
}

/** Giờ trong ô: "09:02:35" hoặc số Excel (phần lẻ của ngày) → giây trong ngày */
function timeOfDay(v: unknown): number | null {
  if (typeof v === 'number') { const f = v % 1; return f > 0 || v === 0 ? Math.round(f * 86400) : null }
  const m = String(v ?? '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/)
  return m ? +m[1] * 3600 + +m[2] * 60 + +(m[3] ?? 0) : null
}

/** Mô tả cấu trúc file call: dạng, cột còn thiếu (để báo cho người dùng), tiêu đề đọc được */
export function callFileInfo(buf: Buffer): { fmt: 'A' | 'B' | null; missing: string[]; headers: string[] } {
  const wb = readBook(buf)
  let first: string[] = []
  for (const n of wb.SheetNames) {
    const rs = rows(wb.Sheets[n])
    if (!first.length) first = (rs.find(r => r.filter(v => str(v)).length >= 3) ?? []).map(str).filter(Boolean)
    const { h, fmt } = callHeader(rs)
    if (h < 0) continue
    const c = callCols(rs[h])
    const missing: string[] = []
    if (c.org < 0) missing.push('Tên tổ chức (không phân loại được VP / nhà riêng / khai phá)')
    if (c.status < 0) missing.push('Trạng thái (coi mọi call là Đã duyệt)')
    return { fmt, missing, headers: rs[h].map(str).filter(Boolean) }
  }
  return { fmt: null, missing: [], headers: first }
}

/** Đọc call chi tiết của 1 tháng */
export function parseCallDetail(buf: Buffer, month: number, year: number): CallRec[] {
  return parseCallDetailAll(buf).filter(c => c.at.getMonth() + 1 === month && c.at.getFullYear() === year)
}

/** Số call theo tháng có trong file ("2026-12" → 1234) — để báo khi sheet không có tháng cần lấy */
export function callMonths(buf: Buffer): Record<string, number> {
  const out: Record<string, number> = {}
  for (const c of parseCallDetailAll(buf)) { const k = `${c.at.getFullYear()}-${String(c.at.getMonth() + 1).padStart(2, '0')}`; out[k] = (out[k] ?? 0) + 1 }
  return out
}

/** Đọc mọi call trong file (mọi tháng) */
export function parseCallDetailAll(buf: Buffer): CallRec[] {
  const wb = readBook(buf)
  const out: CallRec[] = []
  for (const n of wb.SheetNames) {
    const rs = rows(wb.Sheets[n])
    const { h } = callHeader(rs)
    if (h < 0) continue
    const c = callCols(rs[h])
    const v = (r: Row, i: number) => (i >= 0 ? str(r[i]) : '')
    for (const r of rs.slice(h + 1)) {
      const code = empCode(r[c.code])
      let at: Date | null = null
      if (c.at >= 0) at = parseDate(r[c.at])
      else if (c.date >= 0) {
        // Dạng B: ngày + giờ check-in ở 2 cột
        const d = parseDate(r[c.date]), t = timeOfDay(r[c.time])
        if (d && t != null) at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60)
      }
      if (!code || !at) continue
      const org = v(r, c.org), orgCode = v(r, c.orgCode), note = v(r, c.note), task = v(r, c.task)
      const cls = classifyCall(org, orgCode, note, task)
      // File có cột "Loại call" ghi sẵn → dùng cột đó (trừ call không tính: di chuyển / thể thao / bếp ăn)
      const lk = c.kind >= 0 ? norm(r[c.kind]) : ''
      // "Hành chính/Văn phòng" (sheet) gồm cả VP công ty và nhà riêng → tổ chức có chữ "riêng" vẫn là nhà riêng
      if (cls.kind !== 'BO' && lk) cls.kind = /^van phong|^hanh chinh/.test(lk) ? (cls.kind === 'NR' && /^hanh chinh/.test(lk) ? 'NR' : 'VP') : /^nha rieng/.test(lk) ? 'NR' : /^khach hang/.test(lk) ? 'KH' : cls.kind
      const prospect = isProspectOrg(org) || /khach hang khai pha/.test(norm(v(r, c.cust)))
      // Sheet không có cột trạng thái (dạng B) → coi như đã duyệt (file mô tả sẽ báo thiếu cột)
      const status = c.status >= 0 ? str(r[c.status]) : 'Đã duyệt'
      const pos = v(r, c.pos), grp = v(r, c.group).split(',')[0].trim()
      out.push({ code, name: v(r, c.name), at, day: at.getDate(), org, orgCode, task, note, status, ...cls, ...(prospect ? { prospect: true } : {}), ...(pos ? { position: pos } : {}), ...(grp ? { group: grp } : {}) })
    }
  }
  return out
}

// ─── Call team (app TCKH) ─────────────────────────────────────────────────────

export function parseCallTeam(buf: Buffer, month: number): TeamRec[] {
  const wb = readBook(buf)
  const out: TeamRec[] = []
  for (const n of wb.SheetNames) {
    const rs = rows(wb.Sheets[n])
    const h = findHeader(rs, [/ngay lam buoi sang/, /ngay lam buoi chieu/, /ngay nghi/, /ma nhan vien/], 3)
    if (h < 0) continue
    const H = rs[h]
    const c = {
      code: col(H, /^ma nhan vien$/), name: col(H, /^ten nhan vien$/), pos: col(H, /^vi tri$/), group: col(H, /^nhom$/),
      am: col(H, /^ngay lam buoi sang$/), pm: col(H, /^ngay lam buoi chieu$/), off: col(H, /^ngay nghi$/), hol: col(H, /nghi le/),
    }
    for (const r of rs.slice(h + 1)) {
      const code = empCode(r[c.code])
      if (!code) continue
      const offRaw = str(r[c.off])
      out.push({
        code, name: str(r[c.name]), position: str(r[c.pos]), group: str(r[c.group]),
        am: dayList(r[c.am], month), pm: dayList(r[c.pm], month), off: dayList(offRaw, month),
        holidays: c.hol >= 0 ? dayList(r[c.hol], month) : [], noCall: /chua thuc hien call/.test(norm(offRaw)),
      })
    }
  }
  return out
}

// ─── Đăng ký lịch làm việc / nghỉ phép ───────────────────────────────────────

export function parseLeaves(buf: Buffer, month: number, year: number): LeaveRec[] {
  const wb = readBook(buf)
  const seen = new Map<string, LeaveRec>()
  for (const n of wb.SheetNames) {
    const rs = rows(wb.Sheets[n])
    const h = findHeader(rs, [/ma phieu/, /loai nghi/, /so buoi nghi/, /ngay nghi/], 3)
    if (h < 0) continue
    const H = rs[h]
    const c = {
      id: col(H, /^ma phieu$/), group: col(H, /^nhom$/), code: col(H, /^ma nhan vien$/), name: col(H, /^nhan vien$/),
      type: col(H, /^loai$/), date: col(H, /^ngay nghi$/), half: col(H, /^loai nghi$/), reason: col(H, /^ly do$/), status: col(H, /^trang thai$/), start: col(H, /^bat dau$/),
    }
    for (const r of rs.slice(h + 1)) {
      const code = empCode(r[c.code])
      const d = parseDate(r[c.date]) ?? parseDate(r[c.start])
      if (!code || !d || d.getMonth() + 1 !== month || d.getFullYear() !== year) continue
      const hv = norm(r[c.half])
      const rec: LeaveRec = {
        id: `${str(r[c.id]) || code + '-' + norm(r[c.type])}-${d.getDate()}-${norm(r[c.half])}`, code, name: str(r[c.name]), group: str(r[c.group]),
        type: str(r[c.type]), day: d.getDate(), half: /sang/.test(hv) ? 'AM' : /chieu/.test(hv) ? 'PM' : 'FULL',
        status: str(r[c.status]), reason: str(c.reason >= 0 ? r[c.reason] : ''),
      }
      seen.set(rec.id, rec)
    }
  }
  return [...seen.values()]
}

// ─── Note KDHN ────────────────────────────────────────────────────────────────

export function parseNote(buf: Buffer): NoteData {
  const wb = readBook(buf)
  const out: NoteData = { newHires: [], tvLai: [], maternity: [], official: [], quits: [] }
  for (const n of wb.SheetNames) {
    let sec: keyof NoteData | null = null
    for (const r of rows(wb.Sheets[n])) {
      const a = norm(r[0])
      const code = empCode(r[1])
      if (a && !/^\d+$/.test(a) && !/^\d{3,}$/.test(code)) {
        sec = /nhan vien moi/.test(a) ? 'newHires' : /thu viec lai/.test(a) ? 'tvLai' : /thai san/.test(a) ? 'maternity' : /chinh thuc/.test(a) ? 'official' : /nghi viec/.test(a) ? 'quits' : a === 'stt' ? sec : null
        continue
      }
      if (!sec || !/^(\d{5,6}|[A-Z]{2,}\d+)$/.test(code)) continue
      const rec = { code, name: str(r[2]), date: parseDate(r[4]) }
      if (sec === 'maternity') out.maternity.push({ ...rec, note: str(r[5]) })
      else out[sec].push(rec)
    }
  }
  return out
}

// ─── Kết quả GP: họp nhóm, điểm danh thứ 7, roleplay ─────────────────────────

/** Khóa nhóm = tên quản lý nhóm, bỏ dấu: "CN-GP-Nhóm-Nguyễn Văn A" → "nguyen van a" */
export function groupKey(g: string): string {
  const parts = String(g ?? '').split('-').map(s => s.trim()).filter(Boolean)
  return norm(parts.at(-1) ?? '').replace(/\s+/g, ' ')
}

function halfOf(s: string): Half {
  const n = norm(s)
  return /ca ngay/.test(n) ? 'FULL' : /chieu/.test(n) ? 'PM' : /sang/.test(n) ? 'AM' : 'FULL'
}

function datesIn(v: unknown, month: number, year: number): number[] {
  if (typeof v === 'number') {
    const d = parseDate(v)
    return d && d.getMonth() + 1 === month ? [d.getDate()] : []
  }
  const out: number[] = []
  for (const m of String(v ?? '').matchAll(/(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?/g)) {
    const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : year
    // chấp nhận gõ nhầm năm (VD 17/10/2027 trong sheet T10.2026)
    if (+m[2] === month && Math.abs(y - year) <= 1) out.push(+m[1])
  }
  return out
}

export function parseKQGP(buf: Buffer, month: number, year: number): { meetings: Meeting[]; trainings: Training[]; roleplays: Roleplay[]; trainingDays: number[]; joinDates: Record<string, Date> } {
  const wb = readBook(buf)
  const meetings: Meeting[] = []
  const tmap = new Map<string, Training>()
  const trainingDays = new Set<number>()
  const roleplays = new Map<string, Roleplay>()
  const joinDates: Record<string, Date> = {}
  for (const n of wb.SheetNames) {
    const nn = norm(n)
    const rs = rows(wb.Sheets[n])
    if (/hop nhom/.test(nn)) {
      const h = findHeader(rs, [/^nhom$/, /ngay hop/, /thoi gian/], 2)
      if (h < 0) continue
      const H = rs[h]
      const c = { g: col(H, /^nhom$/), d: col(H, /ngay hop/), t: col(H, /thoi gian/) }
      for (const r of rs.slice(h + 1)) {
        const g = str(r[c.g])
        if (!g) continue
        const days = datesIn(r[c.d], month, year)
        const t = String(r[c.t] ?? '')
        for (const day of days) {
          // "15/10/2026 Chiều\n16/10/2026 Cả ngày" → buổi riêng từng ngày
          const per = t.split(/\n|;/).find(line => datesIn(line, month, year).includes(day))
          meetings.push({ group: g, key: groupKey(g), day, half: halfOf(per ?? t) })
        }
      }
    } else if (/diem danh/.test(nn)) {
      const h = findHeader(rs, [/ma nhan vien/, /ho va ten/], 2)
      if (h < 0) continue
      const H = rs[h]
      const cCode = col(H, /ma nhan vien/), cName = col(H, /ho va ten/)
      // Ngày vào làm (để xét TV lại trên/dưới 1 năm): cột "Ngày vào" có giá trị là ngày
      const joinCol = H.map((v, i) => i).filter(i => /ngay vao/.test(norm(H[i]))).find(i => rs.slice(h + 1, h + 30).filter(r => parseDate(r[i])).length > 5) ?? -1
      if (joinCol >= 0) for (const r of rs.slice(h + 1)) { const c = empCode(r[cCode]); const d = parseDate(r[joinCol]); if (c && d) joinDates[c] = d }
      const dayCols: [number, number][] = []
      H.forEach((v, i) => {
        if (i <= cName) return
        const ds = typeof v === 'number' ? datesIn(v, month, year) : datesIn(String(v ?? '').split('\n')[0], month, year)
        if (ds.length) dayCols.push([i, ds[0]])
      })
      if (!dayCols.length) continue
      dayCols.forEach(([, d]) => trainingDays.add(d))
      for (const r of rs.slice(h + 1)) {
        const code = empCode(r[cCode])
        if (!code) continue
        for (const [i, day] of dayCols) {
          const result = str(r[i])
          if (!result) continue
          tmap.set(`${code}-${day}`, { code, name: str(r[cName]), day, result })
        }
      }
    } else if (/role/.test(nn)) {
      const h = findHeader(rs, [/trang thai/, /ma nv/, /tdv/, /thoi gian/], 3)
      if (h < 0) continue
      const H = rs[h]
      const c = { st: col(H, /^trang thai$/), code: col(H, /^ma nv$/), name: col(H, /^tdv$/), d: col(H, /thoi gian thuc te/, /thoi gian/) }
      for (const r of rs.slice(h + 1)) {
        const code = empCode(r[c.code])
        const d = parseDate(r[c.d])
        if (!code || !d || d.getMonth() + 1 !== month || d.getFullYear() !== year) continue
        const st = str(r[c.st])
        const key = `${code}-${d.getDate()}-${st}-${str(r[c.name])}-${roleplays.size}`
        roleplays.set(key, { code, name: str(r[c.name]), day: d.getDate(), status: st })
      }
    }
  }
  return { meetings, trainings: [...tmap.values()], roleplays: [...roleplays.values()], trainingDays: [...trainingDays].sort((a, b) => a - b), joinDates }
}

// ─── Thông tin nhân sự / địa chỉ nhà riêng ───────────────────────────────────

const STATUS_RE = /chinh thuc|thu viec|thai san/
export function parseRoster(buf: Buffer): RosterRec[] {
  const wb = readBook(buf)
  const map = new Map<string, RosterRec>()
  for (const n of wb.SheetNames) {
    const rs = rows(wb.Sheets[n])
    const h = findHeader(rs, [/^ma nv$|^ma nhan vien$/, /ten nv|ho va ten|ho ten|ten nhan vien/], 2)
    if (h < 0) continue
    const H = rs[h]
    const cCode = col(H, /^ma nv$/, /^ma nhan vien$/), cName = col(H, /ten nv|ho va ten|ho ten|ten nhan vien/)
    const body = rs.slice(h + 1).filter(r => empCode(r[cCode]))
    const width = Math.max(...body.map(r => r.length), H.length)
    let cStatus = col(H, /ky thang|trang thai|^tinh trang/)
    let cProv = col(H, /dia ban|^tinh/)
    let cAddr = col(H, /dia chi/)
    let cMail = col(H, /^e-?mail|^mail|thu dien tu/)
    // Cột không có tiêu đề: đoán theo nội dung
    for (let i = 0; i < width; i++) {
      if (i === cCode || i === cName) continue
      const vals = body.map(r => norm(r[i])).filter(Boolean)
      if (!vals.length) continue
      if (vals.filter(v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)).length > vals.length / 2) { if (cMail < 0) cMail = i; continue }
      if (cStatus < 0 && vals.filter(v => STATUS_RE.test(v)).length > vals.length / 2) cStatus = i
      else if (cAddr < 0 && vals.filter(v => v.length > 25 && /,/.test(v)).length > vals.length / 2) cAddr = i
      else if (vals.filter(v => /°/.test(v)).length > vals.length / 2) continue
      else if (cProv < 0 && i > cName && vals.filter(v => v.length <= 20 && !/\d/.test(v)).length > vals.length / 2) cProv = i
    }
    for (const r of body) {
      const code = empCode(r[cCode])
      const cur = map.get(code) ?? { code, name: str(r[cName]) }
      if (cStatus >= 0 && str(r[cStatus])) cur.status = str(r[cStatus])
      if (cProv >= 0 && str(r[cProv])) cur.province = str(r[cProv])
      if (cAddr >= 0 && str(r[cAddr])) cur.address = str(r[cAddr])
      const mail = cMail >= 0 ? str(r[cMail]).trim().toLowerCase() : ''
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) cur.email = mail
      map.set(code, cur)
    }
  }
  return [...map.values()]
}

// ─── Bảng chấm công tháng trước / mẫu ────────────────────────────────────────

export function parsePrevSheet(buf: Buffer): PrevSheet | null {
  const wb = readBook(buf)
  const rs = rows(wb.Sheets[wb.SheetNames[0]])
  const title = rs.slice(0, 8).flat().map(String).find(s => /BẢNG CHẤM CÔNG THÁNG/i.test(s)) ?? ''
  let month = 0, year = 0
  const tm = norm(title).match(/thang (\d{1,2}) nam (\d{4})/)
  if (tm) { month = +tm[1]; year = +tm[2] }
  for (const r of rs.slice(0, 8)) {
    if (norm(r[0]) === 'thang' && Number(r[1])) month = Number(r[1])
    if (norm(r[0]) === 'nam' && Number(r[1])) year = Number(r[1])
  }
  const h = rs.findIndex(r => norm(r[0]) === 'ma nv')
  if (h < 0) return null
  // Tiêu đề phép nằm ở 1-2 dòng trên dòng "Mã NV"
  const heads = rs.slice(Math.max(0, h - 3), h + 1)
  const find = (re: RegExp) => { for (const r of heads) { const i = r.findIndex(v => re.test(norm(v))); if (i >= 0) return i } return -1 }
  const cThang = find(/^phep thang/), cTruoc = find(/phep ton truoc/), cSau = find(/phep ton sau/)
  const employees: PrevEmp[] = []
  for (let i = h + 1; i < rs.length; i++) {
    const r = rs[i]
    const code = empCode(r[0])
    if (!code || !str(r[1])) { if (/ghi chu/.test(norm(r[1]))) break; continue }
    const num = (c: number) => (c >= 0 && r[c] !== '' && !isNaN(Number(r[c])) ? Number(r[c]) : null)
    const tail = r.slice(cSau + 1).map(str)
    const status = tail.find(v => /^(chinh thuc|thu viec|thu viec lai|thai san)$/.test(norm(v))) ?? tail.find(v => STATUS_RE.test(norm(v))) ?? ''
    employees.push({ code, name: str(r[1]), order: employees.length, status, phepThang: num(cThang), phepTonTruoc: num(cTruoc), phepTonSau: num(cSau), days: r.slice(2, 33).map(str) })
  }
  return { month, year, employees }
}
