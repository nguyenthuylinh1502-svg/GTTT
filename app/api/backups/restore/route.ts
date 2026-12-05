// Khôi phục: chọn 1 bản trong danh sách ({name}) hoặc tải lên file .zip (form "file")
import fs from 'fs'
import { NextResponse } from 'next/server'
import { handle, HttpError, requireAdmin } from '@/lib/auth'
import { backupPath, restoreBackup } from '@/lib/backup'

export const POST = handle(async (req: Request) => {
  await requireAdmin()
  let buf: Buffer
  if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
    const f = (await req.formData()).get('file')
    if (!f || typeof f === 'string') throw new HttpError(400, 'Chưa chọn file sao lưu')
    buf = Buffer.from(await f.arrayBuffer())
  } else {
    const { name } = await req.json()
    let p: string
    try { p = backupPath(String(name)) } catch (e: any) { throw new HttpError(400, e.message) }
    if (!fs.existsSync(p)) throw new HttpError(404, 'Không thấy bản sao lưu')
    buf = fs.readFileSync(p)
  }
  try {
    return NextResponse.json(await restoreBackup(buf))
  } catch (e: any) {
    throw new HttpError(400, e.message)
  }
})
