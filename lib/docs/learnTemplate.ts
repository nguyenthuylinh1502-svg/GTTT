// Tải 1 file 08A / BBNT (đã điền sẵn hoặc đã có thẻ) → lưu thành mẫu riêng của viện, tự nhận loại & viện.
import path from 'path'
import { prisma } from '@/lib/prisma'
import { HttpError } from '@/lib/auth'
import { saveFileUnique } from '@/lib/storage'
import { makeShort, properName, uniqueShort } from '@/lib/importDocs'
import { normalizeName } from '@/lib/parse/saleParser'
import { autoTemplate, detectDocType, docxText, type DocType, type KnownValues } from './autoTemplate'
import { renderDocx, validateTemplate } from './render'
import { ensureDocx, isWordLike, sniff } from './convert'
import { extractFile } from '@/lib/parse/extract'
import { parseDocument } from '@/lib/parse/docParser'
import { learnCumulativeFromSample } from './sampleCumulative'

const HAS_TAG = /\{[#/^]?\s*[A-Za-z_][\w.]*\s*\}/

/** File không phải Word (Excel / PDF): không học được bố cục → nhận loại mẫu + viện, bổ sung thông tin viện, dùng mẫu chuẩn. */
async function learnFromOther(input: Buffer, fileName: string, opts: { docType?: DocType | null; hospitalId?: number | null }) {
  const ex = await extractFile(input, /\.(xlsx|xls|pdf|csv)$/i.test(fileName) ? fileName : fileName + (sniff(input, fileName) === 'pdf' ? '.pdf' : '.xlsx'))
  const text = ex.text
  const docType = opts.docType ?? detectDocType(text)
  if (!docType) throw new HttpError(400, `Không nhận ra "${fileName}" là mẫu 08A hay Biên bản nghiệm thu — chọn "Loại mẫu" rồi tải lại.`)
  const all = await prisma.hospital.findMany()
  const n = ' ' + normalizeName(text) + ' '
  const hospital = (opts.hospitalId ? all.find(h => h.id === opts.hospitalId) : null) ?? all.find(h => h.taxCode && text.includes(h.taxCode)) ?? all.find(h => n.includes(' ' + normalizeName(h.name) + ' ')) ?? null
  const p = parseDocument(ex)
  if (hospital) {
    const d: Record<string, string> = {}
    const h0 = hospital as Record<string, unknown>
    const put = (k: string, v?: string) => { if (v && !h0[k]) d[k] = v }
    put('repTitle', p.buyer.repTitle); put('representative', p.buyer.rep); put('position', p.buyer.position)
    put('taxCode', p.buyer.taxCode); put('address', p.buyer.address); put('bankAccount', p.buyer.bank); put('budgetCode', p.buyer.budgetCode)
    if (Object.keys(d).length) await prisma.hospital.update({ where: { id: hospital.id }, data: d })
  }
  const cum = docType === 'MAU_08A' ? await learnCumulativeFromSample(text, fileName, hospital?.id) : ''
  return {
    template: null,
    docType,
    hospital: hospital ? { id: hospital.id, name: hospital.name } : null,
    createdHospital: false,
    report: [] as { tag: string; text: string }[],
    note: `File ${/pdf/i.test(ex.kind) ? 'PDF' : 'Excel'} không giữ được bố cục Word nên ${hospital ? hospital.name : 'các viện'} sẽ dùng mẫu chuẩn của hệ thống (đã đúng lề, trang ký riêng). Muốn đúng y bố cục riêng: tải lên bản Word của file này.` + (cum ? ' ' + cum : ''),
  }
}

export async function learnTemplate(input: Buffer, fileName: string, opts: { docType?: DocType | null; hospitalId?: number | null }) {
  if (!isWordLike(sniff(input, fileName))) return learnFromOther(input, fileName, opts)
  const buf = await ensureDocx(input, fileName)
  if (!/\.docx$/i.test(fileName)) fileName = fileName.replace(/\.[^.]+$/, '') + '.docx'
  const text = docxText(buf)
  const docType = opts.docType ?? detectDocType(text)
  if (!docType) throw new HttpError(400, 'Không nhận ra đây là mẫu 08A hay Biên bản nghiệm thu — chọn "Loại mẫu" rồi tải lại.')

  // Viện: chọn sẵn → theo MST / tên bên mua trong file
  const all = await prisma.hospital.findMany()
  let hospital = opts.hospitalId ? all.find(h => h.id === opts.hospitalId) ?? null : null
  const findByText = () => {
    const n = ' ' + normalizeName(text) + ' '
    return all.find(h => h.taxCode && text.includes(h.taxCode)) ?? all.find(h => n.includes(' ' + normalizeName(h.name) + ' ')) ?? null
  }
  if (!hospital) hospital = findByText()

  // Giá trị đã biết của viện đó (để nhận ra cả những chỗ không có nhãn)
  const known: KnownValues = {}
  const company = await prisma.company.findUnique({ where: { id: 1 } })
  if (company) known.ben_ban = { ten: company.name, mst: company.taxCode, dia_chi: company.address, tai_khoan: company.bankAccount, dai_dien: company.representative, chuc_vu: company.position, chuc_vu_ky: company.positionShort, dien_thoai: company.phone, email: company.email }
  if (hospital) {
    const contracts = await prisma.contract.findMany({ where: { hospitalId: hospital.id }, orderBy: [{ signingDate: 'desc' }, { id: 'desc' }] })
    const c = contracts.find(c => text.includes(c.contractNumber)) ?? contracts.find(c => c.isActive)
    known.ten_benh_vien = hospital.name
    known.ben_mua = { ten: c?.buyerName ?? hospital.name, mst: c?.buyerTaxCode ?? hospital.taxCode, dia_chi: c?.buyerAddress ?? hospital.address, tai_khoan: c?.buyerBank ?? hospital.bankAccount, dai_dien: c?.buyerRep ?? hospital.representative, chuc_vu: c?.buyerPosition ?? hospital.position }
    if (c && text.includes(c.contractNumber)) Object.assign(known, { so_hop_dong: c.contractNumber, ngay_hop_dong: c.signingDate, gia_tri_hop_dong: c.totalValue })
  }

  let out = buf
  let report: { tag: string; text: string }[] = []
  let createdHospital = false
  if (!HAS_TAG.test(text)) {
    const r = autoTemplate(buf, docType, known)
    out = r.buf
    report = r.report
    // Chưa có viện trong hệ thống → tạo từ khối Bên A của file
    if (!hospital && r.found.buyerName) {
      const name = properName(r.found.buyerName, text)
      hospital =
        (r.found.buyerTaxCode && all.find(h => h.taxCode === r.found.buyerTaxCode)) ||
        (await prisma.hospital.create({
          data: { name, shortName: await uniqueShort(makeShort(name)), taxCode: r.found.buyerTaxCode, address: r.found.buyerAddress, bankAccount: r.found.buyerBank, representative: r.found.buyerRep, repTitle: r.found.buyerRepTitle, position: r.found.buyerPosition },
        }))
      createdHospital = true
    }
    // Viện đã có: điền các ô còn trống (VD "Ông/Bà" mà hợp đồng điện tử không ghi) từ file mẫu
    else if (hospital) {
      const f = r.found
      const d: Record<string, string> = {}
      const h0 = hospital as Record<string, unknown>
      const put = (k: 'repTitle' | 'representative' | 'position' | 'taxCode' | 'address' | 'bankAccount', v?: string) => { if (v && !h0[k]) d[k] = v }
      put('repTitle', f.buyerRepTitle); put('representative', f.buyerRep); put('position', f.buyerPosition)
      put('taxCode', f.buyerTaxCode); put('address', f.buyerAddress); put('bankAccount', f.buyerBank)
      if (Object.keys(d).length) hospital = await prisma.hospital.update({ where: { id: hospital.id }, data: d })
    }
    if (!report.length) throw new HttpError(400, 'Không tìm thấy chỗ nào để thay bằng dữ liệu (không thấy Bên A/Bên B, số hợp đồng, hóa đơn, bảng hàng).')
  }
  const err = validateTemplate(out)
  if (err) throw new HttpError(400, 'Mẫu bị lỗi thẻ: ' + err)
  renderDocx(out, {}) // thử điền để chắc chắn mẫu chạy được

  const dir = `templates/${hospital?.shortName ?? '_chung'}`
  const base = path.parse(fileName).name
  if (report.length) await saveFileUnique(`${dir}/goc`, fileName, buf) // giữ bản gốc để đối chiếu
  const saved = await saveFileUnique(dir, report.length ? `${base} - mau tu tao.docx` : fileName, out)
  await prisma.docTemplate.updateMany({ where: { hospitalId: hospital?.id ?? null, docType, isActive: true }, data: { isActive: false } })
  const t = await prisma.docTemplate.create({ data: { hospitalId: hospital?.id ?? null, docType, name: `${base}${report.length ? ' (tự tạo từ file mẫu)' : ''}`, fileKey: saved.key } })
  const note = docType === 'MAU_08A' ? await learnCumulativeFromSample(text, fileName, hospital?.id) : ''
  return { template: t, note, docType, hospital: hospital ? { id: hospital.id, name: hospital.name } : null, createdHospital, report }
}
