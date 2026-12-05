// Duyệt / bỏ duyệt bảng công tháng. Đã duyệt thì khóa sửa; tháng sau tự lấy phép tồn từ bảng đã duyệt.
import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getPeriod } from '@/lib/chamcong/service'
import { monthYear } from '@/lib/chamcong/service'

export const dynamic = 'force-dynamic'

export const POST = handle(async (req: Request) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const body = await req.json()
  const { month, year } = monthYear(body)
  const p = await getPeriod(month, year, false)
  if (!p?.result) throw new HttpError(400, 'Chưa tính công tháng này')
  const approve = body.approve !== false
  await prisma.ccPeriod.update({
    where: { id: p.id },
    data: approve ? { status: 'approved', approvedAt: new Date(), approvedBy: u.fullName || u.phone } : { status: 'draft', approvedAt: null, approvedBy: null },
  })
  return NextResponse.json({ ok: true, status: approve ? 'approved' : 'draft' })
})
