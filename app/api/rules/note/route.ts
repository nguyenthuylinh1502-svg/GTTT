// Tải File Note (Word / PDF / Excel / txt) → đọc → gợi ý cách tính lũy kế cho từng viện (chưa lưu).
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'
import { extractFile, SUPPORTED_EXT } from '@/lib/parse/extract'
import { suggestRules } from '@/lib/parse/noteRules'
import { readUpload } from '@/lib/upload'

export const POST = handle(async (req: Request) => {
  await requireUser('QUY_TAC', 'edit')
  const { name, buf } = await readUpload(await req.formData(), 'file', SUPPORTED_EXT)
  const ex = await extractFile(buf, name)
  const hospitals = await prisma.hospital.findMany({ select: { id: true, name: true, shortName: true } })
  return NextResponse.json({ fileName: name, ...suggestRules(ex.text, hospitals) })
})
