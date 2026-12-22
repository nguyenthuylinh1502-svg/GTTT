// Call chi tiết lấy thẳng từ Google Sheet (không cần tải file). 2 cách:
// 1) "Apps Script gửi về" — dùng khi sheet chỉ mở cho một số tài khoản (thường gặp): đoạn mã chạy bằng tài khoản Google
//    của người dùng (chỉ cần quyền XEM sheet), mỗi giờ đọc sheet rồi gửi về web qua /api/cham-cong/sheet/push kèm mã bí mật.
//    Sheet vẫn riêng tư; web không giữ mật khẩu Google nào. Mã bí mật chỉ lưu dạng băm (sha256).
// 2) "Link công khai" — sheet đã để "Bất kỳ ai có đường liên kết": web tự tải bản .xlsx mỗi 3 giờ (link lưu MÃ HÓA).
// Dữ liệu nhận được lưu như 1 file "Call chi tiết" của kỳ (thay bản lần trước); có thay đổi + bảng đã tính → tự tính lại
// (ô sửa tay giữ nguyên). Tháng đã duyệt không đụng tới. Không dùng dịch vụ nào ngoài Google.
import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import * as XLSX from 'xlsx'
import { prisma } from '@/lib/prisma'
import { HttpError } from '@/lib/auth'
import { decryptSecret, encryptSecret, getSetting, setSetting } from '@/lib/settings'
import { deleteFile, saveFileUnique } from '@/lib/storage'
import * as P from './parsers'
import { computePeriod, describeFile, getPeriod } from './service'

const MAX = 40 * 1024 * 1024
const AUTO_EVERY_H = 3 // link công khai: tự lấy lại mỗi 3 giờ…
const AUTO_FROM_H = 6, AUTO_TO_H = 22 // …trong khoảng 6h–22h (Apps Script cũng chỉ gửi trong khoảng này)
const ym = (month: number, year: number) => `${year}-${String(month).padStart(2, '0')}`
const LINK = (k: string) => `cc.callSheet.link.${k}`
const SYNC = (k: string) => `cc.callSheet.sync.${k}`
const PUSH = 'cc.callSheet.push'
const sha = (s: string) => createHash('sha256').update(s).digest()

interface LinkRec { enc?: string; off?: boolean; by?: string; at?: string }
interface PushRec { tokenHash: string; sheet: string; by?: string; at?: string; lastAt?: string; lastOk?: boolean; lastMsg?: string }
export interface SyncState { at?: string; ok?: boolean; changed?: boolean; info?: string; error?: string; hash?: string; fileId?: number; calls?: number; by?: string; recalculated?: boolean }
export interface SheetStatus {
  mode: 'push' | 'link' | null
  push: { sheet: string; by?: string; at?: string; lastAt?: string; lastOk?: boolean; lastMsg?: string } | null
  link: { short: string; from: string; own: boolean; by?: string; at?: string } | null
  off: boolean; sync: SyncState | null; autoEveryH: number; autoFromH: number; autoToH: number
}

export const NOT_SHARED = 'Sheet chỉ mở cho một số tài khoản Google nên máy chủ không tự vào đọc được'

// ─── Link ────────────────────────────────────────────────────────────────────

type Parsed = { pub: boolean; id: string; gid?: string }

