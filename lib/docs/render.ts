// Điền dữ liệu vào mẫu .docx (mẫu gốc hoặc mẫu riêng của viện) và ép lề chuẩn cho file xuất.
import PizZip from 'pizzip'
import Docxtemplater from 'docxtemplater'
import { MARGIN } from './builtinTemplates'
import { injectAppendixBasis } from './appendixBasis'

/** Ép lề trái 1.18", các lề còn lại 0.79" cho mọi section (kể cả mẫu riêng người dùng tải lên). */
function enforceMargins(xml: string): string {
  const attrs = `w:top="${MARGIN.top}" w:right="${MARGIN.right}" w:bottom="${MARGIN.bottom}" w:left="${MARGIN.left}"`
  return xml.replace(/<w:pgMar\b([^>]*?)\/>/g, (_m, rest: string) => {
    const kept = rest.replace(/\s+w:(top|right|bottom|left)="[^"]*"/g, '')
    return `<w:pgMar ${attrs}${kept}/>`
  })
}

// Chữ: Times New Roman, cỡ 12.5 – 14 pt (Word lưu theo nửa điểm: 25 – 28)
const FONT = 'Times New Roman'
const SZ_MIN = 25
const SZ_MAX = 28
const FONTS_TAG = `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}" w:eastAsia="${FONT}"/>`

function enforceFont(xml: string): string {
  return xml
    .replace(/<w:rFonts\b[^>]*\/>/g, FONTS_TAG)
    .replace(/<w:(sz|szCs) w:val="(\d+)"\/>/g, (_m, tag: string, v: string) => {
      const n = Math.min(SZ_MAX, Math.max(SZ_MIN, Number(v)))
      return `<w:${tag} w:val="${n}"/>`
    })
}

/** Mặc định của cả văn bản (docDefaults trong styles.xml): Times New Roman 13. */
function enforceDefaults(styles: string): string {
  let out = enforceFont(styles)
  out = out.replace(/<w:rPrDefault>\s*<w:rPr>([\s\S]*?)<\/w:rPr>/, (_m, inner: string) => {
    let r = inner
    if (!/<w:rFonts/.test(r)) r = FONTS_TAG + r
    if (!/<w:sz /.test(r)) r += '<w:sz w:val="26"/><w:szCs w:val="26"/>'
    return `<w:rPrDefault><w:rPr>${r}</w:rPr>`
  })
  if (!/<w:rPrDefault>/.test(out) && /<w:docDefaults>/.test(out))
    out = out.replace('<w:docDefaults>', `<w:docDefaults><w:rPrDefault><w:rPr>${FONTS_TAG}<w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:rPrDefault>`)
  return out
}

export function renderDocx(template: Buffer, data: Record<string, unknown>): Buffer {
  const zip = new PizZip(template)
  // Căn cứ phụ lục: mẫu chưa có vòng lặp {#phu_luc} thì tự chèn sau dòng "Căn cứ Hợp đồng…"
  const main = zip.file('word/document.xml')
  if (main) zip.file('word/document.xml', injectAppendixBasis(main.asText()))
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => '', // thẻ không có dữ liệu → để trống thay vì chữ "undefined"
  })
  try {
    doc.render(data)
  } catch (e: any) {
    const details = e?.properties?.errors?.map((x: any) => x?.properties?.explanation).filter(Boolean)
    throw new Error('Mẫu Word bị lỗi thẻ: ' + (details?.join('; ') || e.message))
  }
  const out = doc.getZip()
  const docXml = out.file('word/document.xml')
  if (docXml) out.file('word/document.xml', enforceFont(enforceMargins(docXml.asText())))
  const styles = out.file('word/styles.xml')
  if (styles) out.file('word/styles.xml', enforceDefaults(styles.asText()))
  return out.generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer
}

/** Kiểm tra một file mẫu tải lên có hợp lệ không (đọc được và thẻ đúng cú pháp). */
export function validateTemplate(template: Buffer): string | null {
  try {
    const doc = new Docxtemplater(new PizZip(template), { paragraphLoop: true, linebreaks: true })
    if (!/\{[#\/^]?\s*[A-Za-z_][\w.]*\s*\}/.test(doc.getFullText()))
      return 'File này là văn bản đã điền sẵn, KHÔNG có thẻ {…} nên hệ thống không biết chỗ nào để điền. Hãy tải "Mẫu gốc" về, sửa câu chữ trong đó rồi tải lên lại.'
    return null
  } catch (e: any) {
    const details = e?.properties?.errors?.map((x: any) => x?.properties?.explanation).filter(Boolean)
    return details?.join('; ') || e.message || 'File không phải .docx hợp lệ'
  }
}
