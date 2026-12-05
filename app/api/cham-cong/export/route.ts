// Xuất bảng chấm công ra Excel theo mẫu
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { buildGrid, loadTemplate } from '@/lib/chamcong/service'
import { monthYear } from '@/lib/chamcong/service'
import { buildAttendanceXlsx } from '@/lib/chamcong/exportXlsx'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'view')
  const { month, year } = monthYear(new URL(req.url).searchParams)
  const p = await prisma.ccPeriod.findUnique({ where: { year_month: { year, month } }, include: { overrides: true } })
  if (!p?.result) throw new HttpError(400, 'Chưa tính công tháng này')
  const grid = buildGrid(p, true)
  const tpl = await loadTemplate(p.id, month, year)
  const buf = buildAttendanceXlsx(grid, month, year, tpl)
  const name = `Bảng chấm công GP T${month}.${String(year).slice(2)}${p.status === 'approved' ? '' : ' (nháp)'}.xlsx`
  return new Response(new Uint8Array(buf), {
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` },
  })
})
