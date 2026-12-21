// Biến 1 file 08A / BBNT ĐÃ ĐIỀN SẴN (Word) thành mẫu có thẻ {…}, giữ nguyên bố cục & định dạng.
// Lượt 1: đọc giá trị trong file (khối Bên A / Bên B, số – ngày HĐ, hóa đơn, bảng hàng) + đối chiếu dữ liệu HĐ trong hệ thống.
// Lượt 2: thay đúng chỗ đó bằng thẻ; bảng hàng → 1 dòng lặp; dòng Tổng → {tong}.
import PizZip from 'pizzip'
import { fmtMoney } from '@/lib/format'

export type DocType = 'MAU_08A' | 'BBNT'

export interface KnownValues {
  // giá trị đã biết từ hệ thống (HĐ, khách hàng, công ty) — để nhận ra ở chỗ không có nhãn (VD dòng chữ ký)
  so_hop_dong?: string
  ngay_hop_dong?: Date | null
  gia_tri_hop_dong?: number
  ten_benh_vien?: string
  ma_don_vi?: string
  ben_mua?: Partial<Record<'ten' | 'mst' | 'dia_chi' | 'tai_khoan' | 'dai_dien' | 'chuc_vu', string | null>>
  ben_ban?: Partial<Record<'ten' | 'mst' | 'dia_chi' | 'tai_khoan' | 'dai_dien' | 'chuc_vu' | 'chuc_vu_ky' | 'dien_thoai' | 'email', string | null>>
}

export interface AutoResult {
  buf: Buffer
  docType: DocType
  report: { tag: string; text: string }[]
  found: { buyerName?: string; buyerTaxCode?: string; buyerAddress?: string; buyerBank?: string; buyerRep?: string; buyerRepTitle?: string; buyerPosition?: string; contractNumber?: string }
}

// ─── XML ↔ văn bản ──────────────────────────────────────────────────────────

const dec = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
const enc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const SEG = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:t\/>|<w:tab\/>|<w:br\/>|<w:cr\/>/g
export const PARA = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p(?:\s[^>]*)?\/>/g

type Seg = { text: string; fixed: boolean }
function segs(pXml: string): Seg[] {
  const out: Seg[] = []
  for (const m of pXml.matchAll(SEG)) {
    if (m[0].startsWith('<w:t') && !m[0].startsWith('<w:tab')) out.push({ text: dec(m[1] ?? ''), fixed: false })
    else out.push({ text: '\t', fixed: true })
  }
  return out
}
export const paraText = (pXml: string) => segs(pXml).map(s => s.text).join('')

export type Edit = { s: number; e: number; tag: string }

/** Ghi các sửa đổi (theo vị trí trên văn bản ghép) trở lại từng w:t — giữ định dạng của run chứa điểm bắt đầu. */
export function applyEdits(pXml: string, edits: Edit[]): string {
  if (!edits.length) return pXml
  const ss = segs(pXml)
  const total = ss.reduce((n, s) => n + s.text.length, 0)
  const cut = new Uint8Array(total)
  const ins = new Map<number, string>()
  for (const e of edits) {
    for (let i = e.s; i < e.e; i++) cut[i] = 1
    ins.set(e.s, (ins.get(e.s) ?? '') + e.tag)
  }
  let pos = 0
  const texts = ss.map(sg => {
    let t = ''
    for (let i = 0; i < sg.text.length; i++, pos++) {
      if (ins.has(pos)) {
        if (!sg.fixed) t += ins.get(pos)!
        else ins.set(pos + 1, ins.get(pos)!) // điểm bắt đầu rơi vào tab → chèn sau tab
        ins.delete(pos)
      }
      if (sg.fixed || !cut[pos]) t += sg.text[i]
    }
    return t
  })
  // chèn ở cuối đoạn (nếu có)
  if (ins.size) {
    const last = ss.map((s, i) => (s.fixed ? -1 : i)).filter(i => i >= 0).pop()
    if (last != null) texts[last] += [...ins.values()].join('')
  }
  let k = 0
  return pXml.replace(SEG, m => {
    const sg = ss[k], t = texts[k]
    k++
    if (sg.fixed) return m
    return `<w:t xml:space="preserve">${enc(t)}</w:t>`
  })
}

