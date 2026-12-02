// Đọc file hợp đồng / phụ lục (.docx hoặc .pdf có lớp chữ) → các trường thông tin + danh mục hàng hóa.
// Kết quả luôn được hiển thị cho người dùng kiểm tra / sửa trước khi lưu.
import mammoth from 'mammoth'
import { parseDateVN, parseMoneyVN, parseQty } from '@/lib/format'

export interface ParsedParty {
  name?: string
  taxCode?: string
  address?: string
  bank?: string
  rep?: string
  repTitle?: string
  position?: string
}

export interface ParsedItem {
  itemCode?: string
  itemName: string
  activeIngr?: string
  specification?: string
  unit?: string
  quantity?: number
  unitPrice: number
}

export interface ParsedDocument {
  text: string
  number?: string
  date?: string // yyyy-mm-dd
  value?: number
  buyer: ParsedParty
  items: ParsedItem[]
  warnings: string[]
}

// ─── Lấy văn bản & bảng ──────────────────────────────────────────────────────

async function extractDocx(buf: Buffer): Promise<{ text: string; tables: string[][][] }> {
  const [{ value: text }, { value: html }] = await Promise.all([
    mammoth.extractRawText({ buffer: buf }),
    mammoth.convertToHtml({ buffer: buf }),
  ])
  return { text, tables: htmlTables(html) }
}

async function extractPdf(buf: Buffer): Promise<{ text: string; tables: string[][][] }> {
  // Import trực tiếp file lib để tránh đoạn tự chạy thử của pdf-parse/index.js
  const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default as (b: Buffer) => Promise<{ text: string }>
  const { text } = await pdfParse(buf)
  return { text, tables: [] }
}

const decode = (s: string) =>
  s.replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim()

function htmlTables(html: string): string[][][] {
  const tables: string[][][] = []
  for (const t of html.match(/<table[\s\S]*?<\/table>/g) ?? []) {
    const rows: string[][] = []
    for (const r of t.match(/<tr[\s\S]*?<\/tr>/g) ?? []) {
      rows.push((r.match(/<t[dh][\s\S]*?<\/t[dh]>/g) ?? []).map(decode))
    }
    if (rows.length) tables.push(rows)
  }
  return tables
}

// ─── Trường thông tin ────────────────────────────────────────────────────────

const clean = (s?: string) => s?.replace(/\s+/g, ' ').replace(/^[\s:.\-–]+|[\s;,.]+$/g, '').trim() || undefined

function firstMatch(text: string, res: RegExp[]): string | undefined {
  for (const re of res) {
    const m = text.match(re)
    if (m?.[1]) return clean(m[1])
  }
  return undefined
}

function findNumber(text: string, kind: 'contract' | 'appendix'): string | undefined {
  const head = text.slice(0, 3000)
  return kind === 'contract'
    ? firstMatch(head, [
        /HỢP\s*ĐỒNG[^\n]{0,40}?SỐ\s*[:.]?\s*([A-Za-z0-9Đđ][\w\/\-.Đđ]*)/i,
        /Số\s*[:.]?\s*([A-Za-z0-9Đđ][\w\/\-.Đđ]*\/?H[ĐD][\w\/\-.Đđ]*)/i,
        /Số\s*[:.]\s*([A-Za-z0-9Đđ][\w\/\-.Đđ]{3,})/i,
      ])
    : firstMatch(head, [
        /PHỤ\s*LỤC[^\n]{0,30}?SỐ\s*[:.]?\s*([A-Za-z0-9Đđ][\w\/\-.Đđ]*)/i,
        /Số\s*[:.]\s*([A-Za-z0-9Đđ][\w\/\-.Đđ]{1,})/i,
      ])
}

