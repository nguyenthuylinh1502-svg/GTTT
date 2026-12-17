// Tải file đầu vào chấm công: theo từng mục (kind) hoặc tự nhận loại (kind=AUTO). Nhận cả .zip chứa nhiều file.
import { NextResponse } from 'next/server'
import path from 'path'
import PizZip from 'pizzip'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { safeName, saveFileUnique } from '@/lib/storage'
import { importContactsFromRoster } from '@/lib/chamcong/mailing'
import { assertEditable, describeFile, detectKind, getPeriod, KIND_LABEL, SLOTS, type FileKind } from '@/lib/chamcong/service'

export const dynamic = 'force-dynamic'
const MAX = 40 * 1024 * 1024
const SHEET_EXT = /\.(xlsx|xlsm|xls|csv)$/i

export const POST = handle(async (req: Request) => {
  const u = await requireUser('CHAM_CONG', 'edit')
  const form = await req.formData()
  const month = Number(form.get('month')), year = Number(form.get('year'))
  const want = String(form.get('kind') || 'AUTO') as FileKind | 'AUTO'
  if (want !== 'AUTO' && !SLOTS.some(s => s.kind === want)) throw new HttpError(400, 'Mục tải file không hợp lệ')
  const p = (await getPeriod(month, year))!
  assertEditable(p)

  // Gom file (giải nén .zip nếu có)
  const items: { name: string; buf: Buffer }[] = []
  for (const f of form.getAll('files')) {
    if (typeof f === 'string') continue
    if (f.size > MAX) throw new HttpError(400, `${f.name}: file quá lớn (tối đa 40 MB)`)
    const buf = Buffer.from(await f.arrayBuffer())
    if (/\.zip$/i.test(f.name)) {
      const zip = new PizZip(buf)
      for (const e of Object.values(zip.files)) {
        const base = path.posix.basename(e.name)
        if (e.dir || base.startsWith('.') || base.startsWith('~$') || e.name.includes('__MACOSX') || !SHEET_EXT.test(base)) continue
        items.push({ name: safeName(base), buf: e.asNodeBuffer() })
      }
    } else items.push({ name: safeName(f.name), buf })
  }
  if (!items.length) throw new HttpError(400, 'Chưa chọn file Excel nào')

  const out: { fileName: string; kind: FileKind | null; info: string; note?: string; skipped?: boolean }[] = []
  for (const it of items) {
    const detected = detectKind(it.buf)
    let kind: FileKind | null = want === 'AUTO' ? detected : want
    let note: string | undefined
    if (want === 'AUTO' && !detected) { out.push({ fileName: it.name, kind: null, info: '', note: 'Không nhận ra loại file — hãy tải vào đúng mục', skipped: true }); continue }
    if (want !== 'AUTO' && detected && detected !== want) note = `Lưu ý: nội dung giống "${KIND_LABEL[detected]}" — kiểm tra lại`
    const dir = `chamcong/${year}-${String(month).padStart(2, '0')}/${kind}`
    const { key, fileName } = await saveFileUnique(dir, it.name, it.buf)
    let info = describeFile(kind!, it.buf, month, year)
    // File thông tin nhân sự có cột Mail → cập nhật danh bạ email (email nhập tay trên web giữ nguyên)
    if (kind === 'ROSTER') {
      try { const c = await importContactsFromRoster(it.buf); if (c.total) info += ` · ${c.total} email (mới ${c.added}, cập nhật ${c.updated})` } catch { /* không chặn tải file */ }
    }
    await prisma.ccFile.create({ data: { periodId: p.id, kind: kind!, fileName, fileKey: key, size: it.buf.length, info: note ? `${info} · ${note}` : info, uploadedBy: u.fullName || u.phone } })
    out.push({ fileName, kind, info, note })
  }
  return NextResponse.json({ files: out }, { status: 201 })
})
