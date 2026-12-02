// Điền dữ liệu vào mẫu .docx (mẫu gốc hoặc mẫu riêng của viện) và ép lề chuẩn cho file xuất.
import PizZip from 'pizzip'
import Docxtemplater from 'docxtemplater'
import { MARGIN } from './builtinTemplates'

/** Ép lề trái 1.18", các lề còn lại 0.79" cho mọi section (kể cả mẫu riêng người dùng tải lên). */
function enforceMargins(xml: string): string {
  const attrs = `w:top="${MARGIN.top}" w:right="${MARGIN.right}" w:bottom="${MARGIN.bottom}" w:left="${MARGIN.left}"`
  return xml.replace(/<w:pgMar\b([^>]*?)\/>/g, (_m, rest: string) => {
    const kept = rest.replace(/\s+w:(top|right|bottom|left)="[^"]*"/g, '')
    return `<w:pgMar ${attrs}${kept}/>`
  })
}

export function renderDocx(template: Buffer, data: Record<string, unknown>): Buffer {
  const zip = new PizZip(template)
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
  if (docXml) out.file('word/document.xml', enforceMargins(docXml.asText()))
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
