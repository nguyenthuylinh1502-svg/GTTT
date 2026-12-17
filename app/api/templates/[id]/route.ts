import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { downloadResponse, readFile } from '@/lib/storage'

export const dynamic = 'force-dynamic'

type Ctx = { params: { id: string } }

export const GET = handle(async (_r: Request, { params }: Ctx) => {
  await requireAnyOf(DOC_MODULES)
  const t = await prisma.docTemplate.findUniqueOrThrow({ where: { id: Number(params.id) } })
  return downloadResponse(await readFile(t.fileKey), t.name.endsWith('.docx') ? t.name : `${t.name}.docx`)
})

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  await requireUser('QUY_TAC', 'edit')
  const b = await req.json()
  const t = await prisma.docTemplate.findUniqueOrThrow({ where: { id: Number(params.id) } })
  if (b.isActive) await prisma.docTemplate.updateMany({ where: { hospitalId: t.hospitalId, docType: t.docType }, data: { isActive: false } })
  return NextResponse.json(await prisma.docTemplate.update({ where: { id: t.id }, data: { isActive: !!b.isActive } }))
})

export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('QUY_TAC', 'edit')
  await prisma.docTemplate.delete({ where: { id: Number(params.id) } })
  return NextResponse.json({ ok: true })
})
