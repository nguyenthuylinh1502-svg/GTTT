// Biến 1 giấy đề nghị thanh toán ĐÃ ĐIỀN SẴN (Word) thành mẫu có thẻ {…}, giữ nguyên bố cục & định dạng.
// Dùng cho cả mẫu mặc định lẫn mẫu riêng của từng khách. Phần cố định (tên công ty, tài khoản, người ký) giữ nguyên.
//   "Hà Nội, ngày 10 tháng 09 năm 2026"           → {ngay_lap}
//   "Kính gửi: <tên khách>" (+ mọi chỗ lặp lại tên) → {khach_hang} / {khach_hang_hoa}
//   "hợp đồng số <số> ngày … tháng … năm …"         → {so_hop_dong} {ngay_hop_dong}
//   "các đơn hàng tháng 07/2026 trị giá: …"         → {ky} {tong}
//   "Bằng chữ: … đồng"                              → {bang_chu}
//   Bảng hóa đơn                                     → 1 dòng lặp {#hoa_don}{stt}{so_hd}{ngay_hd}{so_tien}{dien_giai}{/hoa_don}, dòng Tổng → {tong}
//     (bảng tách cột "Ký hiệu" + "Số hóa đơn" → {ky_hieu} + {so_hd_so})
// Mẫu riêng của viện (keepCustomer): giữ nguyên tên viện như trong mẫu, không bắt buộc dòng "Kính gửi".
import PizZip from 'pizzip'
import Docxtemplater from 'docxtemplater'
import { PARA, applyEdits, markHeader, paraText, setCellText, type Edit } from '@/lib/docs/autoTemplate'
import { foldTone } from './shared'

export interface DnttTagReport { tag: string; text: string }
export interface DnttAutoResult {
  buf: Buffer
  report: DnttTagReport[]
  warnings: string[]
  found: { customer?: string; contractNumber?: string; contractDate?: string }
}

export { DNTT_TAGS } from './shared'

const TBL = /<w:tbl(?:\s[^>]*)?>[\s\S]*?<\/w:tbl>/g
const ROW = /<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g
const CELL = /<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g
const cellText = (c: string) => (c.match(PARA) ?? []).map(paraText).join(' ').replace(/\s+/g, ' ').trim()

const DATE_LONG = /ngày\s+\d{1,2}\s+tháng\s+\d{1,2}\s+năm\s+\d{4}|ngày\s*[.…_\s]+tháng\s*[.…_\s]+năm\s*[.…_\s]*/iu
const DATE_SHORT = /\b\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4}\b/u
const MONEY = /\d{1,3}(?:[.,]\d{3})+/gu
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const looseRe = (v: string, flags = 'gu') => new RegExp(escRe(v.trim()).replace(/\s+/g, '\\s+'), flags)

function colTag(h: string): string {
  const n = foldTone(h).toLowerCase()
  if (/^\s*(stt|tt|số\s*tt)\s*$/u.test(n)) return 'stt'
  if (/ngày/u.test(n) && !/^\s*số/u.test(n)) return 'ngay_hd'
  if (/ký\s*hiệu/u.test(n) && !/số/u.test(n)) return 'ky_hieu'
  if (/số\s*(hóa\s*đơn|hđ)|ký\s*hiệu|hóa\s*đơn/u.test(n)) return 'so_hd'
  if (/tiền|giá\s*trị/u.test(n)) return 'so_tien'
  if (/ghi\s*chú|diễn\s*giải|nội\s*dung/u.test(n)) return 'dien_giai'
  return ''
}

