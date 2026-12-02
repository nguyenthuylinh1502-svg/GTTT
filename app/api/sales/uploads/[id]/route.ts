import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { deleteFile, downloadResponse, readFile } from '@/lib/storage'

export const dynamic = 'force-dynamic'

type Ctx = { params: { id: string } }

export const GET = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('SALE')
  const u = await prisma.saleUpload.findUniqueOrThrow({ where: { id: Number(params.id) } })
  if (!u.fileKey || u.fileDeleted) throw new HttpError(404, 'File gốc đã bị xóa')
  return downloadResponse(await readFile(u.fileKey), u.fileName)
})

// Chỉ xóa FILE GỐC. Hóa đơn đã nhập và các file 08A/BBNT đã sinh vẫn giữ nguyên.
export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('SALE', 'edit')
  const u = await prisma.saleUpload.findUniqueOrThrow({ where: { id: Number(params.id) } })
  if (u.fileKey) await deleteFile(u.fileKey)
  await prisma.saleUpload.update({ where: { id: u.id }, data: { fileDeleted: true } })
  return NextResponse.json({ ok: true })
})
