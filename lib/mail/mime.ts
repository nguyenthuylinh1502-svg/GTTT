// Soạn / đọc email (MIME) chỉ bằng thư viện có sẵn của Node — không cài thêm gói ngoài.
import { randomBytes } from 'crypto'

const CRLF = '\r\n'

// ─── Soạn thư ────────────────────────────────────────────────────────────────

/** Mã hóa tiêu đề có dấu theo RFC 2047 (=?UTF-8?B?...?=), cắt theo ký tự để không vỡ chữ */
export function encodeWord(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return s
  const words: string[] = []
  let cur = ''
  for (const ch of s) {
    if (Buffer.byteLength(cur + ch, 'utf8') > 45) { words.push(cur); cur = '' }
    cur += ch
  }
  if (cur) words.push(cur)
  return words.map(w => `=?UTF-8?B?${Buffer.from(w, 'utf8').toString('base64')}?=`).join(CRLF + ' ')
}

const b64lines = (s: string) => (Buffer.from(s, 'utf8').toString('base64').match(/.{1,76}/g) ?? []).join(CRLF)

export function newMessageId(domain = 'medical-cm.local'): string {
  return `<${Date.now().toString(36)}.${randomBytes(9).toString('hex')}@${domain}>`
}

export interface OutMail { fromName?: string; from: string; to: string; subject: string; text: string; html?: string; messageId: string; inReplyTo?: string }

/** Thư hoàn chỉnh (header + nội dung), dòng kết thúc CRLF — gửi thẳng qua SMTP */
export function buildMessage(m: OutMail): string {
  const addr = (a: string) => a.replace(/[\r\n<>]/g, '')
  const h = [
    `From: ${m.fromName ? encodeWord(m.fromName.replace(/[\r\n"]/g, '')) + ' ' : ''}<${addr(m.from)}>`,
    `To: <${addr(m.to)}>`,
    `Subject: ${encodeWord(m.subject.replace(/[\r\n]/g, ' '))}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: ${m.messageId}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${m.inReplyTo}`, `References: ${m.inReplyTo}`] : []),
    'MIME-Version: 1.0',
  ]
  if (!m.html) {
    return [...h, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64lines(m.text), ''].join(CRLF)
  }
  const b = 'b_' + randomBytes(12).toString('hex')
  return [
    ...h, `Content-Type: multipart/alternative; boundary="${b}"`, '',
    `--${b}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64lines(m.text),
    `--${b}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64lines(m.html),
    `--${b}--`, '',
  ].join(CRLF)
}

// ─── Đọc thư ─────────────────────────────────────────────────────────────────

function decodeBytes(buf: Buffer, charset?: string): string {
  const cs = (charset || 'utf-8').toLowerCase().replace(/^"|"$/g, '')
  try { return new TextDecoder(cs === 'utf8' ? 'utf-8' : cs).decode(buf) } catch { return buf.toString('utf8') }
}

/** Chuỗi header thô (latin1, 1 byte = 1 ký tự) → chữ: thử UTF-8 trước (thư gửi header UTF-8 trực tiếp) */
function rawHeaderText(s: string): string {
  const b = Buffer.from(s, 'latin1')
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { return s }
}

function qpBytes(s: string, header = false): Buffer {
  if (header) s = s.replace(/_/g, ' ')
  s = s.replace(/=\r?\n/g, '')
  const out: number[] = []
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2 }
    else out.push(s.charCodeAt(i) & 0xff)
  }
  return Buffer.from(out)
}

/** Giải mã "=?charset?B|Q?...?=" trong header (các từ mã hóa liền nhau thì bỏ khoảng trắng giữa) */
export function decodeWords(s: string): string {
  return rawHeaderText(s)
    .replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?[^?]+\?[BbQq]\?)/g, '$1')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, cs: string, enc: string, txt: string) => {
      const buf = enc.toUpperCase() === 'B' ? Buffer.from(txt, 'base64') : qpBytes(txt, true)
      return decodeBytes(buf, cs.split('*')[0])
    })
}

export type Headers = Map<string, string>

