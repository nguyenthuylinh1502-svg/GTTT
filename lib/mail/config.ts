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
  // Kiểm tra trước, chưa ghi gì: sai ở đâu là không lưu gì cả
  const a = v.address !== undefined ? v.address.trim().toLowerCase() : undefined
  if (a && !isEmail(a)) throw new Error('Địa chỉ Gmail không hợp lệ')
  let p: string | undefined
  if (!v.clearPassword && v.password) {
    p = v.password.replace(/[\s\u200b-\u200d\ufeff]+/g, '') // Google hiển thị dạng "abcd efgh ijkl mnop"
    // Mật khẩu ứng dụng Google luôn là 16 chữ cái thường. Sai dạng → không lưu (tránh lưu nhầm mật khẩu Gmail thật).
    if (!/^[a-z]{16}$/.test(p)) {
      throw new Error(/[A-Z]/.test(p)
        ? 'Đây không phải mật khẩu ứng dụng: mật khẩu ứng dụng Google chỉ gồm 16 chữ cái THƯỜNG, còn ô này có chữ HOA. Đừng nhập mật khẩu đăng nhập Gmail — hãy tạo mật khẩu ứng dụng rồi bấm sao chép 16 chữ trong khung của Google và dán vào. Chưa lưu gì.'
        : `Mật khẩu ứng dụng phải đúng 16 chữ cái thường (vd: abcd efgh ijkl mnop) — ô này có ${p.length} ký tự${/[^a-zA-Z]/.test(p) ? ', có số / ký hiệu' : ''}. Sao chép lại 16 chữ trong khung của Google rồi dán. Chưa lưu gì.`)
    }
  }
  if (a !== undefined) {
    const old = await getSetting(K.address)
    await setSetting(K.address, a || null)
    if (old !== (a || null)) await setSetting(K.state, null) // đổi hộp thư → đọc lại từ đầu
  }
  if (v.senderName !== undefined) await setSetting(K.senderName, v.senderName.trim().slice(0, 80) || null)
  if (v.clearPassword) await setSetting(K.password, null)
  else if (p) await setSetting(K.password, encryptSecret(p))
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
