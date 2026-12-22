// Call chi tiết từ Google Sheet: lưu link (+ lấy dữ liệu ngay) / lấy lại ngay / ngừng lấy
import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { monthYear } from '@/lib/chamcong/service'
import { setSheetLink, sheetStatus, syncSheet } from '@/lib/chamcong/sheetSync'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'view')
  const { month, year } = monthYear(new URL(req.url).searchParams)
  return NextResponse.json(await sheetStatus(month, year))
})

/** body: { month, year, url? } — có url thì lưu link mới rồi lấy dữ liệu; không có thì lấy lại ngay bằng link đang dùng */
export const POST = handle(async (req: Request) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const body = await req.json().catch(() => ({}))
  const { month, year } = monthYear(body)
  const by = u.fullName || u.phone
  if (body.url != null) {
    const url = String(body.url).trim()
    if (!url || url.length > 2000) throw new HttpError(400, 'Dán link Google Sheet')
    await setSheetLink(month, year, url, by)
  }
  try {
    const sync = await syncSheet(month, year, by)
    return NextResponse.json({ ok: true, sync, status: await sheetStatus(month, year) })
  } catch (e: any) {
    // Link đã lưu nhưng lấy dữ liệu lỗi → vẫn trả trạng thái để web hiện lỗi + cách sửa
    if (body.url != null && e instanceof HttpError) return NextResponse.json({ ok: false, error: e.message, status: await sheetStatus(month, year) })
    throw e
  }
})

/** Ngừng lấy từ Google Sheet (từ tháng này; các tháng sau cũng ngừng cho tới khi dán link mới) */
export const DELETE = handle(async (req: Request) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const { month, year } = monthYear(new URL(req.url).searchParams)
  await setSheetLink(month, year, null, u.fullName || u.phone)
  return NextResponse.json({ ok: true, status: await sheetStatus(month, year) })
})
