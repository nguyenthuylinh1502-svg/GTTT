// Phản hồi của NV (đọc từ hộp thư). GET ?month&year: phản hồi của kỳ + phản hồi chưa xác định kỳ. POST: đọc hộp thư ngay.
import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { monthYear } from '@/lib/chamcong/service'
import { pollMailbox } from '@/lib/chamcong/mailing'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'view')
  const { month, year } = monthYear(new URL(req.url).searchParams)
  const p = await prisma.ccPeriod.findUnique({ where: { year_month: { year, month } } })
  const rows = await prisma.ccFeedback.findMany({ where: { OR: [{ periodId: p?.id ?? -1 }, { periodId: null }] }, orderBy: { receivedAt: 'desc' }, take: 500 })
  return NextResponse.json(rows.map(r => ({ ...r, days: JSON.parse(r.days), reasons: JSON.parse(r.reasons), thisPeriod: r.periodId === p?.id })))
})

export const POST = handle(async () => {
  await requireUser('CHAM_CONG', 'edit')
  try { return NextResponse.json(await pollMailbox()) } catch (e: any) { throw new HttpError(400, e.message) }
})