/** Nhận link Google Sheet: …/spreadsheets/d/<ID>/edit…  hoặc link "Xuất bản lên web" …/spreadsheets/d/e/<ID>/pub… */
export function parseSheetUrl(raw: string): Parsed {
  const s = String(raw ?? '').trim()
  let u: URL
  try { u = new URL(s) } catch { throw new HttpError(400, 'Link không hợp lệ — dán đúng link Google Sheet (bắt đầu bằng https://docs.google.com/spreadsheets/…)') }
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com') throw new HttpError(400, 'Chỉ nhận link Google Sheet (https://docs.google.com/spreadsheets/…)')
  const pub = u.pathname.match(/^\/spreadsheets\/d\/e\/([A-Za-z0-9_-]{20,200})(\/|$)/)
  if (pub) return { pub: true, id: pub[1] }
  const m = u.pathname.match(/^\/spreadsheets(?:\/u\/\d+)?\/d\/([A-Za-z0-9_-]{20,200})(\/|$)/)
  if (!m) throw new HttpError(400, 'Không thấy mã sheet trong link — mở Google Sheet, copy link trên thanh địa chỉ rồi dán lại')
  const gid = (u.searchParams.get('gid') ?? u.hash.match(/gid=(\d+)/)?.[1] ?? '').replace(/\D/g, '')
  return { pub: false, id: m[1], gid: gid || undefined }
}

/** Link tải về dạng .xlsx (cả file, mọi trang tính) */
function exportUrl(p: Parsed) {
  return p.pub ? `https://docs.google.com/spreadsheets/d/e/${p.id}/pub?output=xlsx` : `https://docs.google.com/spreadsheets/d/${p.id}/export?format=xlsx`
}

/** Link rút gọn để hiện trên web: docs.google.com/…/1AbCdE…wxyz */
export function shortLink(raw: string) {
  try { const p = parseSheetUrl(raw); return `docs.google.com/…/${p.id.slice(0, 6)}…${p.id.slice(-4)}` } catch { return '(link không đọc được)' }
}

const ALLOWED_HOST = (h: string) => h === 'docs.google.com' || h.endsWith('.googleusercontent.com')

/** Tải sheet về (.xlsx). Chỉ đi theo chuyển hướng tới máy chủ của Google; giới hạn 40 MB, 90 giây. */
export async function downloadSheet(raw: string): Promise<Buffer> {
  let url = exportUrl(parseSheetUrl(raw))
  for (let hop = 0; hop < 6; hop++) {
    const host = new URL(url).hostname
    if (/^accounts\.google\.com$/.test(host)) throw new HttpError(400, NOT_SHARED)
    if (!ALLOWED_HOST(host) || !url.startsWith('https://')) throw new HttpError(502, 'Google chuyển hướng tới địa chỉ lạ — dừng tải')
    let r: Response
    try {
      r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(90_000), headers: { 'User-Agent': 'Mozilla/5.0 (sheet-export)' } })
    } catch (e: any) {
      throw new HttpError(502, `Không kết nối được Google Sheet (${e?.name === 'TimeoutError' ? 'quá 90 giây' : e?.cause?.code || e?.message || 'lỗi mạng'}) — thử lại sau`)
    }
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location')
      if (!loc) break
      url = new URL(loc, url).href
      continue
    }
    if (r.status === 401 || r.status === 403) throw new HttpError(400, NOT_SHARED)
    if (r.status === 404) throw new HttpError(400, 'Không tìm thấy sheet — link sai hoặc sheet đã bị xóa')
    if (!r.ok) throw new HttpError(502, `Google trả lỗi ${r.status} — thử lại sau`)
    if (Number(r.headers.get('content-length') || 0) > MAX) throw new HttpError(400, 'Sheet quá lớn (trên 40 MB)')
    const chunks: Buffer[] = []
    let size = 0
    const reader = r.body?.getReader()
    if (!reader) throw new HttpError(502, 'Google không trả dữ liệu')
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > MAX) { await reader.cancel().catch(() => {}); throw new HttpError(400, 'Sheet quá lớn (trên 40 MB)') }
      chunks.push(Buffer.from(value))
    }
    const buf = Buffer.concat(chunks)
    if (buf.subarray(0, 2).toString() !== 'PK') throw new HttpError(400, NOT_SHARED) // trang đăng nhập / trang lỗi (HTML) chứ không phải file Excel
    return buf
  }
  throw new HttpError(502, 'Google chuyển hướng quá nhiều lần — thử lại sau')
}

async function readJson<T>(k: string): Promise<T | null> {
  const v = await getSetting(k)
  if (!v) return null
  try { return JSON.parse(v) as T } catch { return null }
}

const pushRec = () => readJson<PushRec>(PUSH).then(r => (r?.tokenHash ? r : null))

