// Email chấm công: danh bạ email NV, soạn + gửi bảng công cá nhân, đọc thư trả lời → lọc ngày / lý do → lưu phản hồi.
import { prisma } from '@/lib/prisma'
import { mailAuth, saveMailState, getMailState, getMailPublic, saveMailSettings } from '@/lib/mail/config'
import { buildMessage, newMessageId, parseHeaderBlock, parseMessage } from '@/lib/mail/mime'
import { smtpSend } from '@/lib/mail/smtp'
import { ImapClient, imapDate } from '@/lib/mail/imap'
import { buildGrid, type GridRow } from './service'
import { parseRoster } from './parsers'
import { norm } from './xl'

// ─── Danh bạ email ───────────────────────────────────────────────────────────

/** Lấy email từ file "Thông tin nhân sự" (mọi sheet có cột Mã NV + Mail). Email nhập tay trên web không bị ghi đè. */
export async function importContactsFromRoster(buf: Buffer): Promise<{ added: number; updated: number; kept: number; total: number }> {
  const recs = parseRoster(buf).filter(r => r.email)
  const cur = new Map((await prisma.ccContact.findMany()).map(c => [c.code, c]))
  let added = 0, updated = 0, kept = 0
  for (const r of recs) {
    const c = cur.get(r.code)
    if (!c) { await prisma.ccContact.create({ data: { code: r.code, name: r.name || null, email: r.email!, source: 'file' } }); added++ }
    else if (c.source === 'tay') kept++
    else if (c.email !== r.email || (r.name && c.name !== r.name)) { await prisma.ccContact.update({ where: { code: r.code }, data: { email: r.email!, name: r.name || c.name } }); updated++ }
  }
  return { added, updated, kept, total: recs.length }
}

// ─── Soạn thư bảng công ──────────────────────────────────────────────────────

const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString('vi-VN')
const dd = (n: number) => String(n).padStart(2, '0')
const LEGEND = 'x: ngày làm việc · x/2, Ro/2, P/2: thứ 7 nửa ngày · Ro: nghỉ không lương (không đủ điều kiện công) · P: phép · B: bù · L/T: lễ, tết · R: việc riêng có lương · ONL: online · CT: công tác · TS: thai sản · Ô: ốm'

export const SUBJECT_TAG = 'Chấm công GP'
export function attendanceSubject(row: { code: string; name: string }, month: number, year: number) {
  return `[${SUBJECT_TAG} T${month}/${year}] Xác nhận ngày công – ${row.code} ${row.name}`
}
// Tiêu đề thư khi NV bấm nút trong email — máy đọc tiêu đề này để biết NV xác nhận hay không
const CONFIRM_MARK = 'XÁC NHẬN ĐÚNG', REJECT_MARK = 'KHÔNG XÁC NHẬN'
const answerSubject = (mark: string, row: { code: string; name: string }, month: number, year: number) => `[${SUBJECT_TAG} T${month}/${year}] ${mark} – ${row.code} ${row.name}`
const mailto = (to: string, subject: string, body: string) => `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`

/** Hạn phản hồi "YYYY-MM-DDTHH:mm" (giờ máy chủ = giờ Việt Nam) → Date */
export function parseDeadline(v: unknown): Date | null {
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v) : null
  if (!m) return null
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
  return isNaN(+d) || d.getDate() !== +m[3] || +m[4] > 23 || +m[5] > 59 ? null : d
}
const THU = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy']
/** "17:00 thứ Sáu, 18/12/2026" */
export const fmtDeadline = (d: Date) => `${dd(d.getHours())}:${dd(d.getMinutes())} ${THU[d.getDay()]}, ${dd(d.getDate())}/${dd(d.getMonth() + 1)}/${d.getFullYear()}`

/** Ngày "không đủ công" (có Ro) kèm lý do máy ghi — để NV biết cần phản hồi ngày nào */
function shortDays(row: GridRow) {
  return row.days.map((c, i) => ({ c, d: i + 1 })).filter(x => x.c && x.c.v.includes('Ro')).map(x => ({ d: x.d, v: x.c!.v, why: (x.c!.note ?? '').split('\n').filter(l => !/^Sửa tay/.test(l)).slice(0, 3).join('; ') }))
}

