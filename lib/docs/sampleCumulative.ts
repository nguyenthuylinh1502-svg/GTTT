// Đọc mốc lũy kế từ file 08A đã làm (bản người dùng đẩy lên):
//   Mục 6 "Lũy kế … đến cuối kỳ trước: A" + Mục 8 "Số đề nghị thanh toán kỳ này: B"
//   → lũy kế đến hết kỳ của file = A + B, tính đến ngày hóa đơn cuối cùng trong file.
// Các tháng sau app cộng tiếp hóa đơn phát sinh SAU ngày đó.
import { prisma } from '@/lib/prisma'
import { fmtDate, fmtMoney, parseDateVN, parseMoneyVN } from '@/lib/format'

const NUM = '(\\d{1,3}(?:[.,\\s]\\d{3})+|\\d+)'
const nfc = (s: string) => s.normalize('NFC')
const flat = (s: string) => nfc(s).replace(/\s+/g, '').toUpperCase()

export function parse08ASample(text: string) {
  const t = nfc(text).replace(/[ \t ]+/g, ' ')
  const pick = (re: RegExp) => { const m = t.match(re); return m ? parseMoneyVN(m[1]) : null }
  const before = pick(new RegExp(`6\\s*\\.\\s*Lũy\\s*kế[^:\\n]*:\\s*${NUM}`, 'iu')) ?? pick(new RegExp(`Lũy\\s*kế[^:\\n]*kỳ\\s*trước[^:\\n]*:\\s*${NUM}`, 'iu'))
  const tongSo = pick(new RegExp(`Tổng\\s*(?:số|cộng)\\s*:?\\s*${NUM}`, 'iu'))
  const current = pick(new RegExp(`8\\s*\\.\\s*Số\\s*đề\\s*nghị\\s*thanh\\s*toán[^:\\n]*:\\s*${NUM}`, 'iu')) ?? pick(new RegExp(`đề\\s*nghị\\s*thanh\\s*toán\\s*kỳ\\s*này[^:\\n]*:\\s*${NUM}`, 'iu')) ?? tongSo
  const dates: Date[] = []
  const invoiceNumbers: string[] = []
  for (const m of t.matchAll(/hóa\s*đơn\s*(?:số)?\s*:?\s*([\d\s,;và]+?)\s*,?\s*ngày\s*(\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4}|\d{1,2}\s*tháng\s*\d{1,2}\s*năm\s*\d{4})/giu)) {
    invoiceNumbers.push(...(m[1].match(/\d+/g) ?? []))
    const d = parseDateVN(m[2].replace(/\s+/g, ' ').replace(/\s*\/\s*/g, '/'))
    if (d) dates.push(d)
  }
  let baseDate = dates.length ? new Date(Math.max(...dates.map(d => d.getTime()))) : null
  if (!baseDate) {
    const m = t.match(/Biên\s*bản\s*nghiệm\s*thu[^\n]*?ngày\s*(\d{1,2}\s*tháng\s*\d{1,2}\s*năm\s*\d{4}|\d{1,2}\/\d{1,2}\/\d{4})/iu)
    baseDate = m ? parseDateVN(m[1]) : null
  }
  return { before, current, baseDate, invoiceNumbers, total: before != null && current != null ? before + current : null }
}

/** Lưu mốc lũy kế vào hợp đồng có số HĐ nằm trong file. Trả về câu báo cho người dùng ('' nếu không có gì). */
export async function learnCumulativeFromSample(text: string, fileName: string, hospitalId?: number | null): Promise<string> {
  const p = parse08ASample(text)
  if (p.total == null || !p.baseDate) return ''
  const ft = flat(text)
  const contracts = await prisma.contract.findMany({ where: hospitalId ? { hospitalId } : {}, orderBy: { contractNumber: 'desc' } })
  const c = contracts.filter(c => ft.includes(flat(c.contractNumber))).sort((a, b) => b.contractNumber.length - a.contractNumber.length)[0]
  if (!c) return `File có lũy kế ${fmtMoney(p.total)} đ nhưng chưa thấy hợp đồng ghi trong file — đẩy hợp đồng lên trước rồi đẩy lại file này.`
  if (c.cumulativeBaseDate && c.cumulativeBaseDate > p.baseDate)
    return `File này cũ hơn mốc lũy kế đang dùng của HĐ ${c.contractNumber} (đến ${fmtDate(c.cumulativeBaseDate)}) nên giữ nguyên mốc.`
  await prisma.contract.update({
    where: { id: c.id },
    data: { openingCumulative: p.total, cumulativeBaseDate: p.baseDate, cumulativeNote: `Lấy từ file ${fileName}: lũy kế trước ${fmtMoney(p.before)} + kỳ này ${fmtMoney(p.current)}` },
  })
  return `Đã lưu mốc lũy kế HĐ ${c.contractNumber}: ${fmtMoney(p.before)} + ${fmtMoney(p.current)} = ${fmtMoney(p.total)} đ tính đến ${fmtDate(p.baseDate)}. Các tháng sau tự cộng tiếp hóa đơn phát sinh sau ngày này.`
}