function findDate(text: string): string | undefined {
  const head = text.slice(0, 4000)
  const m = head.match(/ngày\s*\d{1,2}\s*tháng\s*\d{1,2}\s*năm\s*\d{4}/i) ?? head.match(/\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4}/)
  const d = m ? parseDateVN(m[0]) : null
  if (!d) return undefined
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function findValue(text: string): number | undefined {
  const res = [
    /giá\s*trị\s*(?:của\s*)?hợp\s*đồng[^:\d]{0,80}[:là]\s*([\d][\d.,\s]{4,})/i,
    /tổng\s*giá\s*trị[^:\d]{0,80}[:là]\s*([\d][\d.,\s]{4,})/i,
    /tổng\s*cộng[^:\d]{0,40}[:]?\s*([\d][\d.,]{4,})/i,
  ]
  for (const re of res) {
    const m = text.match(re)
    const v = m ? parseMoneyVN(m[1].split(/\s{2,}|\n/)[0]) : null
    if (v && v >= 1000) return v
  }
  return undefined
}

/** Cắt đoạn thông tin bên mua: từ "Bên mua"/"Bên A" tới "Bên bán"/"Bên B"/"Nhà thầu". */
function buyerBlock(text: string): string {
  const start = text.search(/B[ÊE]N\s*MUA|B[ÊE]N\s*A\b|BÊN\s*GIAO\s*THẦU|CHỦ\s*ĐẦU\s*TƯ/i)
  if (start < 0) return ''
  const rest = text.slice(start + 5)
  const end = rest.search(/B[ÊE]N\s*B[ÁA]N|B[ÊE]N\s*B\b|NH[ÀA]\s*TH[ẦA]U|B[ÊE]N\s*NH[ẬA]N\s*TH[ẦA]U/i)
  return text.slice(start, start + 5 + (end > 0 ? end : 1500))
}

function parseParty(block: string): ParsedParty {
  if (!block) return {}
  const line = (re: RegExp) => clean(block.match(re)?.[1]?.split('\n')[0])
  const repRaw = line(/(?:Đại\s*diện(?:\s*hợp\s*pháp)?|Do)\s*(?:là)?\s*[:]?\s*([^\n]+)/i)
  let repTitle: string | undefined
  let rep = repRaw
  const t = repRaw?.match(/^(Ông|Bà)\s+(.+)/i)
  if (t) {
    repTitle = t[1][0].toUpperCase() + t[1].slice(1).toLowerCase()
    rep = clean(t[2].split(/[-–,]\s*Chức\s*vụ|Chức\s*vụ/i)[0])
  }
  return {
    name: line(/(?:B[ÊE]N\s*MUA|B[ÊE]N\s*A)[^:\n]*[:\n]\s*([^\n]+)/i) ?? line(/Tên\s*(?:đơn\s*vị)?\s*:\s*([^\n]+)/i),
    taxCode: line(/Mã\s*số\s*thuế\s*[:]?\s*([\d\-\s]{8,})/i)?.replace(/\s/g, ''),
    address: line(/Địa\s*chỉ\s*[:]?\s*([^\n]+)/i),
    bank: line(/(?:Số\s*)?Tài\s*khoản(?:\s*số)?\s*[:]?\s*([^\n]+)/i),
    rep,
    repTitle,
    position: line(/Chức\s*vụ\s*[:]?\s*([^\n]+)/i),
  }
}

// ─── Danh mục hàng hóa ───────────────────────────────────────────────────────

const H = {
  code: /^(mã|mã\s*(hh|hàng|thuốc|vtyt|số)|ms)\b/i,
  name: /tên\s*(hàng|thuốc|sản\s*phẩm|vật\s*tư|hóa\s*chất|danh\s*mục|thương\s*mại)|^tên\b|nội\s*dung|danh\s*mục\s*hàng/i,
  ingr: /hoạt\s*chất|thành\s*phần|thông\s*số/i,
  spec: /quy\s*cách|nồng\s*độ|hàm\s*lượng|đặc\s*tính/i,
  unit: /đvt|đơn\s*vị\s*tính|^đơn\s*vị$/i,
  qty: /số\s*lượng|^sl$/i,
  price: /đơn\s*giá|giá\s*(trúng\s*thầu|bán)/i,
}

