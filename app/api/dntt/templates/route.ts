// Mẫu giấy đề nghị thanh toán: mẫu mặc định (customerCode rỗng) hoặc mẫu riêng theo mã khách.
// Tải lên file đã điền sẵn → tự gắn thẻ; file đã có thẻ ({#hoa_don}…) → dùng luôn.
import { NextResponse } from 'next/server'
import PizZip from 'pizzip'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { readUpload } from '@/lib/upload'
import { safeName, saveFileUnique } from '@/lib/storage'
import { ensureDocx } from '@/lib/docs/convert'
import { dnttAutoTemplate, renderDntt } from '@/lib/dntt/template'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireUser('DE_NGHI_TT')
  const list = await prisma.dnttTemplate.findMany({ where: { isActive: true }, orderBy: [{ customerCode: 'asc' }, { id: 'desc' }] })
  return NextResponse.json(list.map(t => ({ id: t.id, customerCode: t.customerCode, name: t.name, createdAt: t.createdAt, createdBy: t.createdBy, report: t.report ? JSON.parse(t.report) : null, hasSource: !!t.sourceKey })))
})

export const POST = handle(async (req: Request) => {
  const me = await requireUser('DE_NGHI_TT', 'edit')
  const form = await req.formData()
  const rawCode = String(form.get('customerCode') ?? '').trim()
  if (rawCode && !/^[\p{L}\d._-]{1,40}$/u.test(rawCode)) throw new HttpError(400, 'Mã khách không hợp lệ')
  const code = rawCode || null
  const { name, buf } = await readUpload(form, 'file', ['.docx', '.doc', '.rtf', '.odt'])
  const docx = await ensureDocx(buf, name)
  const text = new PizZip(docx).file('word/document.xml')?.asText() ?? ''
  let tagged: Buffer, report: { tag: string; text: string }[] = [], warnings: string[] = []
  if (/\{#hoa_don\}/.test(text.replace(/<[^>]+>/g, ''))) {
    tagged = docx // đã có thẻ sẵn
    report = [{ tag: '(có sẵn thẻ)', text: 'File đã có thẻ {…} — dùng nguyên như vậy' }]
  } else {
    try {
      const r = dnttAutoTemplate(docx)
      tagged = r.buf
      report = r.report
      warnings = r.warnings
    } catch (e: any) {
      throw new HttpError(400, `Chưa dùng được file này làm mẫu: ${e.message}`)
    }
  }
  // thử điền 1 lần để chắc chắn mẫu chạy được
  try {
    renderDntt(tagged, { hoa_don: [{ stt: '1', so_hd: 'X', ngay_hd: '01/01/2026', so_tien: '1' }] })
  } catch (e: any) {
    throw new HttpError(400, e.message)
  }
  const dir = `templates/DNTT/${code ? safeName(code) : '_mac-dinh'}`
  const stem = name.replace(/\.[^.]+$/, '')
  const src = await saveFileUnique(dir, `${stem} (file gốc).docx`, docx)
  const saved = await saveFileUnique(dir, `${stem} (mẫu có thẻ).docx`, tagged)
  await prisma.dnttTemplate.updateMany({ where: { customerCode: code, isActive: true }, data: { isActive: false } })
  const t = await prisma.dnttTemplate.create({
    data: { customerCode: code, name: stem, fileKey: saved.key, sourceKey: src.key, report: JSON.stringify(report), createdBy: me.fullName ? `${me.fullName} (${me.phone})` : me.phone },
  })
  return NextResponse.json({ id: t.id, name: t.name, customerCode: code, report, warnings }, { status: 201 })
})