/** Link dùng cho tháng: của chính tháng đó, không có thì của tháng gần nhất trước nó ("Ngừng lấy" chặn kế thừa) */
async function linkFor(month: number, year: number): Promise<{ url: string; from: string; own: boolean; rec: LinkRec } | { off: true } | null> {
  const k = LINK(ym(month, year))
  const rows = await prisma.appSetting.findMany({ where: { key: { startsWith: 'cc.callSheet.link.', lte: k } }, orderBy: { key: 'desc' }, take: 1 })
  const row = rows[0]
  if (!row) return null
  let rec: LinkRec
  try { rec = JSON.parse(row.value) } catch { return null }
  if (rec.off || !rec.enc) return { off: true }
  let url: string
  try { url = decryptSecret(rec.enc) } catch { return null }
  return { url, from: row.key.slice('cc.callSheet.link.'.length), own: row.key === k, rec }
}

export async function sheetStatus(month: number, year: number): Promise<SheetStatus> {
  const pr = await pushRec()
  const l = pr ? null : await linkFor(month, year)
  const sync = await readJson<SyncState>(SYNC(ym(month, year)))
  const link = l && !('off' in l) ? { short: shortLink(l.url), from: l.from, own: l.own, by: l.rec.by, at: l.rec.at } : null
  let push: SheetStatus['push'] = null
  if (pr) { let s = ''; try { s = shortLink(decryptSecret(pr.sheet)) } catch {} push = { sheet: s, by: pr.by, at: pr.at, lastAt: pr.lastAt, lastOk: pr.lastOk, lastMsg: pr.lastMsg } }
  if (sync) delete sync.hash
  return { mode: pr ? 'push' : link ? 'link' : null, push, link, off: !pr && !!l && 'off' in l, sync, autoEveryH: AUTO_EVERY_H, autoFromH: AUTO_FROM_H, autoToH: AUTO_TO_H }
}

/** Lưu link công khai cho tháng (các tháng sau dùng tiếp) — chuyển sang cách "link công khai". raw = null → ngừng lấy. */
export async function setSheetLink(month: number, year: number, raw: string | null, by: string) {
  const at = new Date().toISOString()
  await setSetting(PUSH, null) // bỏ cách Apps Script (mã cũ hết hiệu lực)
  if (raw == null) { await setSetting(LINK(ym(month, year)), JSON.stringify({ off: true, by, at } satisfies LinkRec)); return }
  parseSheetUrl(raw)
  await setSetting(LINK(ym(month, year)), JSON.stringify({ enc: encryptSecret(raw.trim()), by, at } satisfies LinkRec))
}

// ─── Cách 1: Apps Script gửi về ──────────────────────────────────────────────

