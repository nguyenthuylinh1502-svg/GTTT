import fs from 'fs'
import { handle, HttpError, requireAdmin } from '@/lib/auth'
import { backupPath } from '@/lib/backup'

export const dynamic = 'force-dynamic'

export const GET = handle(async (_r: Request, { params }: { params: { name: string } }) => {
  await requireAdmin()
  let p: string
  try { p = backupPath(decodeURIComponent(params.name)) } catch (e: any) { throw new HttpError(400, e.message) }
  if (!fs.existsSync(p)) throw new HttpError(404, 'Không thấy bản sao lưu')
  return new Response(fs.readFileSync(p), { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${params.name}"` } })
})
