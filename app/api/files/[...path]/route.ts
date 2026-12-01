// app/api/files/[...path]/route.ts
// Phục vụ file .docx đã lưu trong storage local
import { NextRequest, NextResponse } from 'next/server'
import path from 'path'
import fs   from 'fs/promises'

const STORAGE_BASE = process.env.LOCAL_STORAGE_PATH ?? './storage'

export async function GET(
  _: NextRequest,
  { params }: { params: { path: string[] } }
) {
  try {
    const filePath = path.join(STORAGE_BASE, ...params.path)
    const buffer   = await fs.readFile(filePath)
    const fileName = params.path[params.path.length - 1]
    const isDocx   = fileName.endsWith('.docx')
    const isPdf    = fileName.endsWith('.pdf')

    return new NextResponse(buffer, {
      headers: {
        'Content-Type':        isDocx ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                             : isPdf  ? 'application/pdf'
                             : 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
        'Content-Length':      String(buffer.length),
      },
    })
  } catch {
    return NextResponse.json({ error: 'File không tồn tại' }, { status: 404 })
  }
}
