// Nhận file tải lên (multipart) → lưu tạm; khi người dùng xác nhận mới chuyển vào thư mục chính.
import crypto from 'crypto'
import fs from 'fs/promises'
import path from 'path'
import { HttpError } from '@/lib/auth'
import { resolveKey, safeName } from '@/lib/storage'

const MAX = 25 * 1024 * 1024

export async function readUpload(form: FormData, field = 'file', exts: string[]) {
  const f = form.get(field)
  if (!f || typeof f === 'string') throw new HttpError(400, 'Chưa chọn file')
  if (f.size > MAX) throw new HttpError(400, 'File quá lớn (tối đa 25 MB)')
  const name = safeName(f.name)
  if (!exts.some(e => name.toLowerCase().endsWith(e))) throw new HttpError(400, `Chỉ nhận file ${exts.join(', ')}`)
  return { name, buf: Buffer.from(await f.arrayBuffer()) }
}

export async function saveTemp(name: string, buf: Buffer): Promise<string> {
  const key = `tmp/${crypto.randomBytes(12).toString('hex')}/${name}`
  const full = resolveKey(key)
  await fs.mkdir(path.dirname(full), { recursive: true })
  await fs.writeFile(full, buf)
  return key
}

/** Chuyển file tạm vào thư mục đích (không ghi đè). Trả về key mới. */
export async function commitTemp(tempKey: string, destDir: string): Promise<{ key: string; fileName: string }> {
  if (!/^tmp\/[0-9a-f]{24}\/[^/]+$/.test(tempKey)) throw new HttpError(400, 'File tạm không hợp lệ')
  const src = resolveKey(tempKey)
  const fileName = path.basename(tempKey)
  const ext = path.extname(fileName)
  const base = fileName.slice(0, fileName.length - ext.length)
  for (let i = 1; i < 1000; i++) {
    const name = i === 1 ? fileName : `${base} (${i})${ext}`
    const key = path.posix.join(destDir, name)
    const dst = resolveKey(key)
    try {
      await fs.access(dst)
    } catch {
      await fs.mkdir(path.dirname(dst), { recursive: true })
      await fs.rename(src, dst)
      await fs.rm(path.dirname(src), { recursive: true, force: true })
      return { key, fileName: name }
    }
  }
  throw new HttpError(500, 'Không lưu được file')
}

/** Số từ form: nhận cả kiểu Việt Nam "130.000.000", "1.234,5", "1 200" và số thường. */
export const num = (v: unknown): number | null => {
  if (v == null || v === '') return null
  if (typeof v === 'number') return isFinite(v) ? v : null
  let s = String(v).trim().replace(/\s|đ|đồng|vnđ/gi, '')
  if (!s) return null
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '')
  else s = s.replace(',', '.')
  const n = Number(s)
  return isFinite(n) ? n : null
}
export const str = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v).trim())
export const day = (v: unknown) => {
  const s = str(v)
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
