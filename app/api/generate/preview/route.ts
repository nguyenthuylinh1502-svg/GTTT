import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { pickTemplate, previewData, readParams } from '@/lib/docs/generate'
import { prisma } from '@/lib/prisma'

export const POST = handle(async (req: Request) => {
  await requireUser('SINH_MAU', 'edit')
  const p = readParams(await req.json())
  const result = await previewData(p).catch(e => {
    throw new HttpError(400, e.message)
  })
  const contract = await prisma.contract.findUniqueOrThrow({ where: { id: p.contractId }, select: { hospitalId: true } })
  const tpl = await pickTemplate(contract.hospitalId, p.docType)
  return NextResponse.json({ ...result, templateName: tpl.name })
})