export function attendanceMail(row: GridRow, month: number, year: number, deadline: Date | null, senderName: string, replyTo: string) {
  const N = new Date(year, month, 0).getDate()
  const dow = (d: number) => new Date(year, month - 1, d).getDay()
  const s = row.sum
  const sums: [string, number][] = [['Tổng công tính lương', s.Tong], ['Ngày làm việc (TG)', s.TG], ['Phép', s.P], ['Nghỉ không lương (Ro)', s.Ro], ['Lễ / Tết', s.L + s.T], ['Việc riêng có lương (R)', s.R], ['Online', s.ONL], ['Công tác', s.CT], ['Thai sản', s.TS]]
  const shown = sums.filter(([k, v], i) => i < 4 || v)
  const short = shortDays(row)
  const dl = deadline ? fmtDeadline(deadline) : ''
  const subject = attendanceSubject(row, month, year)
  // 2 nút: mở sẵn thư trả lời (mailto) — NV chỉ cần bấm Gửi; không mở cổng web nào ra ngoài
  const okBody = `Em xác nhận bảng công tháng ${month}/${year} là đúng.\n\n${row.name} – ${row.code}`
  const noBody = `Em KHÔNG xác nhận bảng công tháng ${month}/${year}.\nCác ngày chưa đúng (mỗi dòng ghi: ngày – buổi sáng/chiều – lý do):\n- Ngày \n- Ngày \n\n${row.name} – ${row.code}`
  const okLink = mailto(replyTo, answerSubject(CONFIRM_MARK, row, month, year), okBody)
  const noLink = mailto(replyTo, answerSubject(REJECT_MARK, row, month, year), noBody)

  // Bản chữ thường (cho ứng dụng thư không hiện HTML)
  const text = [
    `Chào ${row.name},`,
    '',
    `Bộ phận chấm công gửi bạn bảng công tháng ${month}/${year} (máy tổng hợp từ call trên app, lịch làm việc / nghỉ phép và kết quả GP).`,
    '',
    ...shown.map(([k, v]) => `- ${k}: ${fmt(v)}`),
    `- Phép còn lại sau tháng: ${fmt(row.phepTonSau)}`,
    '',
    'Bảng ngày:',
    Array.from({ length: N }, (_, i) => `${dd(i + 1)}/${dd(month)} ${WD[dow(i + 1)]}: ${row.days[i]?.v || '—'}`).join('\n'),
    '',
    ...(short.length ? ['Ngày chưa đủ công:', ...short.map(x => `- ${dd(x.d)}/${dd(month)} (${WD[dow(x.d)]}): ${x.v}${x.why ? ' — ' + x.why : ''}`), ''] : []),
    ...(dl ? [`HẠN PHẢN HỒI: trước ${dl}. Sau thời hạn này bảng công sẽ được chốt.`, ''] : []),
    'Vui lòng bấm "Trả lời" email này:',
    '- Bảng công ĐÚNG: ghi "XÁC NHẬN".',
    '- Bảng công CHƯA ĐÚNG: ghi "KHÔNG XÁC NHẬN" + NGÀY + BUỔI + LÝ DO.',
    `  Ví dụ: "Ngày 05/${dd(month)} chiều: họp nhóm tại văn phòng" hoặc "Ngày 12/${dd(month)}: đi khám sức khỏe, đã báo QL".`,
    '',
    `Ký hiệu: ${LEGEND}`,
    '',
    `${senderName} — email gửi tự động từ hệ thống chấm công.`,
  ].join('\n')

  // Bản HTML: lịch theo tuần (vừa màn hình điện thoại)
  const cellBg = (v: string) => (v.includes('Ro') ? '#fde2e1' : /^P|\/P|^L|^T$|^TS/.test(v) ? '#e8f0fe' : '#ffffff')
  const first = (dow(1) + 6) % 7 // T2 = cột đầu
  const cells: string[] = Array.from({ length: first }, () => '<td style="border:1px solid #e5e7eb;background:#f8fafc"></td>')
  for (let d = 1; d <= N; d++) {
    const v = row.days[d - 1]?.v ?? ''
    cells.push(`<td style="border:1px solid #e5e7eb;padding:4px 2px;text-align:center;background:${v ? cellBg(v) : '#f1f5f9'};min-width:40px"><div style="font-size:11px;color:#64748b">${d}</div><div style="font-size:14px;font-weight:700;color:${v.includes('Ro') ? '#b91c1c' : '#0f2a47'}">${esc(v || '—')}</div></td>`)
  }
  while (cells.length % 7) cells.push('<td style="border:1px solid #e5e7eb;background:#f8fafc"></td>')
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => `<tr>${cells.slice(i * 7, i * 7 + 7).join('')}</tr>`).join('')
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;max-width:640px">
<p>Chào <b>${esc(row.name)}</b>,</p>
<p>Bộ phận chấm công gửi bạn <b>bảng công tháng ${month}/${year}</b> (máy tổng hợp từ call trên app, lịch làm việc / nghỉ phép và kết quả GP).</p>
<table style="border-collapse:collapse;margin:8px 0">${shown.map(([k, v], i) => `<tr><td style="padding:3px 12px 3px 0;color:#475569">${esc(k)}</td><td style="padding:3px 0;font-weight:700;${i === 0 ? 'font-size:16px;color:#0f2a47' : ''}${k.includes('Ro') && v ? 'color:#b91c1c' : ''}">${fmt(v)}</td></tr>`).join('')}<tr><td style="padding:3px 12px 3px 0;color:#475569">Phép còn lại sau tháng</td><td style="padding:3px 0;font-weight:700">${fmt(row.phepTonSau)}</td></tr></table>
<table style="border-collapse:collapse;margin:10px 0"><tr>${['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(w => `<th style="border:1px solid #e5e7eb;background:#0f2a47;color:#fff;padding:4px;font-size:12px">${w}</th>`).join('')}</tr>${weeks}</table>
${short.length ? `<p style="margin:12px 0 4px"><b>Ngày chưa đủ công:</b></p><ul style="margin:0;padding-left:18px">${short.map(x => `<li><b>${dd(x.d)}/${dd(month)} (${WD[dow(x.d)]}): ${esc(x.v)}</b>${x.why ? ' — ' + esc(x.why) : ''}</li>`).join('')}</ul>` : ''}
<div style="margin:16px 0;padding:12px 14px;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px">
${dl ? `<p style="margin:0 0 10px;font-size:15px"><b>Hạn phản hồi: <span style="color:#b91c1c">trước ${esc(dl)}</span></b><br><span style="font-size:13px;color:#475569">Sau thời hạn này bảng công sẽ được chốt.</span></p>` : ''}
<p style="margin:0 0 10px">Bạn kiểm tra bảng công rồi bấm <b>một</b> trong hai nút:</p>
<table role="presentation" style="border-collapse:separate;border-spacing:0 8px"><tr><td style="padding-right:10px"><a href="${esc(okLink)}" style="display:inline-block;padding:12px 22px;background:#16a34a;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;border-radius:8px">✅ XÁC NHẬN ĐÚNG</a></td>
<td><a href="${esc(noLink)}" style="display:inline-block;padding:12px 22px;background:#dc2626;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;border-radius:8px">❌ KHÔNG XÁC NHẬN</a></td></tr></table>
<p style="margin:6px 0 0;font-size:13px;color:#475569">Bấm nút sẽ mở sẵn thư trả lời — <b>Xác nhận</b>: chỉ cần bấm Gửi. <b>Không xác nhận</b>: ghi thêm <b>NGÀY + BUỔI + LÝ DO</b> rồi bấm Gửi, ví dụ <i>"Ngày 05/${dd(month)} chiều: họp nhóm tại văn phòng"</i>.<br>
Nếu nút không mở được: bấm <b>Trả lời</b> email này và ghi <b>XÁC NHẬN</b> hoặc <b>KHÔNG XÁC NHẬN</b> + ngày, buổi, lý do.</p></div>
<p style="font-size:12px;color:#64748b">Ký hiệu: ${esc(LEGEND)}</p>
<p style="font-size:12px;color:#64748b">${esc(senderName)} — email gửi tự động từ hệ thống chấm công.</p></div>`
  return { subject, text, html }
}

async function periodGrid(month: number, year: number) {
  const p = await prisma.ccPeriod.findUnique({ where: { year_month: { year, month } }, include: { overrides: true } })
  if (!p?.result) throw new Error(`Tháng ${month}/${year} chưa tính công`)
  return { p, grid: buildGrid(p, true).filter(g => !g.hidden) }
}

/** Xem trước thư của 1 NV (không gửi) */
export async function previewMail(month: number, year: number, code: string, deadline: Date | null) {
  const { grid } = await periodGrid(month, year)
  const row = grid.find(g => g.code === code) ?? grid[0]
  if (!row) throw new Error('Không có nhân viên')
  const c = await prisma.ccContact.findUnique({ where: { code: row.code } })
  const cfg = await getMailPublic()
  return { code: row.code, to: c?.email ?? '', ...attendanceMail(row, month, year, deadline, cfg.senderName, cfg.address || 'email-cham-cong@chua-cai-dat') }
}

/** Gửi bảng công cá nhân cho từng NV có email. codes = null → tất cả. */
export async function sendAttendanceMails(month: number, year: number, codes: string[] | null, deadline: Date | null, by: string) {
  if (!deadline) throw new Error('Chọn ngày + giờ hạn phản hồi trước khi gửi')
  if (+deadline <= Date.now()) throw new Error(`Hạn phản hồi (${fmtDeadline(deadline)}) đã qua — chọn lại`)
  const auth = await mailAuth()
  const { p, grid } = await periodGrid(month, year)
  const contacts = new Map((await prisma.ccContact.findMany()).map(c => [c.code, c.email]))
  const rows = grid.filter(g => !codes || codes.includes(g.code))
  const noEmail = rows.filter(g => !contacts.get(g.code)).map(g => g.code)
  const items = rows.filter(g => contacts.get(g.code)).map(g => {
    const m = attendanceMail(g, month, year, deadline, auth.senderName, auth.user)
    const messageId = newMessageId(auth.user.split('@')[1] || 'mail.local')
    return { code: g.code, to: contacts.get(g.code)!, subject: m.subject, messageId, raw: buildMessage({ fromName: auth.senderName, from: auth.user, to: contacts.get(g.code)!, subject: m.subject, text: m.text, html: m.html, messageId }) }
  })
  const sentCodes: string[] = []
  const res = await smtpSend(auth, items.map(i => ({ to: i.to, raw: i.raw })), async (to, err) => {
    if (err) return
    const it = items.find(i => i.to === to && !sentCodes.includes(i.code))
    if (!it) return
    sentCodes.push(it.code)
    await prisma.ccMailLog.create({ data: { periodId: p.id, code: it.code, email: it.to, subject: it.subject, messageId: it.messageId, sentBy: by, deadline } })
  })
  const codeOf = (to: string) => items.find(i => i.to === to)?.code ?? to
  return { sent: res.ok, failed: res.failed.map(f => ({ code: codeOf(f.to), error: f.error })), noEmail }
}

// ─── Đọc phản hồi ────────────────────────────────────────────────────────────

const plain = (s: string) => norm(s)

/** Bỏ phần trích dẫn thư cũ ("Vào … đã viết:", "On … wrote:", dòng bắt đầu bằng ">") và chữ ký điện thoại */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()
    const two = t + ' ' + (lines[i + 1] ?? '').trim()
    if (/^(on|vao)\s.{4,250}(wrote|da viet)\s*:/i.test(plain(two)) && /^(on|vao)\s/i.test(plain(t))) break
    if (/^-{2,}\s*(original message|forwarded message|thu goc|tin nhan goc)/i.test(plain(t))) break
    if (/^(from|tu|sent|gui luc|da gui)\s*:\s/i.test(plain(t)) && /@|\d{4}/.test(t) && out.some(l => l.trim())) break
    if (/^(sent from my|duoc gui tu|gui tu iphone|gui tu dien thoai)/i.test(plain(t))) break
    if (/^_{5,}$/.test(t)) break
    if (t.startsWith('>')) continue
    out.push(lines[i])
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 6000)
}

export type FbDay = { d: number; s?: 'AM' | 'PM' }

/** Lọc các ngày NV nhắc tới: "ngày 5", "ngày 5, 6 và 12", "từ ngày 5 đến 7", "5/11", "05/11/2026" */
export function extractDays(text: string, month: number, year: number): FbDay[] {
  const t = text.split(/\r?\n/).map(l => plain(l)).join('\n') // chuẩn hóa từng dòng — giữ chỗ xuống dòng để không lấy "sáng/chiều" của dòng khác
    .replace(/\(\s*moi dong ghi[^)]*\)/g, x => ' '.repeat(x.length)) // bỏ dòng gợi ý của mẫu thư "Không xác nhận" (có chữ sáng/chiều)
    .replace(/\b(ngay|ng)\s*:\s*(?=\d)/g, (x, w) => w + ' '.repeat(x.length - w.length)) // "ngày: 5" → "ngay 5" (giữ nguyên độ dài)
  const N = new Date(year, month, 0).getDate()
  const found = new Map<number, FbDay>()
  // Buổi: chữ "sáng" / "chiều" gần ngày đó nhất (trước ≤ 18 ký tự hoặc sau ≤ 22 ký tự), cùng dòng / cùng câu
  const sess = (a: number, b: number): 'AM' | 'PM' | undefined => {
    let best: { s: 'AM' | 'PM'; dist: number } | null = null
    for (const m of t.matchAll(/\b(sang|chieu)\b/g)) {
      const st = m.index!, en = st + m[0].length
      const dist = en <= a ? a - en : st >= b ? st - b : 0
      if ((en <= a && dist > 18) || (st >= b && dist > 22)) continue
      if (/\n|;|\.\s/.test(en <= a ? t.slice(en, a) : st >= b ? t.slice(b, st) : '')) continue // khác dòng / khác câu
      if (!best || dist < best.dist) best = { s: m[1] === 'sang' ? 'AM' : 'PM', dist }
    }
    return best?.s
  }
  const add = (d: number, s?: 'AM' | 'PM') => {
    if (d < 1 || d > N) return
    const cur = found.get(d)
    if (!cur) found.set(d, { d, ...(s ? { s } : {}) })
    else if (cur.s && s && cur.s !== s) delete cur.s // cả 2 buổi
  }
  // dd/mm(/yyyy)
  for (const m of t.matchAll(/(?<![\d.\/-])(\d{1,2})\s*[\/.-]\s*(\d{1,2})(?:\s*[\/.-]\s*(\d{2,4}))?(?!\d|:\d|h)/g)) {
    const d = +m[1], mo = +m[2], y = m[3] ? +m[3] : null
    if (mo !== month || (y && y !== year && y !== year % 100)) continue
    add(d, sess(m.index!, m.index! + m[0].length))
  }
  // "(từ) ngày 5 đến (ngày) 7"
  for (const m of t.matchAll(/(?:tu\s+)?(?:ngay|ng)\s*(\d{1,2})\b(?!\s*[\/.-]\s*\d)\s*(?:den|toi|-)\s*(?:ngay|ng)?\s*(\d{1,2})\b(?!\s*[\/.-]\s*\d)/g)) {
    const a = +m[1], b = +m[2]
    if (b >= a && b - a <= 15) for (let d = a; d <= b; d++) add(d, sess(m.index!, m.index! + m[0].length))
  }
  // "ngày 5, 6 và 12" / "ngày 5-7"
  for (const m of t.matchAll(/\b(?:ngay|ng)\s*((?:\d{1,2}\b\s*(?:,|;|va|&|\+|-|den|toi)\s*)*\d{1,2}\b)(?!\s*[\/.-]\s*\d)/g)) {
    const list = m[1]
    const s = sess(m.index!, m.index! + m[0].length)
    for (const part of list.split(/\s*(?:,|;|va|&|\+)\s*/)) {
      const r = /^(\d{1,2})\s*(?:-|den|toi)\s*(\d{1,2})$/.exec(part.trim())
      if (r) { const a = +r[1], b = +r[2]; if (b >= a && b - a <= 15) for (let d = a; d <= b; d++) add(d, s) }
      else if (/^\d{1,2}$/.test(part.trim())) add(+part.trim(), s)
    }
  }
  return [...found.values()].sort((a, b) => a.d - b.d)
}

const REASONS: [string, RegExp][] = [
  ['Họp nhóm / giao ban', /hop nhom|hop team|giao ban|di hop|hop tai|hop o |hop online|hop sang|hop chieu|hop vp|hop van phong/],
  ['Đào tạo', /dao tao|training|tap huan|di hoc|hoc tai/],
  ['Roleplay', /role ?play|\brpl\b/],
  ['Khám sức khỏe', /kham suc khoe|\bksk\b|kham sk/],
  ['Công tác / đi tỉnh', /cong tac|di tinh/],
  ['Nghỉ phép', /nghi phep|xin phep|don phep|phep nam|xin nghi/],
  ['Ốm / việc riêng', /\bom\b|nghi om|con om|viec rieng|benh vien|nhap vien/],
  ['Quên / lỗi check app', /quen check|quen cham|loi app|loi he thong|khong check duoc|check khong duoc|mat mang|loi dinh vi|\bgps\b|khong len call|app loi/],
  ['Gặp khách hàng', /gap khach|cham soc khach|di thi truong|khach hang/],
  ['QL đã duyệt / hết hạn duyệt', /da duyet|het han duyet|ql duyet|quan ly duyet|duyet muon/],
]
export function detectReasons(text: string): string[] {
  const t = plain(text)
  return REASONS.filter(([, re]) => re.test(t)).map(([k]) => k)
}

// Phân loại thư trả lời: xác nhận đúng / không xác nhận / trả lời khác
const NEG = /khong xac nhan|chua xac nhan|khong dong y|chua dong y|chua dung|khong dung|bi sai|\bsai\b|bi nham|nham lan|nham ngay|thieu cong|chua du|khieu nai|dieu chinh|sua lai/
const POS = /xac nhan|dong y|\bok\b|\boke\b|\bdung roi\b|\bda dung\b|la dung|chinh xac|khong (co )?(gi|van de)/
export function classifyReply(subject: string, text: string, nDays: number): 'confirm' | 'reject' | 'reply' {
  const s = plain(subject), t = plain(text)
  if (/khong xac nhan/.test(s)) return 'reject'
  if (/xac nhan dung/.test(s)) return NEG.test(t) || nDays ? 'reject' : 'confirm' // bấm Xác nhận nhưng lại ghi khiếu nại → coi là không xác nhận
  if (NEG.test(t) || nDays) return 'reject'
  return POS.test(t) ? 'confirm' : 'reply'
}

const RELEVANT = /cham cong|ngay cong|bang cong|tinh cong|cong thang|check call|check in|quen check|nghi phep|xin nghi|thieu cong|tru cong/
const TAGGED = /\[cham cong gp/

function periodFromSubject(subj: string): { month: number; year: number } | null {
  const m = /\bt\s?(\d{1,2})\s*[\/.]\s*(\d{4})\b/.exec(plain(subj))
  return m && +m[1] >= 1 && +m[1] <= 12 ? { month: +m[1], year: +m[2] } : null
}

const g = globalThis as unknown as { __ccMailPolling?: boolean; __ccMailTimer?: NodeJS.Timeout }

/** Đọc thư mới trong hộp thư → lưu phản hồi của NV. Trả về số thư đã xem / số phản hồi mới. */
export async function pollMailbox(): Promise<{ checked: number; added: number }> {
  if (g.__ccMailPolling) throw new Error('Đang đọc hộp thư — thử lại sau ít giây')
  g.__ccMailPolling = true
  let imap: ImapClient | null = null
  try {
    const auth = await mailAuth()
    const st = await getMailState()
    const byEmail = new Map((await prisma.ccContact.findMany()).map(c => [c.email.toLowerCase(), c]))
    imap = await ImapClient.connect(auth)
    const box = await imap.select('INBOX')
    let uids: number[]
    if (!st.lastUid || st.uidValidity !== box.uidValidity) {
      uids = await imap.search(`SINCE ${imapDate(new Date(Date.now() - 45 * 86400_000))}`)
      uids = uids.sort((a, b) => a - b).slice(-3000)
    } else {
      uids = (await imap.search(`UID ${st.lastUid + 1}:*`)).filter(u => u > st.lastUid!)
    }
    uids.sort((a, b) => a - b)
    let added = 0
    for (let i = 0; i < uids.length; i += 100) {
      for (const h of await imap.fetchHeaders(uids.slice(i, i + 100))) {
        const hd = parseHeaderBlock(h.header)
        const known = byEmail.get(hd.from.address)
        const tagged = TAGGED.test(plain(hd.subject))
        if (!known && !tagged) continue
        if (hd.from.address === auth.user.toLowerCase()) continue // thư mình tự gửi
        const messageId = hd.messageId || `<uid-${box.uidValidity}-${h.uid}@imap>`
        if (await prisma.ccFeedback.findUnique({ where: { messageId } })) continue
        const m = parseMessage(await imap.fetchBody(h.uid))
        const text = stripQuoted(m.text)
        if (!tagged && !RELEVANT.test(plain(m.subject + ' ' + text))) continue

        // Thư trả lời → tìm thư bảng công gốc để biết kỳ + NV
        let code: string | null = known?.code ?? null
        let periodId: number | null = null
        const refs = [m.inReplyTo, ...m.references].filter(Boolean)
        const log = refs.length ? await prisma.ccMailLog.findFirst({ where: { messageId: { in: refs } }, orderBy: { sentAt: 'desc' } }) : null
        if (log) { periodId = log.periodId; code = log.code }
        if (!periodId) {
          const ym = periodFromSubject(m.subject)
          if (ym) periodId = (await prisma.ccPeriod.findUnique({ where: { year_month: ym } }))?.id ?? null
        }
        if (!code && tagged) code = /–\s*(\d{4,8})\b/.exec(m.subject)?.[1] ?? /\b(\d{6})\b/.exec(m.subject)?.[1] ?? null
        if (!periodId && code) periodId = (await prisma.ccMailLog.findFirst({ where: { code }, orderBy: { sentAt: 'desc' } }))?.periodId ?? null
        const per = periodId ? await prisma.ccPeriod.findUnique({ where: { id: periodId } }) : null
        const when = m.date ?? new Date()
        const ym = per ? { month: per.month, year: per.year } : { month: when.getMonth() === 0 ? 12 : when.getMonth(), year: when.getMonth() === 0 ? when.getFullYear() - 1 : when.getFullYear() }

        const days = extractDays(text, ym.month, ym.year)
        const kind = tagged || log ? classifyReply(m.subject, text, days.length) : 'reply' // thư khác (VD xin nghỉ phép) không tính là xác nhận / không xác nhận
        await prisma.ccFeedback.create({
          data: {
            messageId, periodId, code, fromEmail: m.from.address || hd.from.address, fromName: m.from.name || null,
            subject: m.subject.slice(0, 300), text: text || '(thư không có nội dung chữ)', receivedAt: when,
            days: JSON.stringify(days), reasons: JSON.stringify(detectReasons(text)),
            kind, status: kind === 'confirm' ? 'nochange' : 'new', // xác nhận đúng → không cần xử lý
          },
        })
        added++
      }
    }
    await saveMailState({ uidValidity: box.uidValidity, lastUid: Math.max(st.uidValidity === box.uidValidity ? st.lastUid ?? 0 : 0, ...uids), lastCheck: new Date().toISOString(), lastError: null, lastAdded: added })
    return { checked: uids.length, added }
  } catch (e: any) {
    let msg = String(e?.message ?? e)
    // Sai mật khẩu → tạm tắt tự đọc (không thử lại mỗi 5 phút — Google có thể coi là đăng nhập đáng ngờ). Kết nối lại thành công sẽ tự bật lại.
    if (/AUTHENTICATIONFAILED|Invalid credentials|từ chối đăng nhập/i.test(msg)) {
      await saveMailSettings({ enabled: false }).catch(() => {})
      msg = 'Đã tạm tắt tự đọc hộp thư vì Gmail từ chối mật khẩu ứng dụng — admin vào "Cài đặt email" nhập lại. ' + msg
    }
    await saveMailState({ lastCheck: new Date().toISOString(), lastError: msg.slice(0, 300) }).catch(() => {})
    throw new Error(msg)
  } finally {
    imap?.close()
    g.__ccMailPolling = false
  }
}

/** Tự đọc hộp thư 5 phút / lần khi admin đã bật (tắt trên máy thử nghiệm bằng MAIL_POLL_DISABLED=1 hoặc BACKUP_DISABLED=1) */
export function startMailSchedule() {
  if (g.__ccMailTimer || process.env.MAIL_POLL_DISABLED === '1' || process.env.BACKUP_DISABLED === '1') return
  const tick = async () => {
    try {
      const cfg = await getMailPublic()
      if (cfg.enabled && cfg.hasPassword && cfg.address) await pollMailbox()
    } catch (e: any) {
      if (!/Đang đọc hộp thư/.test(e?.message ?? '')) console.error('[mail] đọc hộp thư lỗi:', e?.message ?? e)
    }
  }
  setTimeout(tick, 60_000)
  g.__ccMailTimer = setInterval(tick, 5 * 60_000)
}
