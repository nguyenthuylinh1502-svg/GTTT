import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { validateTemplate } from '@/lib/docs/render'
import { saveFileUnique } from '@/lib/storage'
import { num, readUpload, str } from '@/lib/upload'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireUser()
  return NextResponse.json(
    await prisma.docTemplate.findMany({ include: { hospital: { select: { name: true, shortName: true } } }, orderBy: [{ hospitalId: 'asc' }, { createdAt: 'desc' }] }),
  )
})

// Tải lên mẫu riêng (.docx có thẻ {…}) cho 1 viện hoặc dùng chung
export const POST = handle(async (req: Request) => {
  await requireUser('QUY_TAC', 'edit')
  const form = await req.formData()
  const docType = form.get('docType') === 'BBNT' ? 'BBNT' : form.get('docType') === 'MAU_08A' ? 'MAU_08A' : null
  if (!docType) throw new HttpError(400, 'Chưa chọn loại mẫu')
  const hospitalId = num(form.get('hospitalId'))
  const hospital = hospitalId ? await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } }) : null
  const { name, buf } = await readUpload(form, 'file', ['.docx'])
  const err = validateTemplate(buf)
  if (err) throw new HttpError(400, err.startsWith('File này') ? err : 'Mẫu bị lỗi thẻ: ' + err)
  const saved = await saveFileUnique(`templates/${hospital?.shortName ?? '_chung'}`, name, buf)
  // Mẫu mới thay thế mẫu cũ cùng loại của viện đó
  await prisma.docTemplate.updateMany({ where: { hospitalId, docType, isActive: true }, data: { isActive: false } })
  const t = await prisma.docTemplate.create({ data: { hospitalId, docType, name: str(form.get('name')) ?? name, fileKey: saved.key } })
  return NextResponse.json(t, { status: 201 })
})