function tableItems(rows: string[][]): ParsedItem[] {
  const hi = rows.findIndex(r => r.some(c => H.name.test(c)) && r.some(c => H.price.test(c)))
  if (hi < 0) return []
  const head = rows[hi]
  const col = (re: RegExp) => head.findIndex(c => re.test(c))
  const ci = { code: col(H.code), name: col(H.name), ingr: col(H.ingr), spec: col(H.spec), unit: col(H.unit), qty: col(H.qty), price: col(H.price) }
  const items: ParsedItem[] = []
  for (const r of rows.slice(hi + 1)) {
    // Bỏ hàng có số đánh cột (1)(2)(3) và hàng tổng
    const name = ci.name >= 0 ? r[ci.name] : ''
    const price = ci.price >= 0 ? parseMoneyVN(r[ci.price]) : null
    if (!name || /^\(?\d+\)?$/.test(name) || /^tổng|^cộng/i.test(name) || !price) continue
    items.push({
      itemCode: ci.code >= 0 ? clean(r[ci.code]) : undefined,
      itemName: name,
      activeIngr: ci.ingr >= 0 ? clean(r[ci.ingr]) : undefined,
      specification: ci.spec >= 0 ? clean(r[ci.spec]) : undefined,
      unit: ci.unit >= 0 ? clean(r[ci.unit]) : undefined,
      quantity: ci.qty >= 0 ? parseQty(r[ci.qty]) ?? undefined : undefined,
      unitPrice: price,
    })
  }
  return items
}

/** PDF không giữ bảng: thử nhận dạng dòng "STT Tên ... ĐVT SL Đơn_giá Thành_tiền". */
function textItems(text: string): ParsedItem[] {
  const items: ParsedItem[] = []
  const re = /^\s*(\d{1,4})[.\s]+(.+?)\s+([A-Za-zÀ-ỹ]{1,10})\s+([\d.,]+)\s+([\d.]{3,})\s+([\d.]{3,})\s*$/
  for (const line of text.split('\n')) {
    const m = line.match(re)
    if (!m) continue
    const qty = parseQty(m[4]), price = parseMoneyVN(m[5]), amount = parseMoneyVN(m[6])
    if (!qty || !price || !amount) continue
    if (Math.abs(qty * price - amount) > Math.max(10, amount * 0.01)) continue // kiểm tra SL × giá = thành tiền
    items.push({ itemName: m[2].trim(), unit: m[3], quantity: qty, unitPrice: price })
  }
  return items
}

// ─── Hàm chính ───────────────────────────────────────────────────────────────

export async function parseContractFile(buf: Buffer, fileName: string, kind: 'contract' | 'appendix'): Promise<ParsedDocument> {
  const lower = fileName.toLowerCase()
  const warnings: string[] = []
  let text = ''
  let tables: string[][][] = []
  if (lower.endsWith('.docx')) {
    ;({ text, tables } = await extractDocx(buf))
  } else if (lower.endsWith('.pdf')) {
    ;({ text, tables } = await extractPdf(buf))
    if (text.replace(/\s/g, '').length < 100) {
      warnings.push('File PDF này là ảnh scan (không có lớp chữ) nên không đọc tự động được. Hãy tải bản Word, hoặc nhập tay các ô bên dưới.')
    }
  } else {
    throw new Error('Chỉ hỗ trợ file .docx hoặc .pdf (file .doc cũ: mở bằng Word rồi Lưu thành .docx)')
  }

  const items = tables.flatMap(tableItems)
  if (!items.length && text) items.push(...textItems(text))

  const result: ParsedDocument = {
    text,
    number: findNumber(text, kind),
    date: findDate(text),
    value: findValue(text),
    buyer: parseParty(buyerBlock(text)),
    items,
    warnings,
  }
  if (!result.number) warnings.push(`Chưa tìm thấy số ${kind === 'contract' ? 'hợp đồng' : 'phụ lục'} — hãy nhập tay.`)
  if (!result.date) warnings.push('Chưa tìm thấy ngày ký — hãy nhập tay.')
  if (kind === 'contract' && !result.value) warnings.push('Chưa tìm thấy giá trị hợp đồng — hãy nhập tay.')
  return result
}
