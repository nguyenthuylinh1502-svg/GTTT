// Gửi thư qua SMTP của Gmail (smtp.gmail.com:465, mã hóa TLS, kiểm tra chứng chỉ). Chỉ dùng thư viện có sẵn của Node.
import tls from 'tls'

export interface MailAuth { user: string; pass: string }

const HOST = () => process.env.MAIL_SMTP_HOST || 'smtp.gmail.com'
const PORT = () => Number(process.env.MAIL_SMTP_PORT || 465)
const TIMEOUT = 30_000

class SmtpConn {
  private buf = ''
  private lines: string[] = []
  private ready: string[][] = [] // phản hồi đã nhận đủ nhưng chưa ai đọc
  private wait: ((l: string[]) => void) | null = null
  private failed: Error | null = null
  private failWait: ((e: Error) => void) | null = null

  constructor(private sock: tls.TLSSocket) {
    sock.setEncoding('utf8')
    sock.setTimeout(TIMEOUT, () => this.fail(new Error('Máy chủ thư không phản hồi (quá thời gian)')))
    sock.on('data', (d: string) => this.onData(d))
    sock.on('error', e => this.fail(e))
    sock.on('close', () => this.fail(new Error('Máy chủ thư đã đóng kết nối')))
  }

  private fail(e: Error) {
    if (this.failed) return
    this.failed = e
    this.failWait?.(e)
  }

  private onData(d: string) {
    this.buf += d
    let i: number
    while ((i = this.buf.indexOf('\r\n')) >= 0) {
      const line = this.buf.slice(0, i)
      this.buf = this.buf.slice(i + 2)
      this.lines.push(line)
      // Dòng cuối của 1 phản hồi: "250 ..." (dấu cách sau mã), dòng giữa: "250-..."
      if (/^\d{3}(?: |$)/.test(line)) {
        const all = this.lines
        this.lines = []
        const w = this.wait
        this.wait = null
        if (w) w(all)
        else this.ready.push(all)
      }
    }
  }

  read(): Promise<{ code: number; text: string }> {
    const conv = (l: string[]) => ({ code: Number(l[l.length - 1].slice(0, 3)), text: l.map(x => x.slice(4)).join(' ') })
    const q = this.ready.shift()
    if (q) return Promise.resolve(conv(q))
    return new Promise((resolve, reject) => {
      if (this.failed) return reject(this.failed)
      this.failWait = reject
      this.wait = l => resolve(conv(l))
    })
  }

  async cmd(line: string, expect: number[], show = line): Promise<string> {
    this.sock.write(line + '\r\n')
    const r = await this.read()
    if (!expect.includes(r.code)) throw new Error(`${show.split(' ')[0]}: ${r.code} ${r.text}`)
    return r.text
  }

  write(s: string) { this.sock.write(s) }
  close() { try { this.sock.write('QUIT\r\n'); this.sock.end() } catch { /* bỏ qua */ } }
}

async function open(auth: MailAuth): Promise<SmtpConn> {
  const sock = await new Promise<tls.TLSSocket>((resolve, reject) => {
    const s = tls.connect({ host: HOST(), port: PORT(), servername: HOST() }, () => resolve(s))
    s.once('error', reject)
    s.setTimeout(TIMEOUT, () => { s.destroy(); reject(new Error('Không kết nối được máy chủ gửi thư')) })
  })
  const c = new SmtpConn(sock)
  const hello = await c.read()
  if (hello.code !== 220) throw new Error(`Máy chủ thư từ chối: ${hello.code} ${hello.text}`)
  await c.cmd('EHLO medical-cm', [250])
  const token = Buffer.from(`\0${auth.user}\0${auth.pass}`, 'utf8').toString('base64')
  try {
    await c.cmd('AUTH PLAIN ' + token, [235], 'AUTH')
  } catch (e: any) {
    c.close()
    throw new Error('Gmail từ chối đăng nhập — kiểm tra địa chỉ Gmail và mật khẩu ứng dụng (16 chữ). ' + String(e.message).replace(token, '***'))
  }
  return c
}

/** Kiểm tra đăng nhập SMTP (không gửi thư) */
export async function smtpVerify(auth: MailAuth): Promise<void> {
  const c = await open(auth)
  c.close()
}

/** Gửi nhiều thư trên 1 kết nối. raw = thư hoàn chỉnh từ buildMessage(). */
export async function smtpSend(auth: MailAuth, mails: { to: string; raw: string }[], onDone?: (to: string, err?: string) => void | Promise<void>): Promise<{ ok: number; failed: { to: string; error: string }[] }> {
  const failed: { to: string; error: string }[] = []
  let ok = 0
  let c: SmtpConn | null = null
  let sinceOpen = 0
  try {
    for (const m of mails) {
      try {
        if (!c || sinceOpen >= 40) { c?.close(); c = await open(auth); sinceOpen = 0 }
        sinceOpen++
        await c.cmd(`MAIL FROM:<${auth.user}>`, [250])
        await c.cmd(`RCPT TO:<${m.to.replace(/[<>\r\n]/g, '')}>`, [250, 251])
        await c.cmd('DATA', [354])
        // Dòng bắt đầu bằng "." phải nhân đôi (dot-stuffing)
        const body = m.raw.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..')
        c.write(body.endsWith('\r\n') ? body : body + '\r\n')
        await c.cmd('.', [250], 'DATA')
        ok++
        await onDone?.(m.to)
      } catch (e: any) {
        failed.push({ to: m.to, error: e.message })
        await onDone?.(m.to, e.message)
        try { await c?.cmd('RSET', [250]) } catch { c?.close(); c = null }
        // Gmail báo vượt hạn mức / đăng nhập lỗi → dừng hẳn, không thử tiếp
        if (/^5\.4\.5|daily|limit|AUTH|đăng nhập/i.test(e.message)) {
          for (const r of mails.slice(mails.indexOf(m) + 1)) failed.push({ to: r.to, error: 'Dừng gửi do lỗi trước đó: ' + e.message })
          break
        }
      }
    }
  } finally {
    c?.close()
  }
  return { ok, failed }
}
