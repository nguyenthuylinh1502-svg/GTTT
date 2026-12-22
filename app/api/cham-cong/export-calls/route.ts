// Xuất "File kiểm tra call": call máy đã xử lý (đạt / không đạt giờ, loại call, được tính) + bảng đếm + công theo ngày
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { buildGrid, monthYear, type StoredResult } from '@/lib/chamcong/service'
import { buildCallCheckXlsx } from '@/lib/chamcong/exportCalls'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'view')
  const { month, year } = monthYear(new URL(req.url).searchParams)
  const p = await prisma.ccPeriod.findUnique({ where: { year_month: { year, month } }, include: { overrides: true, files: { orderBy: { createdAt: 'asc' } } } })
  if (!p?.result) throw new HttpError(400, 'Chưa tính công tháng này')
  const res: StoredResult = JSON.parse(p.result)
  // "Quy tắc khác" (máy không tự áp dụng) lấy theo hiện tại — thêm sau lần tính vẫn hiện trong sheet Hướng dẫn
  if (res.rulesUsed) {
    const notes = await prisma.ccRuleChange.findMany({ where: { key: 'note', fromDate: { lte: `${year}-${String(month).padStart(2, '0')}-31` } }, orderBy: [{ fromDate: 'asc' }, { id: 'asc' }] })
    res.rulesUsed.changes = [...res.rulesUsed.changes.filter(c => c.key !== 'note'), ...notes.map(r => ({ id: r.id, from: r.fromDate, key: r.key, value: r.value, note: r.note, scope: r.scope }))]
  }
  const buf = buildCallCheckXlsx(res, buildGrid(p, true), p.files)
  const name = `Kiểm tra call GP T${month}.${String(year).slice(2)}.xlsx`
  return new Response(new Uint8Array(buf), {
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` },
  })
})
