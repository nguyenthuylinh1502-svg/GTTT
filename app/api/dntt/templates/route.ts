// Mẫu giấy đề nghị thanh toán: mẫu mặc định (customerCode rỗng) hoặc mẫu riêng theo viện (mã khách).
// Tải lên file đã điền sẵn → tự gắn thẻ; file đã có thẻ ({tong}, {#hoa_don}…) → dùng luôn.
// Mẫu riêng: viện phải có trong danh sách (hoặc gửi kèm tên để tạo mới); tên viện trong mẫu giữ nguyên;
// viện chưa có số / ngày hợp đồng thì lấy luôn từ mẫu.
import { NextResponse } from 'next/server'
import PizZip from 'pizzip'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { readUpload } from '@/lib/upload'
import { safeName, saveFileUnique } from '@/lib/storage'
import { ensureDocx } from '@/lib/docs/convert'
import { dnttAutoTemplate, renderDntt } from '@/lib/dntt/template'
import { CODE_RE, vnDateToYmd } from '@/lib/dntt/service'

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
  if (rawCode && !CODE_RE.test(rawCode)) throw new HttpError(400, 'Mã khách không hợp lệ')
  const code = rawCode || null
  let cust = code ? await prisma.dnttCustomer.findUnique({ where: { code } }) : null
  const newName = String(form.get('customerName') ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)
  if (code && !cust && !newName) throw new HttpError(400, `Chưa có viện mã ${code} trong danh sách — bấm "Thêm viện" trước rồi tải mẫu.`)
  const { name, buf } = await readUpload(form, 'file', ['.docx', '.doc', '.rtf', '.odt'])
  const docx = await ensureDocx(buf, name)
  const text = new PizZip(docx).file('word/document.xml')?.asText() ?? ''
  let tagged: Buffer, report: { tag: string; text: string }[] = [], warnings: string[] = []
  let found: { contractNumber?: string; contractDate?: string } = {}
  if (/\{[#/]?(hoa_don|tong|bang_chu|khach_hang|ngay_lap|ky|so_hop_dong)\}/.test(text.replace(/<[^>]+>/g, ''))) {
    tagged = docx // đã có thẻ sẵn
    report = [{ tag: '(có sẵn thẻ)', text: 'File đã có thẻ {…} — dùng nguyên như vậy' }]
  } else {
    try {
      const r = dnttAutoTemplate(docx, { keepCustomer: !!code })
      tagged = r.buf
      report = r.report
      warnings = r.warnings
      found = r.found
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
  if (code && !cust) {
    const province = String(form.get('province') ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || null
    cust = await prisma.dnttCustomer.create({ data: { code, name: newName, province } })
  }
  // Viện chưa có hợp đồng → lấy số / ngày hợp đồng đọc được trong mẫu riêng
  const filled: string[] = []
  if (cust && !cust.contractNumber && found.contractNumber) {
    const ymd = vnDateToYmd(found.contractDate)
    await prisma.dnttCustomer.update({ where: { code: cust.code }, data: { contractNumber: found.contractNumber, contractDate: cust.contractDate ?? (ymd ? new Date(ymd + 'T00:00:00') : null) } })
    filled.push(`Đã lấy hợp đồng số ${found.contractNumber}${ymd && !cust.contractDate ? ` ký ${ymd.split('-').reverse().join('/')}` : ''} từ mẫu vào thông tin viện — kiểm tra lại cho đúng.`)
  }
  await prisma.dnttTemplate.updateMany({ where: { customerCode: code, isActive: true }, data: { isActive: false } })
  const t = await prisma.dnttTemplate.create({
    data: { customerCode: code, name: stem, fileKey: saved.key, sourceKey: src.key, report: JSON.stringify(report), createdBy: me.fullName ? `${me.fullName} (${me.phone})` : me.phone },
  })
  return NextResponse.json({ id: t.id, name: t.name, customerCode: code, report, warnings, filled }, { status: 201 })
})
