// Tính công cả tháng từ các file đã tải (giữ nguyên các ô đã sửa tay)
import { NextResponse } from 'next/server'
import { handle, requireUser } from '@/lib/auth'
import { computePeriod } from '@/lib/chamcong/service'
import { monthYear } from '@/lib/chamcong/service'

export const dynamic = 'force-dynamic'

export const POST = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'edit')
  const { month, year } = monthYear(await req.json())
  const r = await computePeriod(month, year)
  return NextResponse.json({ employees: r.employees.length, warnings: r.warnings, counts: r.counts })
})
