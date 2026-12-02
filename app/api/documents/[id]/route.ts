import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireAdmin, requireUser } from '@/lib/auth'
import { deleteFile, downloadResponse, readFile } from '@/lib/storage'

export const dynamic = 'force-dynamic'

type Ctx = { params: { id: string } }

export const GET = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('KHO_FILE')
  const d = await prisma.generatedDocument.findUniqueOrThrow({ where: { id: Number(params.id) } })
  return downloadResponse(await readFile(d.fileKey), d.fileName)
})

// File đã sinh là bất biến; chỉ admin được xóa (VD tạo nhầm)
export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireAdmin()
  const d = await prisma.generatedDocument.findUniqueOrThrow({ where: { id: Number(params.id) } })
  await deleteFile(d.fileKey)
  await prisma.generatedDocument.delete({ where: { id: d.id } })
  return NextResponse.json({ ok: true })
})
