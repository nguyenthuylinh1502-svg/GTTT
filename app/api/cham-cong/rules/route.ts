// Quy tắc bổ sung có ngày hiệu lực (dùng chung mọi tháng). Thêm / xóa → tự tính lại các tháng chịu ảnh hưởng (giữ ô sửa tay).
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { checkRuleChange } from '@/lib/chamcong/ruleChanges'
import { recalcFrom } from '@/lib/chamcong/service'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireUser('CHAM_CONG', 'view')
  return NextResponse.json(await prisma.ccRuleChange.findMany({ orderBy: [{ fromDate: 'desc' }, { id: 'desc' }] }))
})

export const POST = handle(async (req: Request) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const b = await req.json()
  const fromDate = String(b.fromDate ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) throw new HttpError(400, 'Chọn ngày bắt đầu hiệu lực')
  const key = String(b.key ?? ''), value = String(b.value ?? '').trim(), note = String(b.note ?? '').trim().slice(0, 1000) || null
  const scope = String(b.scope ?? '').replace(/\s+/g, ' ').trim() || null
  const err = checkRuleChange(key, value, scope)
  if (err) throw new HttpError(400, err)
  if (key === 'note' && !note) throw new HttpError(400, 'Ghi nội dung quy tắc ở ô Ghi chú')
  const row = await prisma.ccRuleChange.create({ data: { fromDate, key, value, scope, note, createdBy: u.fullName || u.phone } })
  const recalc = key === 'note' ? { done: [], locked: [], failed: [] } : await recalcFrom(fromDate)
  return NextResponse.json({ row, recalc })
})

export const DELETE = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'edit')
  const id = Number(new URL(req.url).searchParams.get('id'))
  if (!id) throw new HttpError(400, 'Thiếu id')
  const row = await prisma.ccRuleChange.findUnique({ where: { id } })
  if (!row) throw new HttpError(404, 'Không có quy tắc này')
  await prisma.ccRuleChange.delete({ where: { id } })
  const recalc = row.key === 'note' ? { done: [], locked: [], failed: [] } : await recalcFrom(row.fromDate)
  return NextResponse.json({ ok: true, recalc })
})
