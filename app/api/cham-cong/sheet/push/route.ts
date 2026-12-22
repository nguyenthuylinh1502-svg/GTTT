// Nhận dữ liệu call do Apps Script (chạy bằng tài khoản Google của người dùng) gửi về.
// Không dùng phiên đăng nhập — xác thực bằng mã bí mật (Bearer) tạo trên web; web chỉ lưu bản băm của mã.
// Giới hạn: sai mã nhiều lần → chặn IP 15 phút; tối đa 1 lần gửi / phút; gói tối đa 40 MB (giải nén ≤ 200 MB).
import { NextResponse } from 'next/server'
import { gunzipSync } from 'zlib'
import { handle, HttpError } from '@/lib/auth'
import { checkPushToken, receivePush } from '@/lib/chamcong/sheetSync'

export const dynamic = 'force-dynamic'
const MAX = 40 * 1024 * 1024, MAX_RAW = 200 * 1024 * 1024
const WINDOW = 15 * 60_000, LIMIT_IP = 10, LIMIT_ALL = 50
const fails = new Map<string, { n: number; until: number }>()
let lastOk = 0

function clientIp(req: Request) {
  return req.headers.get('x-forwarded-for')?.split(',').map(s => s.trim()).filter(Boolean).pop() || 'unknown'
}
function count(key: string) { const f = fails.get(key); return f && f.until > Date.now() ? f.n : 0 }
function addFail(key: string) {
  const now = Date.now()
  if (fails.size > 2000) for (const [k, v] of fails) if (v.until <= now) fails.delete(k)
  const f = fails.get(key)
  const cur = f && f.until > now ? f : { n: 0, until: now + WINDOW }
  cur.n++
  fails.set(key, cur)
}

export const POST = handle(async (req: Request) => {
  const ip = clientIp(req)
  if (count('ip:' + ip) >= LIMIT_IP || count('all') >= LIMIT_ALL) throw new HttpError(429, 'Sai mã quá nhiều lần — thử lại sau 15 phút')
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token || token.length > 200 || !(await checkPushToken(token))) {
    addFail('ip:' + ip); addFail('all')
    throw new HttpError(401, 'Mã bí mật không đúng hoặc đã bị thay — vào web, mục Call chi tiết, bấm "Tạo lại mã Apps Script" rồi dán lại đoạn mã mới')
  }
  if (Date.now() - lastOk < 60_000) throw new HttpError(429, 'Gửi quá dày — đợi 1 phút rồi gửi lại')
  if (Number(req.headers.get('content-length') || 0) > MAX) throw new HttpError(413, 'Dữ liệu quá lớn (trên 40 MB)')
  // Đọc có giới hạn dung lượng
  const reader = req.body?.getReader()
  if (!reader) throw new HttpError(400, 'Không có dữ liệu')
  const chunks: Buffer[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX) { await reader.cancel().catch(() => {}); throw new HttpError(413, 'Dữ liệu quá lớn (trên 40 MB)') }
    chunks.push(Buffer.from(value))
  }
  let raw = Buffer.concat(chunks)
  if (raw[0] === 0x1f && raw[1] === 0x8b) {
    try { raw = gunzipSync(raw, { maxOutputLength: MAX_RAW }) } catch { throw new HttpError(400, 'Dữ liệu nén bị lỗi hoặc quá lớn') }
  }
  let data: any
  try { data = JSON.parse(raw.toString('utf8')) } catch { throw new HttpError(400, 'Dữ liệu không phải JSON') }
  const rows = data?.rows
  if (!Array.isArray(rows) || rows.length > 300_000 || !rows.every((r: unknown) => Array.isArray(r) && r.length <= 200)) throw new HttpError(400, 'Dữ liệu sai dạng (cần rows: mảng các dòng)')
  const clean = rows.map((r: unknown[]) => r.map(v => (v == null ? '' : String(v).slice(0, 2000))))
  lastOk = Date.now()
  const r = await receivePush(clean, String(data.sheet ?? 'Call').slice(0, 100))
  return NextResponse.json(r)
})