/** Tạo mã bí mật mới + đoạn Apps Script để dán vào script.google.com. Mã cũ (nếu có) hết hiệu lực. */
export async function createPushScript(sheetUrl: string, origin: string, by: string): Promise<string> {
  const p = parseSheetUrl(sheetUrl)
  if (p.pub) throw new HttpError(400, 'Dùng link thường của sheet (copy trên thanh địa chỉ khi đang mở sheet), không dùng link "Xuất bản lên web"')
  let o: URL
  try { o = new URL(origin) } catch { throw new HttpError(400, 'Không xác định được địa chỉ web') }
  if (o.protocol !== 'https:' || /^(localhost|127\.|10\.|192\.168\.|\[)/.test(o.hostname)) throw new HttpError(400, 'Hãy mở web bằng link HTTPS công khai (link vẫn dùng hằng ngày) rồi bấm lại — Google cần gửi dữ liệu tới địa chỉ đó')
  const token = randomBytes(32).toString('base64url')
  await setSetting(PUSH, JSON.stringify({ tokenHash: sha(token).toString('hex'), sheet: encryptSecret(sheetUrl.trim()), by, at: new Date().toISOString() } satisfies PushRec))
  return appsScript(sheetUrl.trim(), `${o.origin}/api/cham-cong/sheet/push`, token)
}

export async function checkPushToken(token: string): Promise<boolean> {
  const pr = await pushRec()
  if (!pr || !token) return false
  const a = sha(token), b = Buffer.from(pr.tokenHash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

function appsScript(sheetUrl: string, webUrl: string, token: string): string {
  return `// Gửi dữ liệu call từ Google Sheet về web chấm công.
// Chạy bằng tài khoản Google của bạn — chỉ cần quyền XEM sheet. Mã chỉ ĐỌC sheet, không sửa gì.
// Cài 1 lần: bấm ▶ Chạy (hàm caiDat đã được chọn sẵn) → cho phép quyền. Sau đó tự gửi mỗi giờ (${AUTO_FROM_H}h–${AUTO_TO_H}h).
// Muốn gửi ngay: chọn hàm "guiNgay" → ▶ Chạy.
const SHEET_URL = ${JSON.stringify(sheetUrl)};
const WEB = ${JSON.stringify(webUrl)};
const MA_BI_MAT = ${JSON.stringify(token)}; // đừng gửi mã này cho ai

function caiDat() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('tuDong').timeBased().everyHours(1).create();
  guiNgay();
}

function tuDong() {
  var h = Number(Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'H'));
  if (h >= ${AUTO_FROM_H} && h < ${AUTO_TO_H}) guiNgay();
}

function guiNgay() {
  var ss = SpreadsheetApp.openByUrl(SHEET_URL);
  var gid = (SHEET_URL.match(/gid=(\\d+)/) || [])[1];
  var sh = ss.getSheets().filter(function (s) { return String(s.getSheetId()) === gid; })[0] || ss.getSheets()[0];
  var rows = sh.getDataRange().getDisplayValues();
  var body = Utilities.gzip(Utilities.newBlob(JSON.stringify({ v: 1, sheet: sh.getName(), rows: rows }), 'application/json'));
  var kq = '';
  for (var i = 0; i < 3; i++) {
    try {
      var r = UrlFetchApp.fetch(WEB, { method: 'post', contentType: 'application/gzip', payload: body.getBytes(), headers: { Authorization: 'Bearer ' + MA_BI_MAT }, muteHttpExceptions: true });
      kq = r.getResponseCode() + ' ' + r.getContentText().slice(0, 800);
      if (r.getResponseCode() < 500) break;
    } catch (e) { kq = String(e); }
    Utilities.sleep(10000);
  }
  Logger.log(kq);
}
`
}

/** Dữ liệu sheet (mảng dòng) → file .xlsx để lưu + đọc như file call tải lên */
function rowsToXlsx(rows: string[][], name: string): Buffer {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), (name.replace(/[\\/?*[\]:]/g, ' ').trim() || 'Call').slice(0, 31))
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true }))
}

/** Năm / tháng / giờ hiện tại theo giờ Việt Nam */
function vnNow() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: 'numeric', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]))
  return { y: Number(parts.year), m: Number(parts.month), h: Number(parts.hour) }
}

/** Nhận dữ liệu Apps Script gửi về: lưu vào tháng này (và tháng trước nếu chưa duyệt, đang lấy từ sheet) */
export async function receivePush(rows: string[][], sheetName: string) {
  const pr = await pushRec()
  if (!pr) throw new HttpError(401, 'Web đã ngừng nhận dữ liệu từ Google Sheet')
  const savePr = (ok: boolean, msg: string) => setSetting(PUSH, JSON.stringify({ ...pr, lastAt: new Date().toISOString(), lastOk: ok, lastMsg: msg.slice(0, 1500) }))
  try {
    const buf = rowsToXlsx(rows, sheetName)
    const info = P.callFileInfo(buf)
    if (!info.fmt) throw new HttpError(400, `Sheet không giống dữ liệu call (không thấy cột Mã nhân viên + Ngày / Giờ check-in). Tiêu đề đọc được: ${info.headers.slice(0, 30).join(' | ') || '(trống)'}`)
    const have = P.callMonths(buf)
    const { y: cy, m: cm } = vnNow()
    const prev: [number, number] = cm === 1 ? [12, cy - 1] : [cm - 1, cy]
    const out: string[] = []
    let anyOk = false
    for (const [m, y, isPrev] of [[...prev, true], [cm, cy, false]] as [number, number, boolean][]) {
      if (!have[ym(m, y)]) continue
      if (isPrev) {
        const p = await prisma.ccPeriod.findUnique({ where: { year_month: { year: y, month: m } }, include: { files: { where: { kind: 'CALL_DETAIL' }, select: { id: true } } } })
        const sid = (await readJson<SyncState>(SYNC(ym(m, y))))?.fileId
        // Tháng trước: chỉ cập nhật khi đang lấy từ sheet (hoặc chưa có call nào) — không đè tháng đã tải file tay
        if (!p || p.status === 'approved' || (p.files.length && !p.files.some(f => f.id === sid))) continue
      }
      try {
        const s = await ingest(m, y, buf, 'Apps Script (Google Sheet)', true)
        anyOk = true
        out.push(`T${m}/${y}: ${s.changed ? `${s.calls} call${s.recalculated ? ', đã tự tính lại' : ''}` : 'không có gì mới'}`)
      } catch (e: any) {
        out.push(`T${m}/${y}: ${e?.message ?? e}`)
      }
    }
    if (!out.length) {
      const list = Object.entries(have).sort().map(([k, n]) => `${k.slice(5)}/${k.slice(0, 4)}: ${n} call`).join('; ')
      throw new HttpError(400, `Sheet không có call tháng ${cm}/${cy} hoặc tháng trước chưa duyệt${list ? ` (sheet có: ${list})` : ''}`)
    }
    const msg = out.join(' · ') + (info.missing.length ? ` · ⚠ thiếu cột ${info.missing.join('; ')}` : '')
    await savePr(anyOk, msg)
    return { ok: anyOk, message: msg }
  } catch (e: any) {
    await savePr(false, e?.message ?? String(e)).catch(() => {})
    throw e
  }
}

