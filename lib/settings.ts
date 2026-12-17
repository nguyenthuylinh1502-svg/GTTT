// Cài đặt chung (bảng AppSetting). Giá trị bí mật (mật khẩu ứng dụng Gmail…) được mã hóa AES-256-GCM,
// khóa sinh từ AUTH_SECRET trong .env — file DB / bản sao lưu bị lộ cũng không đọc được mật khẩu.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'

function key(): Buffer {
  const s = process.env.AUTH_SECRET
  if (!s || s.length < 32) throw new Error('Thiếu AUTH_SECRET (>= 32 ký tự) trong file .env')
  return createHash('sha256').update(s + '|app-setting-v1').digest()
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return 'v1:' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64')
}

export function decryptSecret(enc: string): string {
  if (!enc.startsWith('v1:')) throw new Error('Dữ liệu mã hóa không hợp lệ')
  const b = Buffer.from(enc.slice(3), 'base64')
  const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12))
  d.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
}

export async function getSetting(k: string): Promise<string | null> {
  return (await prisma.appSetting.findUnique({ where: { key: k } }))?.value ?? null
}

export async function setSetting(k: string, v: string | null): Promise<void> {
  if (v == null) await prisma.appSetting.deleteMany({ where: { key: k } })
  else await prisma.appSetting.upsert({ where: { key: k }, update: { value: v }, create: { key: k, value: v } })
}

export async function getJson<T>(k: string, def: T): Promise<T> {
  const v = await getSetting(k)
  if (!v) return def
  try { return { ...def, ...JSON.parse(v) } } catch { return def }
}
