// Bước 1: tải file HĐ / phụ lục lên → đọc tự động → trả kết quả để người dùng kiểm tra.
import { NextResponse } from 'next/server'
import { handle, requireUser } from '@/lib/auth'
import { parseContractFile } from '@/lib/parse/contractParser'
import { readUpload, saveTemp } from '@/lib/upload'

export const POST = handle(async (req: Request) => {
  await requireUser('HOP_DONG', 'edit')
  const form = await req.formData()
  const kind = form.get('kind') === 'appendix' ? 'appendix' : 'contract'
  const { name, buf } = await readUpload(form, 'file', ['.pdf', '.docx'])
  const parsed = await parseContractFile(buf, name, kind)
  const tempKey = await saveTemp(name, buf)
  return NextResponse.json({ ...parsed, text: parsed.text.slice(0, 20000), tempKey, fileName: name })
})