function splitHead(raw: string): { head: Headers; body: string } {
  const m = /\r?\n\r?\n/.exec(raw)
  const headTxt = m ? raw.slice(0, m.index) : raw
  const body = m ? raw.slice(m.index + m[0].length) : ''
  const head: Headers = new Map()
  for (const line of headTxt.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i <= 0) continue
    const k = line.slice(0, i).trim().toLowerCase()
    if (!head.has(k)) head.set(k, line.slice(i + 1).trim())
  }
  return { head, body }
}

function params(v: string): { value: string; p: Record<string, string> } {
  const [first, ...rest] = v.split(';')
  const p: Record<string, string> = {}
  for (const x of rest) {
    const i = x.indexOf('=')
    if (i > 0) p[x.slice(0, i).trim().toLowerCase()] = x.slice(i + 1).trim().replace(/^"(.*)"$/, '$1')
  }
  return { value: first.trim().toLowerCase(), p }
}

function htmlToText(h: string): string {
  return h
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Lấy phần chữ của thư: ưu tiên text/plain, không có thì đổi text/html sang chữ. Bỏ qua file đính kèm. */
function textOf(raw: string, depth = 0): { plain?: string; html?: string } {
  const { head, body } = splitHead(raw)
  const ct = params(head.get('content-type') || 'text/plain')
  const disp = (head.get('content-disposition') || '').toLowerCase()
  if (ct.value.startsWith('multipart/') && ct.p.boundary && depth < 6) {
    const out: { plain?: string; html?: string } = {}
    const parts = body.split('--' + ct.p.boundary)
    for (const part of parts.slice(1)) {
      if (part.startsWith('--')) break
      const t = textOf(part.replace(/^\r?\n/, ''), depth + 1)
      out.plain ??= t.plain
      out.html ??= t.html
    }
    return out
  }
  if (disp.startsWith('attachment') || !ct.value.startsWith('text/')) return {}
  const enc = (head.get('content-transfer-encoding') || '').toLowerCase()
  const bytes = enc === 'base64' ? Buffer.from(body.replace(/[^A-Za-z0-9+/=]/g, ''), 'base64') : enc === 'quoted-printable' ? qpBytes(body) : Buffer.from(body, 'latin1')
  const txt = decodeBytes(bytes, ct.p.charset)
  return ct.value === 'text/html' ? { html: txt } : { plain: txt }
}

export interface Addr { name: string; address: string }
export function parseAddress(v: string): Addr {
  const s = decodeWords(v || '')
  const m = /<([^>]+)>/.exec(s)
  const address = (m ? m[1] : (/[^\s<>"]+@[^\s<>"]+/.exec(s)?.[0] ?? '')).trim().toLowerCase()
  const name = (m ? s.slice(0, m.index) : '').trim().replace(/^"|"$/g, '').trim()
  return { name, address }
}

export interface InMail { from: Addr; subject: string; date: Date | null; messageId: string; inReplyTo: string; references: string[]; text: string }

/** Đọc 1 thư thô (Buffer) → người gửi, tiêu đề, ngày, Message-ID, nội dung chữ */
export function parseMessage(buf: Buffer): InMail {
  const raw = buf.toString('latin1')
  const { head } = splitHead(raw)
  const t = textOf(raw)
  const d = head.get('date') ? new Date(head.get('date')!) : null
  const ids = (v?: string) => (v ?? '').match(/<[^>]+>/g) ?? []
  return {
    from: parseAddress(head.get('from') || ''),
    subject: decodeWords(head.get('subject') || '').replace(/\s+/g, ' ').trim(),
    date: d && !isNaN(d.getTime()) ? d : null,
    messageId: ids(head.get('message-id'))[0] ?? '',
    inReplyTo: ids(head.get('in-reply-to'))[0] ?? '',
    references: ids(head.get('references')),
    text: (t.plain ?? (t.html ? htmlToText(t.html) : '')).replace(/\r\n/g, '\n').trim(),
  }
}

/** Chỉ đọc header (khi IMAP trả về phần HEADER.FIELDS) */
export function parseHeaderBlock(buf: Buffer): Omit<InMail, 'text'> {
  return { ...parseMessage(Buffer.concat([buf, Buffer.from('\r\n\r\n')])), }
}
