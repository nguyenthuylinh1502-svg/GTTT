// Đọc hộp thư Gmail qua IMAP (imap.gmail.com:993, TLS, kiểm tra chứng chỉ). Chỉ dùng thư viện có sẵn của Node.
// CHỈ ĐỌC: dùng BODY.PEEK (không đánh dấu đã đọc), không xóa / không chuyển thư.
import tls from 'tls'
import type { MailAuth } from './smtp'

const HOST = () => process.env.MAIL_IMAP_HOST || 'imap.gmail.com'
const PORT = () => Number(process.env.MAIL_IMAP_PORT || 993)
const TIMEOUT = 60_000

/** 1 dòng phản hồi IMAP; phần literal {n} được tách ra mảng lits, trong text thay bằng \u0000<i> */
interface Unit { text: string; lits: Buffer[] }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const imapDate = (d: Date) => `${d.getDate()}-${MONTHS[d.getMonth()]}-${d.getFullYear()}`
const quote = (s: string) => '"' + s.replace(/["\\]/g, '\\$&') + '"'

export class ImapClient {
  private buf = Buffer.alloc(0)
  private cur: { text: string; lits: Buffer[]; need: number } | null = null
  private units: Unit[] = []
  private wait: (() => void) | null = null
  private failed: Error | null = null
  private n = 0

  private constructor(private sock: tls.TLSSocket) {
    sock.setTimeout(TIMEOUT, () => this.fail(new Error('Máy chủ thư không phản hồi (quá thời gian)')))
    sock.on('data', (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); this.parse() })
    sock.on('error', e => this.fail(e))
    sock.on('close', () => this.fail(new Error('Máy chủ thư đã đóng kết nối')))
  }

  static async connect(auth: MailAuth): Promise<ImapClient> {
    const sock = await new Promise<tls.TLSSocket>((resolve, reject) => {
      const s = tls.connect({ host: HOST(), port: PORT(), servername: HOST() }, () => resolve(s))
      s.once('error', reject)
      s.setTimeout(TIMEOUT, () => { s.destroy(); reject(new Error('Không kết nối được máy chủ đọc thư')) })
    })
    const c = new ImapClient(sock)
    const hello = await c.next()
    if (!/^\* (OK|PREAUTH)/.test(hello.text)) throw new Error('Máy chủ thư từ chối kết nối')
    try {
      await c.command(`LOGIN ${quote(auth.user)} ${quote(auth.pass)}`)
    } catch (e: any) {
      c.close()
      throw new Error('Gmail từ chối đăng nhập đọc thư — kiểm tra mật khẩu ứng dụng và IMAP đã bật. (' + e.message + ')')
    }
    return c
  }

  private fail(e: Error) {
    if (this.failed) return
    this.failed = e
    const w = this.wait
    this.wait = null
    w?.()
  }

  private parse() {
    for (;;) {
      if (this.cur && this.cur.need >= 0) {
        if (this.buf.length < this.cur.need) return
        this.cur.text += '\u0000' + this.cur.lits.length
        this.cur.lits.push(Buffer.from(this.buf.subarray(0, this.cur.need)))
        this.buf = this.buf.subarray(this.cur.need)
        this.cur.need = -1
        continue
      }
      const i = this.buf.indexOf('\r\n')
      if (i < 0) return
      const line = this.buf.subarray(0, i).toString('latin1')
      this.buf = this.buf.subarray(i + 2)
      const u = this.cur ?? { text: '', lits: [], need: -1 }
      const m = /\{(\d+)\}$/.exec(line)
      if (m) { u.text += line.slice(0, -m[0].length); u.need = Number(m[1]); this.cur = u; continue }
      u.text += line
      this.cur = null
      this.units.push({ text: u.text, lits: u.lits })
      const w = this.wait
      this.wait = null
      w?.()
    }
  }

  private async next(): Promise<Unit> {
    for (;;) {
      const u = this.units.shift()
      if (u) return u
      if (this.failed) throw this.failed
      await new Promise<void>(r => { this.wait = r })
    }
  }

  /** Gửi 1 lệnh, trả về các dòng "*" nhận được; lỗi nếu máy chủ trả NO / BAD */
  async command(cmd: string): Promise<Unit[]> {
    const tag = 'A' + ++this.n
    this.sock.write(`${tag} ${cmd}\r\n`)
    const out: Unit[] = []
    for (;;) {
      const u = await this.next()
      if (u.text.startsWith(tag + ' ')) {
        const st = u.text.slice(tag.length + 1)
        if (!/^OK/i.test(st)) throw new Error(st.replace(/^(NO|BAD)\s*/i, '').slice(0, 200))
        return out
      }
      if (!u.text.startsWith('+')) out.push(u)
    }
  }

  async select(box = 'INBOX'): Promise<{ uidValidity: number; uidNext: number; exists: number }> {
    const us = await this.command(`EXAMINE ${quote(box)}`) // EXAMINE = mở chỉ đọc
    const num = (re: RegExp) => Number(us.map(u => re.exec(u.text)?.[1]).find(Boolean) ?? 0)
    return { uidValidity: num(/UIDVALIDITY (\d+)/), uidNext: num(/UIDNEXT (\d+)/), exists: num(/^\* (\d+) EXISTS/) }
  }

  async search(criteria: string): Promise<number[]> {
    const us = await this.command(`UID SEARCH ${criteria}`)
    return us.filter(u => /^\* SEARCH/.test(u.text)).flatMap(u => u.text.replace(/^\* SEARCH/, '').trim().split(/\s+/).filter(Boolean).map(Number))
  }

  /** Header (người gửi, tiêu đề, ngày, Message-ID…) của nhiều thư */
  async fetchHeaders(uids: number[]): Promise<{ uid: number; size: number; header: Buffer }[]> {
    if (!uids.length) return []
    const us = await this.command(`UID FETCH ${uids.join(',')} (UID RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES)])`)
    return us.filter(u => / FETCH \(/.test(u.text)).map(u => ({
      uid: Number(/UID (\d+)/.exec(u.text)?.[1] ?? 0),
      size: Number(/RFC822\.SIZE (\d+)/.exec(u.text)?.[1] ?? 0),
      header: u.lits[0] ?? Buffer.alloc(0),
    })).filter(x => x.uid)
  }

  /** Toàn bộ thư (tối đa maxBytes đầu — đủ cho phần chữ, bỏ qua file đính kèm lớn) */
  async fetchBody(uid: number, maxBytes = 400_000): Promise<Buffer> {
    const us = await this.command(`UID FETCH ${uid} (UID BODY.PEEK[]<0.${maxBytes}>)`)
    const u = us.find(x => / FETCH \(/.test(x.text) && x.lits.length)
    return u ? u.lits[u.lits.length - 1] : Buffer.alloc(0)
  }

  close() {
    try { this.sock.write(`A${++this.n} LOGOUT\r\n`); this.sock.end() } catch { /* bỏ qua */ }
  }
}
