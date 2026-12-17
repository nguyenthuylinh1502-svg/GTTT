// Cài đặt Gmail cho chấm công. Xem trạng thái: người có quyền Chấm công. Sửa / thử kết nối: chỉ admin.
// Mật khẩu ứng dụng chỉ đi một chiều (nhập vào → mã hóa lưu DB), không bao giờ trả ra.
import { NextResponse } from 'next/server'
import { handle, HttpError, requireAdmin, requireUser } from '@/lib/auth'
import { getMailPublic, mailAuth, saveMailSettings } from '@/lib/mail/config'
import { smtpVerify } from '@/lib/mail/smtp'
import { ImapClient } from '@/lib/mail/imap'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireUser('CHAM_CONG', 'view')
  return NextResponse.json(await getMailPublic())
})

export const PUT = handle(async (req: Request) => {
  await requireAdmin()
  const b = await req.json()
  try {
    await saveMailSettings({
      address: typeof b.address === 'string' ? b.address : undefined,
      senderName: typeof b.senderName === 'string' ? b.senderName : undefined,
      password: typeof b.password === 'string' && b.password.trim() ? b.password : undefined,
      clearPassword: !!b.clearPassword,
      enabled: typeof b.enabled === 'boolean' ? b.enabled : undefined,
    })
  } catch (e: any) { throw new HttpError(400, e.message) }
  return NextResponse.json(await getMailPublic())
})

/** Thử đăng nhập gửi (SMTP) + đọc (IMAP) — không gửi thư nào */
export const POST = handle(async () => {
  await requireAdmin()
  let auth
  try { auth = await mailAuth() } catch (e: any) { throw new HttpError(400, e.message) }
  const out: { smtp: string; imap: string } = { smtp: 'ok', imap: 'ok' }
  try { await smtpVerify(auth) } catch (e: any) { out.smtp = e.message }
  try { const c = await ImapClient.connect(auth); await c.select('INBOX'); c.close() } catch (e: any) { out.imap = e.message }
  return NextResponse.json(out)
})
