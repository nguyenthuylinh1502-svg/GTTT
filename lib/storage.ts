// Lưu / đọc file trong thư mục storage. Mọi đường dẫn đều được kiểm tra không thoát ra ngoài thư mục gốc.
import path from 'path'
import fs from 'fs/promises'

export const STORAGE_ROOT = path.resolve(process.env.LOCAL_STORAGE_PATH ?? './storage')

/** Bỏ ký tự cấm trong tên file/thư mục (giữ tiếng Việt, khoảng trắng, dấu chấm). */
export function safeName(s: string): string {
  return s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '_').trim().slice(0, 150) || 'file'
}

export function resolveKey(key: string): string {
  const full = path.resolve(STORAGE_ROOT, key)
  if (full !== STORAGE_ROOT && !full.startsWith(STORAGE_ROOT + path.sep)) {
    throw new Error('Đường dẫn file không hợp lệ')
  }
  return full
}

export async function saveFile(key: string, data: Buffer): Promise<string> {
  const full = resolveKey(key)
  await fs.mkdir(path.dirname(full), { recursive: true })
  await fs.writeFile(full, data)
  return key
}

/** Lưu không ghi đè: nếu trùng tên thì thêm " (2)", " (3)"... */
export async function saveFileUnique(dir: string, fileName: string, data: Buffer): Promise<{ key: string; fileName: string }> {
  const ext = path.extname(fileName)
  const base = fileName.slice(0, fileName.length - ext.length)
  for (let i = 1; i < 1000; i++) {
    const name = i === 1 ? fileName : `${base} (${i})${ext}`
    const key = path.posix.join(dir, name)
    try {
      await fs.access(resolveKey(key))
    } catch {
      await saveFile(key, data)
      return { key, fileName: name }
    }
  }
  throw new Error('Không đặt được tên file')
}

export async function readFile(key: string): Promise<Buffer> {
  return fs.readFile(resolveKey(key))
}

export async function deleteFile(key: string): Promise<void> {
  await fs.rm(resolveKey(key), { force: true })
}

export function contentTypeOf(name: string): string {
  const n = name.toLowerCase()
  if (n.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  if (n.endsWith('.pdf')) return 'application/pdf'
  if (n.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  if (n.endsWith('.xls')) return 'application/vnd.ms-excel'
  return 'application/octet-stream'
}

export function downloadResponse(buf: Buffer, fileName: string, inline = false): Response {
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': contentTypeOf(fileName),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'Content-Length': String(buf.length),
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
