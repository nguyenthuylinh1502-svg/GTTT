// Danh bạ email nhân viên (dùng gửi bảng công + nhận diện người phản hồi)
import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isEmail } from '@/lib/mail/config'
import { importContactsFromRoster } from '@/lib/chamcong/mailing'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireUser('CHAM_CONG', 'view')
  return NextResponse.json(await prisma.ccContact.findMany({ orderBy: { code: 'asc' } }))
})

/** Sửa / thêm / xóa 1 email: { code, name?, email } — email rỗng = xóa */
export const PUT = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'edit')
  const b = await req.json()
  const code = String(b.code ?? '').trim()
  if (!/^[A-Za-z0-9]{2,20}$/.test(code)) throw new HttpError(400, 'Mã NV không hợp lệ')
  const email = String(b.email ?? '').trim().toLowerCase()
  if (!email) { await prisma.ccContact.deleteMany({ where: { code } }); return NextResponse.json({ ok: true }) }
  if (!isEmail(email)) throw new HttpError(400, 'Email không hợp lệ')
  const name = b.name ? String(b.name).trim().slice(0, 120) : null
  await prisma.ccContact.upsert({ where: { code }, update: { email, source: 'tay', ...(name ? { name } : {}) }, create: { code, email, name, source: 'tay' } })
  return NextResponse.json({ ok: true })
})

/** Tải file "Thông tin nhân sự" → lấy cột Mail (mọi sheet) */
export const POST = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'edit')
  const f = (await req.formData()).get('file')
  if (!f || typeof f === 'string') throw new HttpError(400, 'Chưa chọn file')
  if (f.size > 20 * 1024 * 1024) throw new HttpError(400, 'File quá lớn')
  const r = await importContactsFromRoster(Buffer.from(await f.arrayBuffer()))
  if (!r.total) throw new HttpError(400, 'Không thấy cột Mail / Email có địa chỉ hợp lệ trong file (cần cột "Mã NV" và "Mail")')
  return NextResponse.json(r)
})
