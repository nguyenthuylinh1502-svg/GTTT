// Nhận đúng loại file Word thật sự (không tin đuôi file) và đổi sang .docx khi cần.
// Đổi .doc / .rtf / Word-HTML → .docx bằng LibreOffice nếu máy có (soffice), không có thì báo cách làm cụ thể.
import { execFile } from 'child_process'
import { promisify } from 'util'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import PizZip from 'pizzip'
import { HttpError } from '@/lib/auth'

const run = promisify(execFile)

export type RealKind = 'docx' | 'doc' | 'rtf' | 'html' | 'pdf' | 'xlsx' | 'xls' | 'odt' | 'unknown'

export function sniff(buf: Buffer, fileName = ''): RealKind {
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    // zip: docx / xlsx / odt
    try {
      const z = new PizZip(buf)
      if (z.file('word/document.xml')) return 'docx'
      if (z.file('xl/workbook.xml')) return 'xlsx'
      if (/opendocument\.text/.test(z.file('mimetype')?.asText() ?? '')) return 'odt'
    } catch {}
    return 'unknown'
  }
  if (buf.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) {
    // OLE: .doc hoặc .xls — phân biệt theo đuôi / nội dung
    if (/\.xls$/i.test(fileName) || buf.includes(Buffer.from('Workbook', 'utf16le'))) return 'xls'
    return 'doc'
  }
  const head = buf.subarray(0, 512).toString('latin1').trimStart().toLowerCase()
  if (head.startsWith('{\\rtf')) return 'rtf'
  if (head.startsWith('%pdf')) return 'pdf'
  if (head.startsWith('<?xml') && /urn:schemas-microsoft-com:office:spreadsheet|progid="excel\.sheet"/.test(buf.subarray(0, 4096).toString('latin1').toLowerCase())) return 'xls'
  if (head.startsWith('<html') || head.startsWith('<!doctype') || head.startsWith('mime-version') || head.startsWith('<?xml')) return 'html'
  return 'unknown'
}

async function findSoffice(): Promise<string | null> {
  // LibreOffice bản AppImage đã giải nén: ~/.local/libreoffice/squashfs-root/opt/libreofficeX.Y/program/soffice
  const optDir = path.join(os.homedir(), '.local/libreoffice/squashfs-root/opt')
  const bundled = (await fs.readdir(optDir).catch(() => [] as string[])).filter(d => d.startsWith('libreoffice')).map(d => path.join(optDir, d, 'program/soffice'))
  const cands = [
    process.env.SOFFICE_PATH,
    ...bundled,
    '/usr/bin/soffice',
    '/usr/bin/libreoffice',
    '/snap/bin/libreoffice',
  ].filter(Boolean) as string[]
  for (const c of cands) {
    try {
      await fs.access(c)
      return c
    } catch {}
  }
  return null
}

const NAME: Record<RealKind, string> = { docx: 'Word .docx', doc: 'Word 97-2003 (.doc)', rtf: 'RTF', html: 'Word dạng trang web', pdf: 'PDF', xlsx: 'Excel', xls: 'Excel 97-2003', odt: 'OpenDocument', unknown: 'không rõ định dạng' }
export const isWordLike = (k: RealKind) => k === 'docx' || k === 'doc' || k === 'rtf' || k === 'html' || k === 'odt'

/** Trả về nội dung .docx; tự đổi nếu file thật là .doc/.rtf/html. */
export async function ensureDocx(buf: Buffer, fileName: string): Promise<Buffer> {
  const kind = sniff(buf, fileName)
  if (kind === 'docx') return buf
  if (!isWordLike(kind))
    throw new HttpError(400, `"${fileName}" là file ${NAME[kind]}, không phải Word. Mẫu cần là file Word: mở file gốc bằng Word → File → Save As → chọn "Word Document (*.docx)" rồi tải lại.`)
  const soffice = await findSoffice()
  if (!soffice)
    throw new HttpError(
      400,
      `"${fileName}" thực ra là file ${NAME[kind]} (chỉ bị đặt đuôi .docx). Máy chủ chưa cài LibreOffice nên chưa tự đổi được. Cách nhanh: mở file bằng Word → File → Save As → chọn "Word Document (*.docx)" → Save, rồi tải file mới lên.`,
    )
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mcm-conv-'))
  try {
    const ext = kind === 'doc' ? '.doc' : kind === 'rtf' ? '.rtf' : kind === 'odt' ? '.odt' : '.html'
    const src = path.join(dir, 'in' + ext)
    await fs.writeFile(src, buf)
    await run(soffice, ['--headless', '--norestore', `-env:UserInstallation=file://${dir}/profile`, '--convert-to', 'docx:MS Word 2007 XML', '--outdir', dir, src], { timeout: 120000 })
    return await fs.readFile(path.join(dir, 'in.docx'))
  } catch (e: any) {
    console.error('ensureDocx:', e?.message ?? e) // chi tiết (có đường dẫn tạm trên máy chủ) chỉ ghi log, không trả về trình duyệt
    throw new HttpError(400, `Không đổi được "${fileName}" sang .docx — file hỏng hoặc không phải văn bản Word. Hãy mở bằng Word → Save As → "Word Document (*.docx)" rồi tải lại.`)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

/** .docx → .pdf bằng LibreOffice (chạy trên máy chủ). Máy chưa có LibreOffice thì trả về null. */
export async function docxToPdf(buf: Buffer): Promise<Buffer | null> {
  const soffice = await findSoffice()
  if (!soffice) return null
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mcm-pdf-'))
  try {
    const src = path.join(dir, 'in.docx')
    await fs.writeFile(src, buf)
    await run(soffice, ['--headless', '--norestore', `-env:UserInstallation=file://${dir}/profile`, '--convert-to', 'pdf:writer_pdf_Export', '--outdir', dir, src], { timeout: 120000 })
    return await fs.readFile(path.join(dir, 'in.pdf'))
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}
