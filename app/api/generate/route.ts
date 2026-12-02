import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { generateDocument, previewData, readParams } from '@/lib/docs/generate'

// Nhận dữ liệu người dùng đã xem / sửa ở bước xem trước → sinh file .docx, lưu bất biến.
export const POST = handle(async (req: Request) => {
  const me = await requireUser('SINH_MAU', 'edit')
  const b = await req.json()
  const p = readParams(b)
  // Không có dữ liệu sửa tay → tính lại từ DB
  const data = b.data && typeof b.data === 'object' ? b.data : (await previewData(p)).data
  const doc = await generateDocument(p, data, me.fullName ? `${me.fullName} (${me.phone})` : me.phone).catch(e => {
    throw new HttpError(400, e.message)
  })
  return NextResponse.json({ id: doc.id, fileName: doc.fileName, folderPath: doc.folderPath })
})