/** Bảng hóa đơn → 1 dòng lặp. Trả về chuỗi tổng tiền của mẫu (để nhận ra cùng số đó ở đoạn văn). */
function convertInvoiceTable(xml: string, report: DnttTagReport[]): { xml: string; total?: string; ok: boolean } {
  let total: string | undefined
  let ok = false
  const out = xml.replace(TBL, t => {
    if (ok) return t
    const rows = t.match(ROW) ?? []
    let hi = -1, tags: string[] = []
    for (let i = 0; i < rows.length && hi < 0; i++) {
      const tg = (rows[i].match(CELL) ?? []).map(c => colTag(cellText(c)))
      if ((tg.includes('so_hd') || tg.includes('ky_hieu')) && tg.includes('so_tien')) (hi = i), (tags = tg)
    }
    if (hi < 0) return t
    // Cột "Ký hiệu" riêng + cột "Số hóa đơn" → ký hiệu / chỉ phần số; chỉ có cột "Ký hiệu …" → coi là cột số hóa đơn
    if (tags.includes('ky_hieu')) tags = tags.includes('so_hd') ? tags.map(x => (x === 'so_hd' ? 'so_hd_so' : x)) : tags.map(x => (x === 'ky_hieu' ? 'so_hd' : x))
    let first = -1, totalRow = -1
    const drop = new Set<number>()
    for (let i = hi + 1; i < rows.length; i++) {
      const texts = (rows[i].match(CELL) ?? []).map(cellText)
      const lead = texts.find(x => x) ?? ''
      if (/^(tổng|cộng)/iu.test(lead)) { totalRow = i; break }
      if (!texts.some(x => x)) continue
      if (/^bằng\s*chữ/iu.test(lead)) break
      if (first < 0) first = i
      else drop.add(i)
    }
    if (first < 0) return t
    ok = true
    const rowsOut = rows.map((r, i) => {
      if (drop.has(i)) return ''
      if (i === first) {
        const n = (r.match(CELL) ?? []).length
        let k = 0
        return r.replace(CELL, c => {
          const j = k++
          return setCellText(c, (j === 0 ? '{#hoa_don}' : '') + (tags[j] ? `{${tags[j]}}` : '') + (j === n - 1 ? '{/hoa_don}' : ''))
        })
      }
      if (i === totalRow) {
        const cs = r.match(CELL) ?? []
        const last = cs.map(cellText).map((x, j) => (/\d{1,3}(?:[.,]\d{3})+|^\d+$/u.test(x) ? j : -1)).filter(j => j >= 0).pop()
        if (last == null) return r
        total = cellText(cs[last])
        let k = 0
        return r.replace(CELL, c => (k++ === last ? setCellText(c, '{tong}') : c))
      }
      return r
    })
    for (let i = 0; i <= hi; i++) rowsOut[i] = markHeader(rowsOut[i])
    report.push({ tag: '{#hoa_don}…{/hoa_don}', text: `Bảng hóa đơn: ${1 + drop.size} dòng mẫu → 1 dòng lặp (cột: ${tags.map(x => x || '—').join(' | ')})` })
    if (total) report.push({ tag: '{tong}', text: `Dòng Tổng cộng: ${total}` })
    return t.slice(0, t.search(/<w:tr[\s>]/)) + rowsOut.join('') + '</w:tbl>'
  })
  return { xml: out, total, ok }
}

