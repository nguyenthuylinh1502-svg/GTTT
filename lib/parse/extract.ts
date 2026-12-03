// Đọc mọi loại file (.pdf .docx .doc .xlsx .xls .csv .txt) → văn bản + các bảng (mảng hàng × ô) + ngày ký số (nếu có).
// PDF: đọc theo TỌA ĐỘ chữ trên trang để tách đúng từng cột của bảng (pdf → text thường làm dính các ô).
import mammoth from 'mammoth'
import * as XLSX from 'xlsx'
import { ensureDocx, sniff } from '@/lib/docs/convert'

export interface Extracted {
  kind: 'pdf' | 'docx' | 'doc' | 'xlsx' | 'text'
  text: string
  tables: string[][][]
  /** Ngày ký số đọc từ thông tin file PDF (hợp đồng điện tử không ghi ngày trong nội dung) */
  signedDate?: Date
  scanned?: boolean
}

export const SUPPORTED_EXT = ['.pdf', '.docx', '.doc', '.rtf', '.odt', '.xlsx', '.xls', '.csv', '.txt']

// ─── PDF ────────────────────────────────────────────────────────────────────

type Item = { s: string; x: number; y: number; w: number }

function pdfDate(s: unknown): Date | undefined {
  const m = typeof s === 'string' && s.match(/D:(\d{4})(\d{2})(\d{2})/)
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : undefined
}

/** Gom chữ cùng dòng (cùng y), chèn khoảng trắng theo khoảng cách. */
function itemsToLines(items: Item[]): { y: number; items: Item[] }[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x)
  const lines: { y: number; items: Item[] }[] = []
  for (const it of sorted) {
    const last = lines[lines.length - 1]
    if (last && Math.abs(last.y - it.y) < 2.5) last.items.push(it)
    else lines.push({ y: it.y, items: [it] })
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x)
  return lines
}

function lineText(items: Item[]): string {
  let out = ''
  let end = -Infinity
  for (const it of items) {
    if (out && it.x - end > 1.5 && !out.endsWith(' ') && !it.s.startsWith(' ')) out += ' '
    out += it.s
    end = it.x + it.w
  }
  return out.replace(/\s+/g, ' ').trim()
}

const HEAD_PRICE = /đơn\s*giá/i
const HEAD_NAME = /tên\s*(thuốc|hàng|sản\s*phẩm|vật\s*tư|hóa\s*chất|thương\s*mại|danh\s*mục)|danh\s*mục\s*hàng|^tên$/i