// ─── Lưu dữ liệu vào kỳ ──────────────────────────────────────────────────────

const g = globalThis as unknown as { __ccSheetBusy?: Set<string>; __ccSheetTimer?: ReturnType<typeof setInterval> }
const busy = (g.__ccSheetBusy ??= new Set())

/** Lưu dữ liệu call (file .xlsx) vào 1 tháng: thay bản lần trước, tự tính lại nếu bảng đã tính. Lỗi → ghi trạng thái, giữ dữ liệu cũ. */
async function ingest(month: number, year: number, buf: Buffer, by: string, auto: boolean): Promise<SyncState> {
  const key = ym(month, year)
  if (busy.has(key)) throw new HttpError(409, 'Đang nhận dữ liệu cho tháng này — đợi chút rồi tải lại trang')
  busy.add(key)
  const prev = (await readJson<SyncState>(SYNC(key))) ?? {}
  const save = (s: SyncState) => setSetting(SYNC(key), JSON.stringify(s))
  try {
    const p = (await getPeriod(month, year))!
    if (p.status === 'approved') throw new HttpError(409, 'Bảng công tháng này đã duyệt — không lấy dữ liệu mới')
    if (!P.detectKinds(buf).includes('CALL_DETAIL')) throw new HttpError(400, 'Sheet không giống dữ liệu call chi tiết (không thấy các cột Mã nhân viên + Thời gian / Ngày + Giờ check-in)')
    const calls = P.parseCallDetail(buf, month, year)
    if (!calls.length) {
      const have = Object.entries(P.callMonths(buf)).sort().map(([k, n]) => `${k.slice(5)}/${k.slice(0, 4)}: ${n.toLocaleString('vi-VN')} call`)
      throw new HttpError(400, `Sheet chưa có call tháng ${month}/${year}${have.length ? ` (sheet đang có: ${have.join('; ')} — chọn đúng kỳ ở ô "Kỳ chấm công")` : ''}. Giữ nguyên dữ liệu đã lấy trước đó`)
    }
    // Dấu vân tay = nội dung call của tháng (file xuất mỗi lần một khác dù dữ liệu y nguyên)
    const hash = createHash('sha256').update(JSON.stringify(calls.map(c => [c.code, +c.at, c.org, c.orgCode, c.status, c.note, c.task, c.prospect ? 1 : 0, c.kind, c.group ?? '', c.position ?? '']))).digest('hex')
    const stillThere = prev.fileId ? await prisma.ccFile.findFirst({ where: { id: prev.fileId, periodId: p.id } }) : null
    if (hash === prev.hash && stillThere) {
      const s: SyncState = { ...prev, at: new Date().toISOString(), ok: true, changed: false, error: undefined, by, recalculated: false }
      await save(s)
      return s
    }
    const info = describeFile('CALL_DETAIL', buf, month, year)
    const stamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
    const { key: fileKey, fileName } = await saveFileUnique(`chamcong/${key}/CALL_DETAIL`, `Google Sheet - call chi tiet T${month}.${year}.xlsx`, buf)
    const f = await prisma.ccFile.create({ data: { periodId: p.id, kind: 'CALL_DETAIL', fileName, fileKey, size: buf.length, info: `Từ Google Sheet, lấy lúc ${stamp} · ${info}`, uploadedBy: auto ? `Tự động (${by})` : by } })
    if (stillThere) {
      await prisma.ccFile.delete({ where: { id: stillThere.id } }).catch(() => {})
      await deleteFile(stillThere.fileKey).catch(() => {})
    }
    // Có dữ liệu mới → tự tính công luôn (mới có call thì ra bảng sơ bộ; ô sửa tay giữ nguyên)
    let recalculated = false
    try { await computePeriod(month, year); recalculated = true } catch (e: any) { console.error('[cham-cong] tính công sau khi lấy Google Sheet', key, e?.message ?? e) }
    const s: SyncState = { at: new Date().toISOString(), ok: true, changed: true, info, hash, fileId: f.id, calls: calls.length, by, recalculated }
    await save(s)
    return s
  } catch (e: any) {
    await save({ ...prev, at: new Date().toISOString(), ok: false, changed: false, error: e?.message ?? String(e), by, recalculated: false }).catch(() => {})
    throw e
  } finally {
    busy.delete(key)
  }
}