export function dnttAutoTemplate(input: Buffer, opts: { keepCustomer?: boolean } = {}): DnttAutoResult {
  const zip = new PizZip(input)
  let xml = zip.file('word/document.xml')?.asText()
  if (!xml) throw new Error('File không phải Word .docx hợp lệ')
  // dấu { } có sẵn trong văn bản sẽ bị hiểu nhầm là thẻ
  xml = xml.replace(/(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g, (_m, a: string, s: string, b: string) => a + s.replace(/\{/g, '(').replace(/\}/g, ')') + b)
  const report: DnttTagReport[] = []
  const warnings: string[] = []
  const found: DnttAutoResult['found'] = {}

  const tb = convertInvoiceTable(xml, report)
  xml = tb.xml
  if (!tb.ok) warnings.push('Không thấy bảng hóa đơn (bảng có cột "Số hóa đơn" và "Số tiền") — giấy sẽ không liệt kê từng hóa đơn, chỉ điền tổng tiền.')

  // Lượt 1: tên khách sau "Kính gửi"
  const paras = xml.match(PARA) ?? []
  for (const p of paras) {
    const m = paraText(p).match(/^\s*Kính\s*gửi\s*:?\s*(.+?)[\s.;,]*$/iu)
    if (m && m[1].length >= 4) { found.customer = m[1].trim(); break }
  }
  if (!found.customer && !opts.keepCustomer) throw new Error('Không thấy dòng "Kính gửi: <tên khách>" trong mẫu.')
  // Mẫu riêng: tên viện là cố định của mẫu → không thay
  const custRe = found.customer && !opts.keepCustomer ? looseRe(found.customer) : null
  const custUp = found.customer?.toLocaleUpperCase('vi')
  const custUpRe = custRe && custUp && custUp !== found.customer ? looseRe(custUp) : null
  if (opts.keepCustomer) report.push({ tag: '(giữ nguyên)', text: found.customer ? `Kính gửi: ${found.customer} — mẫu riêng nên giữ nguyên tên viện như trong mẫu` : 'Mẫu không có dòng "Kính gửi" — giữ nguyên như trong mẫu' })

  const done = new Set<string>()
  const mark = (tag: string, text: string) => { if (!done.has(tag + text)) { done.add(tag + text); report.push({ tag, text }) } }
  let sawDate = false

  // Lượt 2: gắn thẻ từng đoạn
  xml = xml.replace(PARA, p => {
    if (/\{#hoa_don\}|\{\/hoa_don\}/.test(p)) return p
    const text = paraText(p)
    const edits: Edit[] = []
    const taken = (s: number, e: number) => edits.some(x => s < x.e && e > x.s)
    const add = (s: number, e: number, tag: string) => { if (!taken(s, e)) edits.push({ s, e, tag }) }

    // Ngày lập: dòng "<nơi>, ngày … tháng … năm …" đầu tiên (ngắn, không nằm trong câu văn)
    if (!sawDate && text.trim().length <= 70) {
      const m = text.match(new RegExp(`^\\s*[^,]{0,40},\\s*(${DATE_LONG.source})\\s*$`, 'iu'))
      if (m) {
        const s = text.indexOf(m[1])
        add(s, s + m[1].length, '{ngay_lap}')
        sawDate = true
        mark('{ngay_lap}', m[1])
      }
    }
    // Số / ngày hợp đồng
    const hd = text.match(/hợp\s*đồng(?:\s*kinh\s*tế)?\s*số\s*:?\s*([^\s,;]+)/iu)
    if (hd && hd.index != null) {
      const s = hd.index + hd[0].length - hd[1].length
      add(s, s + hd[1].length, '{so_hop_dong}')
      found.contractNumber ??= hd[1]
      mark('{so_hop_dong}', hd[1])
      const rest = text.slice(s + hd[1].length)
      const dl = rest.match(new RegExp(`^\\s*,?\\s*(?:ký\\s*)?(${DATE_LONG.source})`, 'iu'))
      const ds = rest.match(new RegExp(`^\\s*,?\\s*(?:ký\\s*)?ngày\\s*(${DATE_SHORT.source})`, 'iu'))
      if (dl) {
        const at = s + hd[1].length + rest.indexOf(dl[1])
        add(at, at + dl[1].length, '{ngay_hop_dong}')
        found.contractDate ??= dl[1]
        mark('{ngay_hop_dong}', dl[1])
      } else if (ds) {
        const at = s + hd[1].length + rest.indexOf(ds[1])
        add(at, at + ds[1].length, '{ngay_hop_dong_so}')
        found.contractDate ??= ds[1]
        mark('{ngay_hop_dong_so}', ds[1])
      }
    }
    // Tên khách (mọi chỗ)
    for (const [re, tag] of [...(custRe ? [[custRe, '{khach_hang}']] : []), ...(custUpRe ? [[custUpRe, '{khach_hang_hoa}']] : [])] as [RegExp, string][]) {
      for (const m of text.matchAll(re)) {
        add(m.index!, m.index! + m[0].length, tag)
        mark(tag, m[0])
      }
    }
    // Bằng chữ
    const bc = text.match(/Bằng\s*chữ\s*:?\s*/iu)
    if (bc && bc.index != null) {
      const s = bc.index + bc[0].length
      const tail = text.slice(s)
      const dong = tail.search(/đồng/iu)
      const e = dong >= 0 ? s + dong + 'đồng'.length : s + tail.replace(/[\s./]+$/u, '').length
      if (e > s) {
        add(s, e, '{bang_chu}')
        mark('{bang_chu}', text.slice(s, e))
      }
    }
    // Kỳ + tổng tiền trong câu "đã cung cấp … các đơn hàng tháng … trị giá: …"
    if (/trị\s*giá|đơn\s*hàng|cung\s*cấp|số\s*tiền/iu.test(text) && !/^\s*Bằng\s*chữ/iu.test(text)) {
      const ky = text.match(/tháng\s+\d{1,2}(?:\s*\/\s*\d{4})?(?:\s*(?:,|và|-|–|đến)\s*(?:tháng\s+)?\d{1,2}(?:\s*\/\s*\d{4})?)*/iu)
      if (ky && ky.index != null && (/trị\s*giá|đơn\s*hàng/iu.test(text))) {
        add(ky.index, ky.index + ky[0].length, '{ky}')
        mark('{ky}', ky[0])
      }
      for (const m of text.matchAll(MONEY)) {
        if (tb.total && m[0] !== tb.total && !/trị\s*giá\s*:?\s*$/iu.test(text.slice(0, m.index))) continue
        add(m.index!, m.index! + m[0].length, '{tong}')
        mark('{tong}', m[0])
      }
    } else if (tb.total) {
      for (const m of text.matchAll(MONEY)) if (m[0] === tb.total) { add(m.index!, m.index! + m[0].length, '{tong}'); mark('{tong}', m[0]) }
    }
    return edits.length ? applyEdits(p, edits.sort((a, b) => a.s - b.s)) : p
  })

  const tags = report.map(r => r.tag).join(' ')
  if (!/\{ngay_lap\}/.test(tags)) warnings.push('Không thấy dòng ngày lập ("…, ngày … tháng … năm …") — ngày lập sẽ giữ như trong mẫu.')
  if (!/\{so_hop_dong\}/.test(tags)) warnings.push('Không thấy "hợp đồng số …" — số hợp đồng sẽ giữ như trong mẫu.')
  if (!/\{ky\}/.test(tags)) warnings.push('Không thấy câu "các đơn hàng tháng …" — kỳ sẽ giữ như trong mẫu.')
  if (!/\{bang_chu\}/.test(tags)) warnings.push('Không thấy dòng "Bằng chữ:".')
  if (!/\{tong\}/.test(tags)) warnings.push('Không thấy tổng tiền (dòng Tổng cộng trong bảng / "trị giá: …").')
  if (!tb.ok && !/\{tong\}/.test(tags)) throw new Error('Không nhận ra chỗ nào để điền: mẫu cần có bảng hóa đơn (cột "Số hóa đơn" + "Số tiền") hoặc dòng tổng tiền "… trị giá: 12.345.600 đồng".')

  zip.file('word/document.xml', xml)
  const buf = zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer
  // kiểm tra cú pháp thẻ
  try {
    new Docxtemplater(new PizZip(buf), { paragraphLoop: true, linebreaks: true })
  } catch (e: any) {
    const d = e?.properties?.errors?.map((x: any) => x?.properties?.explanation).filter(Boolean)
    throw new Error('Gắn thẻ bị lỗi: ' + (d?.join('; ') || e.message))
  }
  return { buf, report, warnings, found }
}

/** Điền dữ liệu vào mẫu đã gắn thẻ — giữ nguyên định dạng của mẫu (không ép phông / lề như 08A). */
export function renderDntt(template: Buffer, data: Record<string, unknown>): Buffer {
  const doc = new Docxtemplater(new PizZip(template), { paragraphLoop: true, linebreaks: true, nullGetter: () => '' })
  try {
    doc.render(data)
  } catch (e: any) {
    const d = e?.properties?.errors?.map((x: any) => x?.properties?.explanation).filter(Boolean)
    throw new Error('Mẫu Word bị lỗi thẻ: ' + (d?.join('; ') || e.message))
  }
  return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer
}