/** Dựng bảng từ tọa độ: cột theo dòng tiêu đề, hàng theo vị trí số ở cột "Đơn giá". */
function pdfTable(items: Item[], prevCols: { label: string; left: number; right: number }[] | null) {
  const lines = itemsToLines(items)
  let cols = prevCols
  let headBottom = -Infinity
  const priceItem = items.find(i => HEAD_PRICE.test(i.s))
  if (priceItem) {
    // Vùng tiêu đề: các chữ trong khoảng ±14pt quanh chữ "Đơn giá" (tiêu đề thường 2 dòng)
    const band = items.filter(i => Math.abs(i.y - priceItem.y) <= 14 && i.s.trim())
    const nameOk = band.some(i => HEAD_NAME.test(i.s) || /tên/i.test(i.s))
    if (nameOk) {
      // Gom chữ tiêu đề chồng lấn theo chiều ngang thành 1 cột
      const groups: { l: number; r: number; parts: Item[] }[] = []
      for (const it of [...band].sort((a, b) => a.x - b.x)) {
        const g = groups.find(g => it.x < g.r - 1 && it.x + it.w > g.l + 1)
        if (g) {
          g.l = Math.min(g.l, it.x)
          g.r = Math.max(g.r, it.x + it.w)
          g.parts.push(it)
        } else groups.push({ l: it.x, r: it.x + it.w, parts: [it] })
      }
      groups.sort((a, b) => a.l - b.l)
      cols = groups.map((g, i) => ({
        label: g.parts.sort((a, b) => a.y - b.y || a.x - b.x).map(p => p.s.trim()).join(' ').replace(/-\s+/g, '-'),
        left: i === 0 ? -Infinity : (groups[i - 1].r + g.l) / 2,
        right: i === groups.length - 1 ? Infinity : (g.r + groups[i + 1].l) / 2,
      }))
      headBottom = Math.max(...band.map(i => i.y)) + 2
    }
  }
  if (!cols) return null
  const priceCol = cols.findIndex(c => HEAD_PRICE.test(c.label))
  if (priceCol < 0) return null
  const colOf = (it: Item) => {
    const c = it.x + it.w / 2
    return cols!.findIndex(col => c >= col.left && c < col.right)
  }
  const body = items.filter(i => i.y > headBottom && i.s.trim())
  // Mốc hàng = các số ở cột Đơn giá
  const anchors = body.filter(i => colOf(i) === priceCol && /^[\d.,\s]+$/.test(i.s.trim())).map(i => i.y).sort((a, b) => a - b)
  if (!anchors.length) return { cols, rows: [] as string[][] }
  const gaps = anchors.slice(1).map((y, i) => y - anchors[i]).sort((a, b) => a - b)
  const half = (gaps.length ? gaps[Math.floor(gaps.length / 2)] : 30) / 2
  const rows: string[][] = anchors.map(() => cols!.map(() => ''))
  const cellItems: Item[][][] = anchors.map(() => cols!.map(() => []))
  for (const it of body) {
    // hàng gần nhất theo y, trong phạm vi nửa khoảng cách hàng
    let best = -1, bd = Infinity
    anchors.forEach((y, i) => {
      const d = Math.abs(it.y - y)
      if (d < bd) (bd = d), (best = i)
    })
    if (best < 0 || bd > half + 1) continue
    const c = colOf(it)
    if (c >= 0) cellItems[best][c].push(it)
  }
  cellItems.forEach((r, ri) =>
    r.forEach((parts, ci) => {
      const ls = itemsToLines(parts).map(l => lineText(l.items))
      // nối dòng trong ô: "GE202"+"6.0012" → "GE2026.0012"; "BFS-"+"Furosemide" → "BFS-Furosemide"
      rows[ri][ci] = ls.reduce((acc, s) => (!acc ? s : /[-/]$/.test(acc) || (/\d$/.test(acc) && /^[\d.]/.test(s) && ci <= 1) ? acc + s : acc + ' ' + s), '')
    }),
  )
  return { cols, rows }
}

async function extractPdf(buf: Buffer): Promise<Extracted> {
  const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default as any
  const pages: Item[][] = []
  const info = await pdfParse(buf, {
    pagerender: (pd: any) =>
      pd.getTextContent({ normalizeWhitespace: true }).then((tc: any) => {
        const vp = pd.getViewport(1)
        pages.push(tc.items.map((i: any) => ({ s: String(i.str), x: i.transform[4], y: vp.height - i.transform[5], w: i.width })))
        return ''
      }),
  })
  const text = pages.map(p => itemsToLines(p).map(l => lineText(l.items)).join('\n')).join('\n\n')
  const tables: string[][][] = []
  let cols: any = null
  for (const p of pages) {
    const t = pdfTable(p, cols)
    if (!t) continue
    cols = t.cols
    if (t.rows.length) tables.push([t.cols.map((c: any) => c.label), ...t.rows])
  }
  // Ngày ký số: file đã được ký (sửa sau khi tạo) → lấy ngày sửa cuối
  const created = pdfDate(info.info?.CreationDate)
  const modified = pdfDate(info.info?.ModDate)
  const signed = /itext|sign|ký/i.test(String(info.info?.Producer ?? '')) || (modified && created && modified > created)
  return {
    kind: 'pdf',
    text,
    tables,
    signedDate: signed ? modified : undefined,
    scanned: text.replace(/\s/g, '').length < 80,
  }
}

