// Cài đặt Gmail dùng để gửi bảng công / đọc phản hồi. Mật khẩu ứng dụng lưu dạng mã hóa, không bao giờ trả ra giao diện.
import { decryptSecret, encryptSecret, getJson, getSetting, setSetting } from '@/lib/settings'
import type { MailAuth } from './smtp'

export interface MailState { uidValidity?: number; lastUid?: number; lastCheck?: string; lastError?: string | null; lastAdded?: number }
export interface MailPublic { address: string; senderName: string; hasPassword: boolean; enabled: boolean; state: MailState }

const K = { address: 'mail.address', password: 'mail.password', senderName: 'mail.senderName', enabled: 'mail.enabled', state: 'mail.state' }

export const isEmail = (s: string) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(s)

export async function getMailPublic(): Promise<MailPublic> {
  const [address, pw, senderName, enabled, state] = await Promise.all([
    getSetting(K.address), getSetting(K.password), getSetting(K.senderName), getSetting(K.enabled), getJson<MailState>(K.state, {}),
  ])
  return { address: address ?? '', senderName: senderName ?? 'Chấm công GP', hasPassword: !!pw, enabled: enabled === '1', state }
}

export async function saveMailSettings(v: { address?: string; senderName?: string; password?: string; clearPassword?: boolean; enabled?: boolean }) {
  if (v.address !== undefined) {
    const a = v.address.trim().toLowerCase()
    if (a && !isEmail(a)) throw new Error('Địa chỉ Gmail không hợp lệ')
    const old = await getSetting(K.address)
    await setSetting(K.address, a || null)
    if (old !== (a || null)) await setSetting(K.state, null) // đổi hộp thư → đọc lại từ đầu
  }
  if (v.senderName !== undefined) await setSetting(K.senderName, v.senderName.trim().slice(0, 80) || null)
  if (v.clearPassword) await setSetting(K.password, null)
  else if (v.password) {
    const p = v.password.replace(/\s+/g, '') // Google hiển thị mật khẩu ứng dụng dạng "abcd efgh ijkl mnop"
    if (p.length < 8 || p.length > 64) throw new Error('Mật khẩu ứng dụng không hợp lệ (thường là 16 chữ cái)')
    await setSetting(K.password, encryptSecret(p))
  }
  if (v.enabled !== undefined) await setSetting(K.enabled, v.enabled ? '1' : '0')
}

/** Tài khoản đăng nhập Gmail (giải mã mật khẩu) — chỉ dùng phía máy chủ */
export async function mailAuth(): Promise<MailAuth & { senderName: string }> {
  const [address, pw, senderName] = await Promise.all([getSetting(K.address), getSetting(K.password), getSetting(K.senderName)])
  if (!address || !pw) throw new Error('Chưa cài đặt Gmail (địa chỉ + mật khẩu ứng dụng) — admin vào "Cài đặt email" để nhập')
  let pass: string
  try { pass = decryptSecret(pw) } catch { throw new Error('Không giải mã được mật khẩu ứng dụng (AUTH_SECRET đã đổi?) — nhập lại mật khẩu') }
  return { user: address, pass, senderName: senderName ?? 'Chấm công GP' }
}

export async function saveMailState(s: MailState) {
  const cur = await getJson<MailState>(K.state, {})
  await setSetting(K.state, JSON.stringify({ ...cur, ...s }))
}
export const getMailState = () => getJson<MailState>(K.state, {})
