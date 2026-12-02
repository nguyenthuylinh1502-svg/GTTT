import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { downloadResponse, readFile } from '@/lib/storage'

export const dynamic = 'force-dynamic'

export const GET = handle(async (_r: Request, { params }: { params: { id: string } }) => {
  await requireUser('HOP_DONG')
  const a = await prisma.appendix.findUniqueOrThrow({ where: { id: Number(params.id) } })
  if (!a.fileKey || !a.fileName) throw new HttpError(404, 'Phụ lục này không có file gốc')
  return downloadResponse(await readFile(a.fileKey), a.fileName, a.fileName.toLowerCase().endsWith('.pdf'))
})