// ─── Cách 2: link công khai ──────────────────────────────────────────────────

/** Tải sheet bằng link công khai của tháng rồi lưu vào kỳ */
export async function syncSheet(month: number, year: number, by: string, opts: { auto?: boolean; buf?: Buffer } = {}): Promise<SyncState> {
  if (await pushRec()) throw new HttpError(400, 'Đang dùng Apps Script — dữ liệu do Google tự gửi về mỗi giờ. Muốn gửi ngay: mở script.google.com → dự án → chọn hàm guiNgay → ▶ Chạy')
  let buf = opts.buf
  if (!buf) {
    const l = await linkFor(month, year)
    if (!l || 'off' in l) throw new HttpError(400, 'Chưa có link Google Sheet cho tháng này')
    try { buf = await downloadSheet(l.url) } catch (e: any) {
      const prev = (await readJson<SyncState>(SYNC(ym(month, year)))) ?? {}
      await setSetting(SYNC(ym(month, year)), JSON.stringify({ ...prev, at: new Date().toISOString(), ok: false, changed: false, error: e?.message ?? String(e), by, recalculated: false })).catch(() => {})
      throw e
    }
  }
  return ingest(month, year, buf, by, !!opts.auto)
}

/** Link công khai: tháng này + tháng trước (chưa duyệt, có link) — lấy lại khi lần gần nhất đã quá AUTO_EVERY_H giờ */
export async function autoTick() {
  if (await pushRec()) return // đang dùng Apps Script gửi về
  const { y: cy, m: cm, h } = vnNow()
  if (h < AUTO_FROM_H || h >= AUTO_TO_H) return
  const months = [cm === 1 ? [12, cy - 1] : [cm - 1, cy], [cm, cy]]
  for (const [m, y] of months) {
    try {
      const l = await linkFor(m, y)
      if (!l || 'off' in l) continue
      const p = await prisma.ccPeriod.findUnique({ where: { year_month: { year: y, month: m } } })
      if (p?.status === 'approved') continue
      if (!p && !(m === cm && y === cy)) continue
      const st = await readJson<SyncState>(SYNC(ym(m, y)))
      if (!(m === cm && y === cy) && !st?.fileId) continue // tháng trước chưa từng lấy được từ sheet → không đụng
      if (st?.at && Date.now() - +new Date(st.at) < AUTO_EVERY_H * 3600_000 - 5 * 60_000) continue
      await syncSheet(m, y, 'Tự động', { auto: true })
    } catch (e: any) {
      if (e?.status !== 409) console.error(`[cham-cong] tự lấy Google Sheet T${m}/${y}:`, e?.message ?? e)
    }
  }
}

export function startSheetSchedule() {
  if (g.__ccSheetTimer || process.env.SHEET_SYNC_DISABLED === '1' || process.env.BACKUP_DISABLED === '1') return
  setTimeout(() => { autoTick().catch(() => {}) }, 90_000)
  g.__ccSheetTimer = setInterval(() => { autoTick().catch(() => {}) }, 15 * 60_000)
}