/** Đặt toàn bộ chữ của 1 ô bảng = text (giữ định dạng run đầu tiên). */
export function setCellText(cXml: string, text: string): string {
  let done = false
  const out = cXml.replace(PARA, p => {
    if (done) return p.replace(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>/g, '<w:t xml:space="preserve"></w:t>')
    done = true
    let first = true
    const r = p.replace(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>/g, () => {
      const v = first ? `<w:t xml:space="preserve">${enc(text)}</w:t>` : '<w:t xml:space="preserve"></w:t>'
      first = false
      return v
    })
    if (!first) return r
    // ô trống: thêm 1 run
    return p.endsWith('/>') ? p.replace(/\/>$/, `><w:r><w:t xml:space="preserve">${enc(text)}</w:t></w:r></w:p>`) : p.replace(/<\/w:p>$/, `<w:r><w:t xml:space="preserve">${enc(text)}</w:t></w:r></w:p>`)
  })
  return out
}

// ─── Quy tắc nhận dạng ──────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const looseRe = (v: string) => new RegExp(esc(v.trim()).replace(/\s+/g, '\\s+').replace(/(\\[.,])/g, '\\s*$1\\s*'), 'giu')
const isUpper = (s: string) => /\p{L}/u.test(s) && s === s.toLocaleUpperCase('vi')

type Rule = { re: RegExp; tags: Record<string, string> } // nhóm có tên → thẻ

function dateRes(d: Date) {
  const D = d.getDate(), M = d.getMonth() + 1, Y = d.getFullYear()
  return {
    short: new RegExp(`(?<v>\\b0?${D}\\s*[/.-]\\s*0?${M}\\s*[/.-]\\s*${Y}\\b)`, 'gu'),
    long: new RegExp(`(?<v>ngày\\s+0?${D}\\s+tháng\\s+0?${M}\\s+năm\\s+${Y})`, 'giu'),
  }
}

