import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { checkRuleChange } from '@/lib/chamcong/ruleChanges'

export const dynamic = 'force-dynamic'

/** Quy tắc bổ sung có ngày hiệu lực (dùng chung mọi tháng) */
export const GET = handle(async () => {
  await requireUser('CHAM_CONG', 'view')
  return NextResponse.json(await prisma.ccRuleChange.findMany({ orderBy: [{ fromDate: 'desc' }, { id: 'desc' }] }))
})

export const POST = handle(async (req: Request) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const b = await req.json()
  const fromDate = String(b.fromDate ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) throw new HttpError(400, 'Chọn ngày bắt đầu hiệu lực')
  const key = String(b.key ?? ''), value = String(b.value ?? '').trim(), note = String(b.note ?? '').trim() || null
  const err = checkRuleChange(key, value)
  if (err) throw new HttpError(400, err)
  if (key === 'note' && !note) throw new HttpError(400, 'Ghi nội dung quy tắc ở ô Ghi chú')
  return NextResponse.json(await prisma.ccRuleChange.create({ data: { fromDate, key, value, note, createdBy: u.fullName || u.phone } }))
})

export const DELETE = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'edit')
  const id = Number(new URL(req.url).searchParams.get('id'))
  if (!id) throw new HttpError(400, 'Thiếu id')
  await prisma.ccRuleChange.delete({ where: { id } })
  return NextResponse.json({ ok: true })
})
