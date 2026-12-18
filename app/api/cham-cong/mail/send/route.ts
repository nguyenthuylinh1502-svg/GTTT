// Gửi bảng công cá nhân qua email. GET: nhật ký đã gửi của kỳ. POST { preview: code } = xem trước, không gửi.
import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { monthYear } from '@/lib/chamcong/service'
import { parseDeadline, previewMail, sendAttendanceMails } from '@/lib/chamcong/mailing'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'view')
  const { month, year } = monthYear(new URL(req.url).searchParams)
  const p = await prisma.ccPeriod.findUnique({ where: { year_month: { year, month } } })
  if (!p) return NextResponse.json([])
  const logs = await prisma.ccMailLog.findMany({ where: { periodId: p.id }, orderBy: { sentAt: 'desc' }, select: { code: true, email: true, sentAt: true, sentBy: true, deadline: true } })
  return NextResponse.json(logs)
})

export const POST = handle(async (req: Request) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const b = await req.json()
  const { month, year } = monthYear(b)
  const deadline = parseDeadline(b.deadline) // "YYYY-MM-DDTHH:mm" — admin tự chọn ngày + giờ
  try {
    if (b.preview !== undefined) return NextResponse.json(await previewMail(month, year, String(b.preview), deadline))
    const codes = Array.isArray(b.codes) ? b.codes.map(String) : null
    return NextResponse.json(await sendAttendanceMails(month, year, codes, deadline, u.fullName || u.phone))
  } catch (e: any) {
    if (e instanceof HttpError) throw e
    throw new HttpError(400, e.message)
  }
})
