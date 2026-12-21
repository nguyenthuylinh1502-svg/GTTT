// Lập giấy đề nghị thanh toán: chọn mẫu → điền → xuất Word + PDF + Excel → lưu kho, nhớ thông tin khách.
import fs from 'fs/promises'
import { prisma } from '@/lib/prisma'
import { HttpError } from '@/lib/auth'
import { readFile, resolveKey, safeName, saveFile } from '@/lib/storage'
import { fmtMoney, moneyToWords } from '@/lib/format'
import { docxToPdf } from '@/lib/docs/convert'
import { renderDntt } from './template'
import { docxToXlsx } from './xlsx'
import { dateWords, periodShort } from './sale'

export interface GenInvoice { display: string; date: string; amount: number; note?: string }
export interface GenParams {
  code: string
  name: string
  contractNumber: string
  contractDate: string // yyyy-mm-dd | ''
  docDate: string // yyyy-mm-dd
  period: string
  template: 'default' | 'customer'
  remember: boolean
  invoices: GenInvoice[]
}

const isYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
const text = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

export function readGenParams(b: any): GenParams {
  const code = text(b?.code, 40)
  if (!/^[\p{L}\d._-]{1,40}$/u.test(code)) throw new HttpError(400, 'Mã khách không hợp lệ')
  const name = text(b?.name, 300)
  if (!name) throw new HttpError(400, 'Chưa có tên khách (Kính gửi)')
  if (!isYmd(b?.docDate)) throw new HttpError(400, 'Chưa chọn ngày lập')
  if (b?.contractDate && !isYmd(b.contractDate)) throw new HttpError(400, 'Ngày hợp đồng không hợp lệ')
  if (!Array.isArray(b?.invoices) || !b.invoices.length) throw new HttpError(400, 'Chưa chọn hóa đơn nào')
  if (b.invoices.length > 1000) throw new HttpError(400, 'Quá nhiều hóa đơn (tối đa 1000)')
  const invoices: GenInvoice[] = b.invoices.map((x: any) => {
    const amount = Number(x?.amount)
    if (!isYmd(x?.date) || !Number.isFinite(amount) || !text(x?.display, 60)) throw new HttpError(400, 'Dữ liệu hóa đơn không hợp lệ')
    return { display: text(x.display, 60), date: x.date, amount: Math.round(amount), note: text(x?.note, 200) || undefined }
  })
  return {
    code,
    name,
    contractNumber: text(b?.contractNumber, 120),
    contractDate: b?.contractDate || '',
    docDate: b.docDate,
    period: text(b?.period, 200),
    template: b?.template === 'customer' ? 'customer' : 'default',
    remember: b?.remember !== false,
    invoices,
  }
}

export async function activeTemplate(code: string | null) {
  return prisma.dnttTemplate.findFirst({ where: { customerCode: code, isActive: true }, orderBy: { id: 'desc' } })
}

export function buildData(p: GenParams) {
  const total = p.invoices.reduce((s, i) => s + i.amount, 0)
  const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
  return {
    total,
    data: {
      ngay_lap: dateWords(p.docDate),
      khach_hang: p.name,
      khach_hang_hoa: p.name.toLocaleUpperCase('vi'),
      so_hop_dong: p.contractNumber || '…………………',
      ngay_hop_dong: p.contractDate ? dateWords(p.contractDate) : 'ngày … tháng … năm …',
      ngay_hop_dong_so: p.contractDate ? dmy(p.contractDate) : '…/…/……',
      ky: p.period || '…',
      tong: fmtMoney(total),
      bang_chu: moneyToWords(total),
      hoa_don: p.invoices.map((i, k) => ({ stt: String(k + 1), so_hd: i.display, ngay_hd: dmy(i.date), so_tien: fmtMoney(i.amount), dien_giai: i.note ?? '' })),
    },
  }
}

async function exists(key: string) {
  return fs.access(resolveKey(key)).then(() => true, () => false)
}

export async function generateDntt(p: GenParams, createdBy: string) {
  const tpl = p.template === 'customer' ? await activeTemplate(p.code) : await activeTemplate(null)
  if (!tpl) throw new HttpError(400, p.template === 'customer' ? `Khách ${p.code} chưa có mẫu riêng — chọn "Mẫu mặc định" hoặc tải mẫu riêng lên trước.` : 'Chưa có mẫu mặc định — tải file Word giấy đề nghị thanh toán (đã điền sẵn) lên ở mục "Mẫu" trước.')
  const tplBuf = await readFile(tpl.fileKey).catch(() => null)
  if (!tplBuf) throw new HttpError(500, 'File mẫu đã bị mất — hãy tải lại mẫu.')

  const { total, data } = buildData(p)
  const warnings: string[] = []
  if (!p.contractNumber) warnings.push('Chưa có số hợp đồng — chỗ đó để dấu chấm.')
  if (!p.contractDate) warnings.push('Chưa có ngày hợp đồng — chỗ đó để dấu chấm.')
  if (total <= 0) throw new HttpError(400, 'Tổng tiền bằng 0 — không có gì để đề nghị thanh toán.')

  const docx = renderDntt(tplBuf, data)
  const xlsx = docxToXlsx(docx)
  const pdf = await docxToPdf(docx).catch(e => { warnings.push('Không xuất được PDF: ' + (e?.message ?? e)); return null })
  if (!pdf && !warnings.some(w => w.startsWith('Không xuất được PDF'))) warnings.push('Máy chủ chưa có LibreOffice nên chưa xuất được PDF (Word và Excel vẫn có).')

  const dates = p.invoices.map(i => i.date)
  const code = safeName(p.code)
  const dir = `files/DNTT/${code}/${p.docDate.slice(0, 4)}`
  const base0 = `DNTT_${code}_${periodShort(dates) || p.docDate}`
  let baseName = base0
  for (let i = 2; i < 1000 && (await exists(`${dir}/${baseName}.docx`)); i++) baseName = `${base0} (${i})`
  const docxKey = await saveFile(`${dir}/${baseName}.docx`, docx)
  const xlsxKey = await saveFile(`${dir}/${baseName}.xlsx`, xlsx)
  const pdfKey = pdf ? await saveFile(`${dir}/${baseName}.pdf`, pdf) : null

  if (p.remember) {
    const contractDate = p.contractDate ? new Date(p.contractDate + 'T00:00:00') : null
    await prisma.dnttCustomer.upsert({
      where: { code: p.code },
      create: { code: p.code, name: p.name, contractNumber: p.contractNumber || null, contractDate },
      update: { name: p.name, contractNumber: p.contractNumber || null, contractDate },
    })
  }

  const doc = await prisma.dnttDocument.create({
    data: {
      customerCode: p.code,
      customerName: p.name,
      period: p.period,
      docDate: new Date(p.docDate + 'T00:00:00'),
      total,
      invoiceCount: p.invoices.length,
      baseName,
      docxKey,
      pdfKey,
      xlsxKey,
      templateId: tpl.id,
      dataJson: JSON.stringify({ params: p, data }),
      createdBy,
    },
  })
  return { doc, warnings, templateName: tpl.name }
}
