// Cập nhật 1 phản hồi: trạng thái xử lý, ghi chú, ngày (sửa tay), NV, kỳ
import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getPeriod } from '@/lib/chamcong/service'

export const dynamic = 'force-dynamic'
const STATUS = ['new', 'doing', 'done', 'nochange']
const KIND = ['confirm', 'reject', 'reply']

export const PATCH = handle(async (req: Request, { params }: { params: { id: string } }) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const id = Number(params.id)
  const b = await req.json()
  const data: Record<string, unknown> = {}
  if (b.status !== undefined) {
    if (!STATUS.includes(b.status)) throw new HttpError(400, 'Trạng thái không hợp lệ')
    data.status = b.status
    data.handledBy = u.fullName || u.phone
  }
  if (b.kind !== undefined) { // admin sửa loại khi máy hiểu sai
    if (!KIND.includes(b.kind)) throw new HttpError(400, 'Loại phản hồi không hợp lệ')
    data.kind = b.kind
    if (b.status === undefined) data.status = b.kind === 'confirm' ? 'nochange' : 'new'
  }
  if (b.adminNote !== undefined) data.adminNote = String(b.adminNote ?? '').slice(0, 2000) || null
  if (b.code !== undefined) data.code = b.code ? String(b.code).trim().slice(0, 20) : null
  if (Array.isArray(b.days)) {
    data.days = JSON.stringify(b.days
      .map((x: any) => ({ d: Number(x?.d), ...(x?.s === 'AM' || x?.s === 'PM' ? { s: x.s } : {}) }))
      .filter((x: any) => x.d >= 1 && x.d <= 31)
      .sort((a: any, c: any) => a.d - c.d))
  }
  if (b.month !== undefined && b.year !== undefined) data.periodId = (await getPeriod(Number(b.month), Number(b.year)))!.id
  const r = await prisma.ccFeedback.update({ where: { id }, data })
  return NextResponse.json({ ...r, days: JSON.parse(r.days), reasons: JSON.parse(r.reasons) })
})
