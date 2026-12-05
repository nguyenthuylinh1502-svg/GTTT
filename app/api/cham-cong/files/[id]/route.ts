import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { contentTypeOf, deleteFile, readFile } from '@/lib/storage'
import { assertEditable } from '@/lib/chamcong/service'

export const dynamic = 'force-dynamic'

async function get(id: string) {
  const f = await prisma.ccFile.findUnique({ where: { id: Number(id) }, include: { period: true } })
  if (!f) throw new HttpError(404, 'Không tìm thấy file')
  return f
}

/** Tải lại file gốc */
export const GET = handle(async (_req: Request, { params }: { params: { id: string } }) => {
  await requireUser('CHAM_CONG', 'view')
  const f = await get(params.id)
  const buf = await readFile(f.fileKey)
  return new Response(new Uint8Array(buf), { headers: { 'Content-Type': contentTypeOf(f.fileName), 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.fileName)}` } })
})

export const DELETE = handle(async (_req: Request, { params }: { params: { id: string } }) => {
  await requireUser('CHAM_CONG', 'edit')
  const f = await get(params.id)
  assertEditable(f.period)
  await prisma.ccFile.delete({ where: { id: f.id } })
  await deleteFile(f.fileKey).catch(() => {})
  // Đánh dấu cần tính lại
  await prisma.ccPeriod.update({ where: { id: f.periodId }, data: { computedAt: null } })
  return NextResponse.json({ ok: true })
})
