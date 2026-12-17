import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { learnTemplate } from '@/lib/docs/learnTemplate'
import { num, readUpload } from '@/lib/upload'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireAnyOf(DOC_MODULES)
  return NextResponse.json(
    await prisma.docTemplate.findMany({ include: { hospital: { select: { name: true, shortName: true } } }, orderBy: [{ hospitalId: 'asc' }, { createdAt: 'desc' }] }),
  )
})

// Tải lên file mẫu 08A / BBNT: file đã điền sẵn → tự chuyển thành mẫu; file đã có thẻ → dùng luôn.
export const POST = handle(async (req: Request) => {
  await requireUser('QUY_TAC', 'edit')
  const form = await req.formData()
  const dt = form.get('docType')
  const docType = dt === 'BBNT' || dt === 'MAU_08A' ? dt : null
  const { name, buf } = await readUpload(form, 'file', ['.docx', '.doc', '.rtf', '.odt', '.xlsx', '.xls', '.pdf', '.htm', '.html'])
  const r = await learnTemplate(buf, name, { docType, hospitalId: num(form.get('hospitalId')) })
  return NextResponse.json(r, { status: 201 })
})
