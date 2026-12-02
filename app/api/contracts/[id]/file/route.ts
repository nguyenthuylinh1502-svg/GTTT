import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { downloadResponse, readFile } from '@/lib/storage'

export const dynamic = 'force-dynamic'

export const GET = handle(async (_r: Request, { params }: { params: { id: string } }) => {
  await requireUser('HOP_DONG')
  const c = await prisma.contract.findUniqueOrThrow({ where: { id: Number(params.id) } })
  if (!c.fileKey || !c.fileName) throw new HttpError(404, 'Hợp đồng này không có file gốc')
  return downloadResponse(await readFile(c.fileKey), c.fileName, c.fileName.toLowerCase().endsWith('.pdf'))
})
