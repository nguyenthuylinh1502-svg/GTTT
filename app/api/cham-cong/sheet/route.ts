// Call chi tiết từ Google Sheet: lưu link công khai (+ lấy ngay) / lấy lại ngay / tạo mã Apps Script / ngừng lấy
import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { monthYear } from '@/lib/chamcong/service'
import { createPushScript, downloadSheet, NOT_SHARED, setSheetLink, sheetStatus, syncSheet } from '@/lib/chamcong/sheetSync'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'view')
  const { month, year } = monthYear(new URL(req.url).searchParams)
  return NextResponse.json(await sheetStatus(month, year))
})

/**
 * body { action: 'script', url, month, year } → tạo mã Apps Script (sheet chỉ mở cho một số tài khoản)
 * body { month, year, url }                  → link công khai: thử tải; tải được thì lưu link + lấy dữ liệu
 * body { month, year }                       → lấy lại ngay bằng link công khai đang dùng
 */
export const POST = handle(async (req: Request) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const body = await req.json().catch(() => ({}))
  const { month, year } = monthYear(body)
  const by = u.fullName || u.phone
  const url = body.url != null ? String(body.url).trim() : null
  if (url != null && (!url || url.length > 2000)) throw new HttpError(400, 'Dán link Google Sheet')

  if (body.action === 'script') {
    const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
    const origin = req.headers.get('origin') || (host ? `https://${host}` : '')
    const script = await createPushScript(url ?? '', origin, by)
    return NextResponse.json({ ok: true, script, status: await sheetStatus(month, year) })
  }

  if (url != null) {
    let buf: Buffer
    try { buf = await downloadSheet(url) } catch (e: any) {
      // Không lưu link khi máy chủ không vào được sheet; sheet riêng tư → web gợi ý cách Apps Script
      if (e instanceof HttpError && e.message === NOT_SHARED) return NextResponse.json({ ok: false, code: 'NOT_SHARED', error: NOT_SHARED, status: await sheetStatus(month, year) })
      throw e
    }
    await setSheetLink(month, year, url, by)
    try {
      const sync = await syncSheet(month, year, by, { buf })
      return NextResponse.json({ ok: true, sync, status: await sheetStatus(month, year) })
    } catch (e: any) {
      if (e instanceof HttpError) return NextResponse.json({ ok: false, error: e.message, status: await sheetStatus(month, year) })
      throw e
    }
  }
  const sync = await syncSheet(month, year, by)
  return NextResponse.json({ ok: true, sync, status: await sheetStatus(month, year) })
})

/** Ngừng lấy từ Google Sheet (cả 2 cách; mã Apps Script cũ hết hiệu lực) */
export const DELETE = handle(async (req: Request) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const { month, year } = monthYear(new URL(req.url).searchParams)
  await setSheetLink(month, year, null, u.fullName || u.phone)
  return NextResponse.json({ ok: true, status: await sheetStatus(month, year) })
})