// ─── Word ───────────────────────────────────────────────────────────────────

const decode = (s: string) =>
  s
    .replace(/<br\s*\/?>/g, ' ')
    .replace(/<\/p>\s*<p>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

function htmlTables(html: string): string[][][] {
  const tables: string[][][] = []
  for (const t of html.match(/<table[\s\S]*?<\/table>/g) ?? []) {
    const rows: string[][] = []
    for (const r of t.match(/<tr[\s\S]*?<\/tr>/g) ?? []) rows.push((r.match(/<t[dh][\s\S]*?<\/t[dh]>/g) ?? []).map(decode))
    if (rows.length) tables.push(rows)
  }
  return tables
}

async function extractDocx(buf: Buffer): Promise<Extracted> {
  const [{ value: text }, { value: html }] = await Promise.all([mammoth.extractRawText({ buffer: buf }), mammoth.convertToHtml({ buffer: buf })])
  return { kind: 'docx', text, tables: htmlTables(html) }
}

async function extractDoc(buf: Buffer): Promise<Extracted> {
  const WordExtractor = (await import('word-extractor')).default as any
  const doc = await new WordExtractor().extract(buf)
  const body: string = doc.getBody()
  // Bảng trong .doc: ô cách nhau bằng tab, mỗi hàng một dòng
  const tables: string[][][] = []
  let cur: string[][] = []
  for (const line of body.split('\n')) {
    if (line.includes('\t')) cur.push(line.split('\t').map(s => s.trim()))
    else if (cur.length) {
      tables.push(cur)
      cur = []
    }
  }
  if (cur.length) tables.push(cur)
  return { kind: 'doc', text: body.replace(/\t/g, ' '), tables }
}

// ─── Excel / văn bản ─────────────────────────────────────────────────────────

function extractSheet(buf: Buffer): Extracted {
  const wb = XLSX.read(buf, { type: 'buffer' })
  const tables: string[][][] = []
  const texts: string[] = []
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, rawNumbers: true, defval: '' })
    const clean = rows.map(r => r.map(c => String(c ?? '').replace(/\s+/g, ' ').trim()))
    tables.push(clean)
    texts.push(clean.map(r => r.filter(Boolean).join(' ')).filter(Boolean).join('\n'))
  }
  return { kind: 'xlsx', text: texts.join('\n\n'), tables }
}

export async function extractFile(buf: Buffer, fileName: string): Promise<Extracted> {
  // Theo nội dung thật của file trước (file hay bị đổi đuôi), sau đó mới theo đuôi
  const real = sniff(buf, fileName)
  if (real === 'pdf') return extractPdf(buf)
  if (real === 'docx') return extractDocx(buf)
  if (real === 'xlsx' || real === 'xls') return extractSheet(buf)
  if (real === 'doc' || real === 'rtf' || real === 'odt' || real === 'html' || /\.(rtf|odt)$/i.test(fileName)) {
    // Có LibreOffice → đổi sang .docx để đọc bảng chuẩn; không có → đọc .doc trực tiếp
    try {
      return await extractDocx(await ensureDocx(buf, fileName))
    } catch (e) {
      if (real === 'doc') return extractDoc(buf)
      throw e
    }
  }
  const n = fileName.toLowerCase()
  if (n.endsWith('.pdf')) return extractPdf(buf)
  if (n.endsWith('.docx')) return extractDocx(buf)
  if (n.endsWith('.doc')) {
    // Một số file .doc thực chất là .docx đổi đuôi
    if (buf[0] === 0x50 && buf[1] === 0x4b) return extractDocx(buf)
    return extractDoc(buf)
  }
  if (n.endsWith('.xlsx') || n.endsWith('.xls') || n.endsWith('.csv')) return extractSheet(buf)
  if (n.endsWith('.txt')) return { kind: 'text', text: buf.toString('utf8'), tables: [] }
  throw new Error('Định dạng không hỗ trợ. Dùng: ' + SUPPORTED_EXT.join(', '))
}
