// Xem chi tiết 1 ô (lý do, call trong ngày) / sửa tay 1 ô hoặc 1 trường của nhân viên
import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { assertEditable, dayInfo, getPeriod } from '@/lib/chamcong/service'
import { monthYear } from '@/lib/chamcong/service'

export const dynamic = 'force-dynamic'
const FIELD = /^(d([1-9]|[12]\d|3[01])|color:d([1-9]|[12]\d|3[01])|phepThang|phepTonTruoc|status|note|hidden)$/

export const GET = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'view')
  const sp = new URL(req.url).searchParams
  const { month, year } = monthYear(sp)
  const p = await prisma.ccPeriod.findUnique({ where: { year_month: { year, month } }, include: { overrides: { where: { code: String(sp.get('code')) } } } })
  if (!p) throw new HttpError(404, 'Chưa có dữ liệu tháng này')
  const day = Number(sp.get('day'))
  const info = dayInfo(p, String(sp.get('code')), day)
  if (!info) throw new HttpError(404, 'Không tìm thấy ô này')
  return NextResponse.json({ ...info, overrides: p.overrides.filter(o => o.field === `d${day}` || o.field === `color:d${day}`) })
})

export const PUT = handle(async (req: Request) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const body = await req.json()
  const { month, year } = monthYear(body)
  const p = (await getPeriod(month, year, false))
  if (!p) throw new HttpError(404, 'Chưa có dữ liệu tháng này')
  assertEditable(p)
  const code = String(body.code ?? '')
  const changes: { field: string; value: string | null }[] = Array.isArray(body.changes) ? body.changes : [{ field: body.field, value: body.value }]
  const reason = body.reason ? String(body.reason).slice(0, 300) : null
  for (const c of changes) {
    if (!code || !FIELD.test(String(c.field))) throw new HttpError(400, 'Ô sửa không hợp lệ')
    const where = { periodId_code_field: { periodId: p.id, code, field: c.field } }
    if (c.value == null) await prisma.ccOverride.deleteMany({ where: { periodId: p.id, code, field: c.field } }) // về giá trị máy tính
    else {
      const value = String(c.value).trim().slice(0, 500)
      await prisma.ccOverride.upsert({ where, create: { periodId: p.id, code, field: c.field, value, reason, by: u.fullName || u.phone }, update: { value, reason, by: u.fullName || u.phone } })
    }
  }
  return NextResponse.json({ ok: true })
})