const BUYER_HEAD = /^\s*(?:[IVX\d]+[.)]\s*)?(?:Bên\s*mua|Bên\s*A\b|Chủ\s*đầu\s*tư|Đơn\s*vị\s*(?:mua|sử\s*dụng)|Bên\s*giao\s*thầu)|gọi\s*là\s*(?:"|“)?\s*Bên\s*A/iu
const SELLER_HEAD = /^\s*(?:[IVX\d]+[.)]\s*)?(?:Bên\s*bán|Bên\s*B\b|Nhà\s*thầu|Đơn\s*vị\s*(?:bán|cung)|Bên\s*nhận\s*thầu)|gọi\s*là\s*(?:"|“)?\s*Bên\s*B/iu
const BLOCK_END = /^\s*(?:Hôm\s*nay|Sau\s*khi|Hai\s*bên|Điều\s*\d|Căn\s*cứ|Cùng\s|Chi\s*tiết|Nội\s*dung|Bên\s*B\s*(?:tiến|giao|đã))/iu

function blockRules(p: 'ben_mua' | 'ben_ban'): Rule[] {
  const r: Rule[] = [
    { re: /^\s*Tên[^:]{0,25}:\s*(?<v>.+?)\s*$/u, tags: { v: `${p}_ten` } },
    { re: /Mã\s*số\s*thuế\s*:?\s*(?<v>\d[\d\s.-]{7,18}\d)/u, tags: { v: `${p}_mst` } },
    { re: /(?:Địa\s*chỉ|Trụ\s*sở)[^:]{0,12}:\s*(?<v>.+?)\s*$/u, tags: { v: `${p}_dia_chi` } },
    { re: /Tài\s*khoản[^:]{0,10}:\s*(?<v>.+?)\s*$/u, tags: { v: `${p}_tai_khoan` } },
    { re: /Đại\s*diện[^:]{0,25}:\s*(?:(?<x>Ông|Bà)\s+)?(?<v>[^\t]+?)(?=\s*[-–,]?\s*\t*\s*Chức\s*vụ|\s*$)/u, tags: { x: `${p}_xung_ho`, v: `${p}_dai_dien` } },
    { re: /Chức\s*vụ\s*:\s*(?<v>.+?)\s*$/u, tags: { v: `${p}_chuc_vu` } },
  ]
  if (p === 'ben_ban') {
    r.push({ re: /Điện\s*thoại\s*:\s*(?<v>[\d\s()+./-]{6,}\d)/u, tags: { v: 'ben_ban_dien_thoai' } })
    r.push({ re: /E-?mail\s*:\s*(?<v>[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/u, tags: { v: 'ben_ban_email' } })
  }
  return r
}

function rules08A(): Rule[] {
  const money = '(?<v>\\d{1,3}(?:[.,]\\d{3})+|\\d+)'
  return [
    { re: /Đơn\s*vị\s*sử\s*dụng\s*ngân\s*sách\s*:\s*(?<v>.+?)\s*$/iu, tags: { v: 'ten_benh_vien' } },
    { re: /Mã\s*đơn\s*vị\s*:\s*(?<v>[\w.-]+)/iu, tags: { v: 'ma_don_vi' } },
    { re: /Mã\s*nguồn\s*:\s*(?<v>[\w.-]+)/iu, tags: { v: 'ma_nguon' } },
    { re: /Mã\s*CTMTQG[^:]*:\s*(?<v>[\w.-]+)/iu, tags: { v: 'ma_ctmtqg' } },
    { re: new RegExp(`Giá\\s*trị\\s*hợp\\s*đồng[^:]*điều\\s*chỉnh[^:]*:\\s*${money}`, 'iu'), tags: { v: 'gia_tri_hien_hanh' } },
    { re: new RegExp(`Giá\\s*trị\\s*hợp\\s*đồng[^:]*:\\s*${money}`, 'iu'), tags: { v: 'gia_tri_hop_dong' } },
    { re: /nghiệm\s*thu[^:]*?(?<v>(?:các\s*)?ngày\s+[\d/,\s và]+\d{4}|tháng\s+\d{1,2}\s*\/\s*\d{4})\s*(?=giữa|:|$)/iu, tags: { v: 'can_cu_bbnt' } },
    { re: new RegExp(`Lũy\\s*kế[^:]*:\\s*${money}`, 'iu'), tags: { v: 'luy_ke_truoc' } },
    { re: new RegExp(`Số\\s*dư\\s*tạm\\s*ứng[^:]*:\\s*${money}`, 'iu'), tags: { v: 'du_tam_ung' } },
    { re: new RegExp(`Số\\s*đề\\s*nghị\\s*thanh\\s*toán[^:]*:\\s*${money}`, 'iu'), tags: { v: 'de_nghi' } },
    { re: /Kỳ\s*thanh\s*toán\s*:?\s*(?<v>tháng\s+\d{1,2}\s*\/\s*\d{4})/iu, tags: { v: 'ky' } },
  ]
}

const MONEY = '(?<v>\\d{1,3}(?:[.,]\\d{3})+|\\d+)'
/** "- Thanh toán tạm ứng / trực tiếp" thuộc Mục 6 (lũy kế) hay Mục 8 (đề nghị) */
const subRules = (sec: string | null): Rule[] =>
  sec === '6' || sec === '8'
    ? [
        { re: new RegExp(`tạm\\s*ứng[^:]*:\\s*${MONEY}`, 'iu'), tags: { v: sec === '6' ? 'luy_ke_tam_ung' : 'de_nghi_tam_ung' } },
        { re: new RegExp(`trực\\s*tiếp[^:]*:\\s*${MONEY}`, 'iu'), tags: { v: sec === '6' ? 'luy_ke_truc_tiep' : 'de_nghi_truc_tiep' } },
      ]
    : []

const COMMON_TAIL = (docType: DocType): Rule[] => [
  { re: /giữa\s+(?<a>(?:Bệnh\s*viện|BV|Trung\s*tâm|TTYT|Sở|Phòng\s*khám|Viện|Cơ\s*sở)[^,;:]+?)\s+và\s+(?<b>(?:Công\s*ty|CTY|Cty|Chi\s*nhánh)[^;:]+?)\s*(?=[.;:]|$)/iu, tags: { a: 'ben_mua_ten', b: 'ben_ban_ten' } },
  { re: /Hóa\s*đơn(?:\s*GTGT)?(?:\s*số)?\s*:?\s*(?<v>\d[^;\n]*?\d{4})\s*(?=;|\.|$)/iu, tags: { v: 'hoa_don_can_cu' } },
  { re: /Bằng\s*chữ\s*:?\s*(?<v>[^()]+?đồng)/iu, tags: { v: 'bang_chu' } },
  { re: /thành\s+(?<v>\d{1,2})\s+bản/iu, tags: { v: 'so_ban' } },
  { re: /giữ\s+(?<v>\d{1,2})\s+bản/iu, tags: { v: 'moi_ben_giu' } },
  { re: /(?<v>ngày\s+\d{1,2}\s+tháng\s+\d{1,2}\s+năm\s+\d{4})/giu, tags: { v: 'ngay_lap_dai' } },
  { re: /(?<v>\b\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4}\b)/gu, tags: { v: docType === 'BBNT' ? 'ngay_bbnt' : 'ngay_lap' } },
]

function findEdits(text: string, rules: Rule[], taken: Edit[]): Edit[] {
  const out: Edit[] = []
  const free = (s: number, e: number) => ![...taken, ...out].some(x => s < x.e && e > x.s)
  for (const r of rules) {
    const re = new RegExp(r.re.source, r.re.flags.includes('d') ? r.re.flags : r.re.flags + 'd')
    const it = re.global ? text.matchAll(re) : [text.match(re)].filter(Boolean)
    for (const m of it as Iterable<RegExpMatchArray & { indices: any }>) {
      if (!m) continue
      for (const [g, tag] of Object.entries(r.tags)) {
        const span = m.indices?.groups?.[g]
        if (!span) continue
        const [s, e] = span as [number, number]
        if (e <= s || !free(s, e)) continue
        let t = tag
        if ((t.endsWith('_ten')) && isUpper(text.slice(s, e))) t += '_hoa'
        out.push({ s, e, tag: `{${t}}` })
      }
    }
  }
  return out
}

// ─── Bảng hàng / bảng hóa đơn ───────────────────────────────────────────────

/** Hàng tiêu đề lặp lại ở đầu mỗi trang (w:tblHeader), đúng thứ tự phần tử trong w:trPr. */
export function markHeader(tr: string): string {
  if (/<w:tblHeader\b/.test(tr)) return tr
  if (/<w:trPr>/.test(tr)) {
    return tr.replace(/<w:trPr>([\s\S]*?)<\/w:trPr>/, (_m, inner: string) => {
      const at = inner.search(/<w:(tblCellSpacing|jc|hidden|ins|del|trPrChange)\b/)
      const v = at >= 0 ? inner.slice(0, at) + '<w:tblHeader/>' + inner.slice(at) : inner + '<w:tblHeader/>'
      return `<w:trPr>${v}</w:trPr>`
    })
  }
  if (/<w:tblPrEx>[\s\S]*?<\/w:tblPrEx>/.test(tr)) return tr.replace(/(<w:tblPrEx>[\s\S]*?<\/w:tblPrEx>)/, '$1<w:trPr><w:tblHeader/></w:trPr>')
  return tr.replace(/^(<w:tr(?:\s[^>]*)?>)/, '$1<w:trPr><w:tblHeader/></w:trPr>')
}

/** Đoạn bắt đầu trang mới (trang ký) — chèn đúng vị trí trong w:pPr. */
export function addPageBreak(p: string): string {
  if (/<w:pageBreakBefore\b/.test(p)) return p
  if (/<w:pPr>/.test(p)) return p.replace(/<w:pPr>(\s*<w:pStyle\b[^>]*\/>)?(\s*<w:keepNext\b[^>]*\/>)?(\s*<w:keepLines\b[^>]*\/>)?/, (m) => m + '<w:pageBreakBefore/>')
  return p.replace(/^(<w:p(?:\s[^>]*)?>)/, '$1<w:pPr><w:pageBreakBefore/></w:pPr>')
}
const PAGE_BREAK_P = '<w:p><w:pPr><w:pageBreakBefore/><w:spacing w:after="0"/></w:pPr></w:p>'

function colTag(h: string, docType: DocType): string {
  const n = h.toLowerCase()
  if (/^\s*(stt|tt|số\s*tt)\s*$/.test(n)) return 'stt'
  if (/đơn\s*giá/.test(n)) return 'don_gia'
  if (/thành\s*tiền|số\s*tiền|giá\s*trị/.test(n)) return 'thanh_tien'
  if (/số\s*lượng|^\s*sl\s*$|khối\s*lượng/.test(n)) return 'so_luong'
  if (/đơn\s*vị|đvt/.test(n)) return 'dvt'
  if (/quy\s*cách|hàm\s*lượng|nồng\s*độ/.test(n)) return docType === 'BBNT' ? 'quy_cach' : ''
  if (/^\s*mã/.test(n)) return docType === 'BBNT' ? 'ma' : ''
  if (/tên|nội\s*dung|diễn\s*giải|hàng\s*hóa|sản\s*phẩm/.test(n)) return docType === 'BBNT' ? 'ten' : 'noi_dung'
  return ''
}

function convertTable(tXml: string, docType: DocType, report: AutoResult['report']): string {
  const rows = tXml.match(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g) ?? []
  const cellsOf = (r: string) => r.match(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g) ?? []
  const textOf = (c: string) => (c.match(PARA) ?? []).map(paraText).join(' ').replace(/\s+/g, ' ').trim()
  // dòng tiêu đề = dòng có nhiều cột nhận ra nhất (cần có cột tên/nội dung + tiền/số lượng)
  let hi = -1, best = 0, tags: string[] = []
  rows.forEach((r, i) => {
    const t = cellsOf(r).map(c => colTag(textOf(c), docType))
    const n = t.filter(Boolean).length
    if (n > best && t.some(x => x === 'ten' || x === 'noi_dung') && t.some(x => x === 'thanh_tien' || x === 'so_luong')) (best = n), (hi = i), (tags = t)
  })
  if (hi < 0 || best < 2) return tXml
  const loop = docType === 'BBNT' ? 'hang' : 'hoa_don'
  const total = docType === 'BBNT' ? 'tong' : 'tong_so'
  let firstItem = -1
  const drop = new Set<number>()
  let totalRow = -1
  for (let i = hi + 1; i < rows.length; i++) {
    const texts = cellsOf(rows[i]).map(textOf)
    const all = texts.join(' ')
    if (/^\s*(tổng|cộng)/iu.test(texts.find(t => t) ?? '') || /\b(tổng\s*cộng|tổng)\b/iu.test(all)) {
      totalRow = i
      break
    }
    const nameIdx = tags.findIndex(t => t === 'ten' || t === 'noi_dung')
    const isItem = /\p{L}/u.test(texts[nameIdx] ?? '') || texts.some((t, j) => tags[j] === 'thanh_tien' && /\d[.,]\d{3}/.test(t))
    if (!isItem) continue
    if (firstItem < 0) firstItem = i
    else drop.add(i)
  }
  if (firstItem < 0) return tXml
  const newRows = rows.map((r, i) => {
    if (drop.has(i)) return ''
    if (i === firstItem) {
      const cs = cellsOf(r)
      let k = 0
      return r.replace(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g, c => {
        const j = k++
        const tag = (j === 0 ? `{#${loop}}` : '') + (tags[j] ? `{${tags[j]}}` : '') + (j === cs.length - 1 ? `{/${loop}}` : '')
        return setCellText(c, tag)
      })
    }
    if (i === totalRow) {
      const cs = cellsOf(r)
      const last = cs.map(textOf).map((t, j) => (/\d[.,]?\d*/.test(t) && /\d{3}/.test(t) ? j : -1)).filter(j => j >= 0).pop()
      if (last == null) return r
      report.push({ tag: `{${total}}`, text: textOf(cs[last]) })
      let k = 0
      return r.replace(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g, c => (k++ === last ? setCellText(c, `{${total}}`) : c))
    }
    return r
  })
  report.push({ tag: `{#${loop}}…{/${loop}}`, text: `Bảng hàng: ${1 + drop.size} dòng mẫu → 1 dòng lặp theo dữ liệu Sale (cột: ${tags.filter(Boolean).join(', ')})` })
  // Hàng tiêu đề (và các hàng phía trên nó) lặp lại khi bảng sang trang
  for (let i = 0; i <= hi; i++) newRows[i] = markHeader(newRows[i])
  const head = tXml.slice(0, tXml.search(/<w:tr[\s>]/))
  // BBNT: dòng "Tổng" trở đi tách thành bảng riêng ở đầu trang ký (như mẫu gốc)
  if (docType === 'BBNT' && totalRow > 0) {
    report.push({ tag: '(trang ký)', text: 'Trang ký bắt đầu từ dòng "Tổng" — sửa phần trên không xô lệch trang ký' })
    const a = newRows.slice(0, totalRow).join('')
    const b = newRows.slice(totalRow).map(r => r.replace(/<w:tblHeader\/>/g, '')).join('')
    return head + a + '</w:tbl>' + PAGE_BREAK_P + head + b + '</w:tbl>'
  }
  return head + newRows.join('') + '</w:tbl>'
}

// ─── Hàm chính ──────────────────────────────────────────────────────────────

export function detectDocType(text: string): DocType | null {
  const head = text.slice(0, 1500)
  if (/đề\s*nghị\s*thanh\s*toán|mẫu\s*(số\s*)?08|08a/iu.test(head)) return 'MAU_08A'
  if (/nghiệm\s*thu|bàn\s*giao|giao\s*nhận/iu.test(head)) return 'BBNT'
  return null
}

export function docxText(buf: Buffer): string {
  const xml = new PizZip(buf).file('word/document.xml')?.asText() ?? ''
  return (xml.match(PARA) ?? []).map(paraText).join('\n')
}

export function autoTemplate(buf: Buffer, docType: DocType, known: KnownValues = {}): AutoResult {
  const zip = new PizZip(buf)
  let xml = zip.file('word/document.xml')?.asText()
  if (!xml) throw new Error('File không phải Word .docx hợp lệ')
  const report: AutoResult['report'] = []

  // 1) Bảng hàng (trước, để các số trong bảng không bị nhận nhầm)
  xml = xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, t => convertTable(t, docType, report))

  // 2) Lượt 1 — đọc giá trị theo nhãn trong khối Bên A / Bên B
  const paras = xml.match(PARA) ?? []
  const found: AutoResult['found'] = {}
  const lit: { v: string; tag: string }[] = []
  const blockOf: ('ben_mua' | 'ben_ban' | null)[] = []
  let blk: 'ben_mua' | 'ben_ban' | null = null
  for (const p of paras) {
    const t = paraText(p).trim()
    if (BLOCK_END.test(t)) blk = null
    if (SELLER_HEAD.test(t)) blk = 'ben_ban'
    else if (BUYER_HEAD.test(t)) blk = 'ben_mua'
    blockOf.push(blk)
    if (!blk || !t) continue
    for (const e of findEdits(t, blockRules(blk), [])) {
      const v = t.slice(e.s, e.e).trim()
      const tag = e.tag.slice(1, -1).replace(/_hoa$/, '')
      if (v.length >= 4 && !tag.endsWith('xung_ho')) lit.push({ v, tag })
      if (blk === 'ben_mua') {
        if (tag === 'ben_mua_ten') found.buyerName ??= v
        if (tag === 'ben_mua_mst') found.buyerTaxCode ??= v.replace(/\s/g, '')
        if (tag === 'ben_mua_dia_chi') found.buyerAddress ??= v
        if (tag === 'ben_mua_tai_khoan') found.buyerBank ??= v
        if (tag === 'ben_mua_dai_dien') found.buyerRep ??= v
        if (tag === 'ben_mua_xung_ho') found.buyerRepTitle ??= v
        if (tag === 'ben_mua_chuc_vu') found.buyerPosition ??= v
      }
    }
    // "BÊN MUA (Bên A): BỆNH VIỆN X" — tên nằm ngay ở dòng tiêu đề khối
    const hm = t.match(/(?:Bên\s*[AB]\)?|gọi\s*là\s*Bên\s*[AB]\)?)\s*:\s*(.{4,})$/iu)
    if (hm) {
      lit.push({ v: hm[1].trim(), tag: `${blk}_ten` })
      if (blk === 'ben_mua') found.buyerName ??= hm[1].trim()
    }
  }
  const fullText = paras.map(paraText).join('\n')
  // Số + ngày HĐ ghi trong câu "Căn cứ Hợp đồng … số X ngày D"
  const hd = fullText.match(/Hợp\s*đồng[^\n;]{0,40}?số\s*:?\s*(?<so>[A-Za-z0-9Đđ][\w/\-.Đđ]*[\w])\s*(?:,?\s*(?:ký\s*)?(?<ngay>ngày\s+\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4}|ngày\s+\d{1,2}\s+tháng\s+\d{1,2}\s+năm\s+\d{4}))?/iu)
  const so = known.so_hop_dong ?? hd?.groups?.so
  if (so) (found.contractNumber = hd?.groups?.so ?? so), lit.push({ v: so, tag: 'so_hop_dong' })
  if (hd?.groups?.so && hd.groups.so !== so) lit.push({ v: hd.groups.so, tag: 'so_hop_dong' })

  // Giá trị đã biết từ hệ thống
  const add = (v: string | null | undefined, tag: string) => v && v.trim().length >= 4 && lit.push({ v: v.trim(), tag })
  for (const [k, v] of Object.entries(known.ben_mua ?? {})) add(v, `ben_mua_${k}`)
  for (const [k, v] of Object.entries(known.ben_ban ?? {})) add(v, `ben_ban_${k}`)
  add(known.ten_benh_vien, 'ben_mua_ten')
  if (known.gia_tri_hop_dong) add(fmtMoney(known.gia_tri_hop_dong), 'gia_tri_hop_dong')
  // Chức vụ ký viết tắt: "Chủ tịch Hội đồng quản trị" → "Chủ tịch HĐQT"
  for (const x of [...lit]) if (x.tag === 'ben_ban_chuc_vu' && /hội\s*đồng\s*quản\s*trị/iu.test(x.v)) lit.push({ v: x.v.replace(/hội\s*đồng\s*quản\s*trị/iu, 'HĐQT'), tag: 'ben_ban_chuc_vu_ky' })

  const dateRules: Rule[] = []
  let cDate = known.ngay_hop_dong ?? null
  if (!cDate && hd?.groups?.ngay) {
    const m = hd.groups.ngay.match(/(\d{1,2})\D+(\d{1,2})\D+(\d{4})/)
    if (m) cDate = new Date(+m[3], +m[2] - 1, +m[1])
  }
  if (cDate) {
    const r = dateRes(cDate)
    dateRules.push({ re: r.long, tags: { v: 'ngay_hop_dong_chu' } }, { re: r.short, tags: { v: 'ngay_hop_dong' } })
  }

  // giá trị dài trước (tránh "Huyện A" ăn mất 1 phần "Bệnh viện Huyện A")
  const seen = new Set<string>()
  const litRules: Rule[] = lit
    .filter(x => !seen.has(x.v.toLowerCase() + x.tag) && seen.add(x.v.toLowerCase() + x.tag))
    .sort((a, b) => b.v.length - a.v.length)
    .map(x => ({ re: new RegExp(`(?<v>${looseRe(x.v).source})`, 'giu'), tags: { v: x.tag } }))

  // 3) Lượt 2 — thay trong từng đoạn
  let i = 0
  let sec: string | null = null
  let pageBroken = report.some(r => r.tag === '(trang ký)') || /<w:pageBreakBefore\b|<w:br w:type="page"\/>/.test(xml)
  xml = xml.replace(PARA, p => {
    const b = blockOf[i++] ?? null
    const t = paraText(p)
    const sm = t.match(/^\s*(\d{1,2})\s*\./)
    if (sm) sec = sm[1]
    if (!t.trim() || /\{[#/]?[a-z_]+\}/.test(t)) return p
    const rules: Rule[] = [
      ...(b ? blockRules(b) : []),
      ...(docType === 'MAU_08A' ? [...rules08A(), ...subRules(sec)] : []),
      ...litRules,
      ...dateRules,
      ...COMMON_TAIL(docType),
    ]
    const edits = findEdits(t, rules, [])
    for (const e of edits) report.push({ tag: e.tag, text: t.slice(e.s, e.e) })
    let out = applyEdits(p, edits)
    if (!pageBroken && ((docType === 'MAU_08A' && /^\s*8\s*[.)]/.test(t)) || (docType === 'BBNT' && /^\s*Bằng\s*chữ/iu.test(t)))) {
      out = addPageBreak(out)
      pageBroken = true
      report.push({ tag: '(trang ký)', text: `Trang ký bắt đầu từ "${t.trim().slice(0, 40)}…"` })
    }
    return out
  })
  zip.file('word/document.xml', xml)
  return { buf: zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer, docType, report, found }
}

