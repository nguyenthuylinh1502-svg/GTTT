import { backupIfStale } from '@/lib/backup'
// Tải lên 1 hoặc nhiều file HĐ / bảng giá / phụ lục (.pdf .docx .doc .xlsx .xls) → tự đọc & lưu luôn.
import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { importDocuments } from '@/lib/importDocs'
import { SUPPORTED_EXT } from '@/lib/parse/extract'
import { num } from '@/lib/upload'

export const POST = handle(async (req: Request) => {
  const me = await requireUser('HOP_DONG', 'edit')
  await backupIfStale(6, 'truoc-nhap').catch(() => null) // giữ 1 bản an toàn trước khi ghi nhiều dữ liệu
  const form = await req.formData()
  const files: { name: string; buf: Buffer }[] = []
  for (const f of form.getAll('files')) {
    if (typeof f === 'string') continue
    if (f.size > 25 * 1024 * 1024) throw new HttpError(400, `${f.name}: file quá lớn (tối đa 25 MB)`)
    if (!SUPPORTED_EXT.some(e => f.name.toLowerCase().endsWith(e))) throw new HttpError(400, `${f.name}: chỉ nhận ${SUPPORTED_EXT.join(', ')}`)
    files.push({ name: f.name, buf: Buffer.from(await f.arrayBuffer()) })
  }
  if (!files.length) throw new HttpError(400, 'Chưa chọn file')
  const results = await importDocuments(files, { contractId: num(form.get('contractId')), hospitalId: num(form.get('hospitalId')), user: me.phone })
  return NextResponse.json({ results })
})
