'use client'
// Trang đăng nhập — nền xanh đậm, bên trái giới thiệu chức năng, bên phải khung đăng nhập kính mờ.
// Màu cố định (không theo giao diện đã chọn bên trong web). Hiệu ứng chuyển động khai báo ở globals.css (.login-*).
import { useEffect, useState } from 'react'
import {
  ArrowRight, BadgeCheck, Building2, CalendarCheck, Eye, EyeOff, FileSignature, FileText, KeyRound, Loader2,
  Lock, MailCheck, Phone, ShieldCheck, Sparkles, UserRound,
} from 'lucide-react'
import { api } from '@/components/ui'

const FEATURES = [
  { icon: FileSignature, title: 'Hợp đồng & phụ lục', sub: 'Theo tỉnh, theo năm, lũy kế', tone: 'from-emerald-400 to-teal-500' },
  { icon: FileText, title: 'Hồ sơ 08A / BBNT', sub: 'Sinh mẫu Word trong vài giây', tone: 'from-sky-400 to-cyan-500' },
  { icon: CalendarCheck, title: 'Chấm công GP', sub: 'Tự tính công, NV xác nhận qua email', tone: 'from-amber-300 to-orange-400' },
]

export default function LoginPage() {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null)
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<{ needsSetup: boolean }>('/api/auth/setup').then(r => setNeedsSetup(r.needsSetup)).catch(() => setNeedsSetup(false))
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (needsSetup) {
        await api('/api/auth/setup', { body: { phone, fullName } })
        setNeedsSetup(false)
        setPassword('')
        setInfo('Đã tạo tài khoản admin. Mật khẩu lần đầu chính là số điện thoại vừa nhập — hãy đăng nhập.')
      } else {
        const r = await api<{ mustChangePw: boolean }>('/api/auth/login', { body: { phone, password } })
        window.location.href = r.mustChangePw ? '/doi-mat-khau' : '/'
        return
      }
    } catch (e: any) {
      setError(e.message)
    }
    setBusy(false)
  }

  const field = 'w-full rounded-xl border border-white/10 bg-white/[0.06] py-3 pl-11 pr-11 text-[15px] text-white placeholder:text-white/35 outline-none transition focus:border-emerald-400/70 focus:bg-white/[0.09] focus:ring-4 focus:ring-emerald-400/15'

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#05201a] text-white">
      {/* ── Nền: chuyển màu + lưới mờ + đốm sáng trôi ── */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_18%_22%,rgba(16,185,129,0.30),transparent_55%),radial-gradient(ellipse_at_70%_85%,rgba(234,179,8,0.16),transparent_50%),radial-gradient(ellipse_at_92%_8%,rgba(45,212,191,0.20),transparent_40%),linear-gradient(135deg,#03140f_0%,#0a2f27_45%,#05201a_100%)]" />
      <div className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(rgba(255,255,255,.7)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.7)_1px,transparent_1px)] [background-size:46px_46px] [mask-image:radial-gradient(ellipse_at_30%_45%,black,transparent_72%)]" />
      <div className="login-orb pointer-events-none absolute -left-24 top-1/3 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl" />
      <div className="login-orb pointer-events-none absolute right-[8%] top-[6%] h-72 w-72 rounded-full bg-teal-400/15 blur-3xl" style={{ animationDelay: '-5s' }} />
      <div className="login-orb pointer-events-none absolute bottom-[-6rem] left-[45%] h-80 w-80 rounded-full bg-amber-400/10 blur-3xl" style={{ animationDelay: '-9s' }} />

      <div className="relative z-10 grid min-h-screen lg:grid-cols-[1.25fr_1fr]">
        {/* ── Bên trái: giới thiệu (màn hình lớn) ── */}
        <section className="hidden flex-col justify-between gap-6 px-10 py-9 lg:flex xl:px-14 xl:py-10">
          <Brand />

          <div className="max-w-[660px]">
            {/* Màn hình thấp (laptop 768px) thì ẩn hình minh họa để không phải cuộn */}
            <div className="hidden [@media(min-height:820px)]:block"><Illustration /></div>

            <span className="inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-300/10 px-3.5 py-1.5 text-[11px] font-bold tracking-[0.14em] text-amber-200">
              <Sparkles size={13} /> HỆ THỐNG QUẢN LÝ NỘI BỘ
            </span>

            <h1 className="mt-4 text-[38px] font-extrabold leading-[1.15] tracking-tight xl:text-[44px]">
              Hợp đồng, hồ sơ <span className="bg-gradient-to-r from-emerald-300 to-teal-200 bg-clip-text text-transparent">chính xác</span>
              <br />Chấm công <span className="bg-gradient-to-r from-amber-200 to-yellow-400 bg-clip-text text-transparent">nhanh gọn</span>
            </h1>
            <p className="mt-4 max-w-[580px] text-[15px] leading-relaxed text-emerald-50/70">
              Sinh mẫu 08A &amp; biên bản nghiệm thu, theo dõi hợp đồng – phụ lục – lũy kế, chấm công tự động từ dữ liệu call
              và nhận phản hồi của nhân viên qua email — minh bạch, tất cả ở một nơi.
            </p>

            <div className="mt-7 grid grid-cols-3 gap-3">
              {FEATURES.map(f => (
                <div key={f.title} className="group rounded-2xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-sm transition hover:-translate-y-0.5 hover:border-white/20 hover:bg-white/[0.08]">
                  <div className={`mb-3 grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br ${f.tone} text-[#052e24] shadow-lg shadow-black/20`}>
                    <f.icon size={18} strokeWidth={2.4} />
                  </div>
                  <p className="text-[14px] font-bold">{f.title}</p>
                  <p className="mt-0.5 text-[12px] leading-snug text-emerald-50/60">{f.sub}</p>
                </div>
              ))}
            </div>
          </div>

          <p className="flex items-center gap-2 text-[12px] text-emerald-50/45">
            <ShieldCheck size={14} /> © {new Date().getFullYear()} Văn phòng số · Dữ liệu lưu nội bộ, đường truyền mã hóa
          </p>
        </section>

        {/* ── Bên phải: khung đăng nhập ── */}
        <section className="relative flex items-center justify-center p-5 sm:p-8 lg:border-l lg:border-white/[0.06] lg:bg-gradient-to-r lg:from-black/10 lg:to-black/25 lg:p-10">
          <div className="w-full max-w-[430px]">
            <div className="mb-7 lg:hidden"><Brand /></div>

            {/* viền phát sáng chuyển màu */}
            <div className="relative rounded-[28px] bg-gradient-to-br from-emerald-300/50 via-white/10 to-amber-300/40 p-px shadow-[0_25px_70px_-15px_rgba(0,0,0,0.65)]">
              <form onSubmit={submit} className="relative rounded-[27px] bg-[#0b2a23]/85 p-7 backdrop-blur-xl sm:p-9">
                <Sparkles className="login-float absolute -right-3 -top-3 text-amber-200/80" size={26} />

                <div className="relative mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 shadow-lg shadow-emerald-500/40">
                  <span className="absolute inset-0 animate-ping rounded-2xl bg-emerald-400/25 [animation-duration:2.6s]" />
                  <Lock size={24} className="relative text-[#052e24]" strokeWidth={2.5} />
                </div>
                <h2 className="text-[26px] font-extrabold tracking-tight">{needsSetup ? 'Tạo tài khoản quản trị' : 'Đăng nhập hệ thống'}</h2>
                <p className="mt-1 text-sm text-emerald-50/60">{needsSetup ? 'Lần đầu sử dụng — tạo tài khoản admin' : 'Vui lòng đăng nhập để tiếp tục'}</p>

                {info && <div className="mt-5 rounded-xl border border-emerald-300/30 bg-emerald-400/10 px-3.5 py-2.5 text-sm text-emerald-100">{info}</div>}

                <label className="mt-6 block">
                  <span className="mb-1.5 block text-[13px] font-semibold text-emerald-50/80">Số điện thoại</span>
                  <span className="relative block">
                    <Phone size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-emerald-300/80" />
                    <input className={field} inputMode="numeric" autoComplete="username" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Nhập số điện thoại" required autoFocus />
                  </span>
                </label>

                {needsSetup ? (
                  <label className="mt-4 block">
                    <span className="mb-1.5 block text-[13px] font-semibold text-emerald-50/80">Họ tên</span>
                    <span className="relative block">
                      <UserRound size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-emerald-300/80" />
                      <input className={field} value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Quản trị viên" />
                    </span>
                  </label>
                ) : (
                  <label className="mt-4 block">
                    <span className="mb-1.5 block text-[13px] font-semibold text-emerald-50/80">Mật khẩu</span>
                    <span className="relative block">
                      <KeyRound size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-amber-200/90" />
                      <input className={field} type={showPw ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Nhập mật khẩu" required />
                      <button type="button" onClick={() => setShowPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-white/50 transition hover:bg-white/10 hover:text-white" title={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-label={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
                        {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </span>
                    <span className="mt-2 flex items-start justify-between gap-3 text-[12px]">
                      <span className="text-emerald-50/45">Lần đầu: dùng mật khẩu tạm admin gửi riêng, rồi đổi mật khẩu mới.</span>
                      <button type="button" onClick={() => setForgot(v => !v)} className="shrink-0 font-semibold text-amber-200 hover:text-amber-100 hover:underline">Quên mật khẩu?</button>
                    </span>
                    {forgot && <span className="mt-2 block rounded-xl border border-amber-300/25 bg-amber-300/10 px-3.5 py-2 text-[12.5px] text-amber-100">Liên hệ quản trị viên để được cấp lại mật khẩu tạm (vào trang Tài khoản → Đặt lại mật khẩu).</span>}
                  </label>
                )}

                {error && <div className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200" role="alert">{error}</div>}

                <button disabled={busy || needsSetup === null} className="group relative mt-6 flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300 py-3.5 text-[15px] font-extrabold text-[#052e24] shadow-lg shadow-emerald-500/25 transition hover:shadow-emerald-400/40 hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60">
                  <span className="login-shine pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/50 to-transparent" />
                  {busy ? <><Loader2 size={18} className="animate-spin" /> Đang xử lý…</>
                    : <>{needsSetup ? 'Tạo tài khoản admin' : 'Đăng nhập'} <ArrowRight size={18} className="transition group-hover:translate-x-1" /></>}
                </button>

                <div className="my-5 flex items-center gap-3 text-[11px] font-semibold tracking-[0.18em] text-white/30">
                  <span className="h-px flex-1 bg-white/10" /> HOẶC <span className="h-px flex-1 bg-white/10" />
                </div>
                <p className="text-center text-[13px] text-emerald-50/55">Chưa có tài khoản? <span className="font-semibold text-emerald-200">Liên hệ quản trị viên</span> để được cấp.</p>
              </form>
            </div>

            <p className="mt-5 flex items-center justify-center gap-1.5 text-[12px] text-emerald-50/45">
              <ShieldCheck size={14} className="text-emerald-300/70" /> Kết nối được mã hóa · Phiên đăng nhập tự hết hạn sau 12 giờ
            </p>
          </div>
        </section>
      </div>
    </div>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 shadow-lg shadow-emerald-500/30">
        <Building2 size={22} className="text-[#052e24]" strokeWidth={2.4} />
      </div>
      <div className="leading-tight">
        <p className="text-[15px] font-extrabold tracking-[0.12em]">VĂN PHÒNG SỐ</p>
        <p className="text-[12px] text-emerald-50/55">Hợp đồng · Hồ sơ · Chấm công</p>
      </div>
    </div>
  )
}

/** Hình minh họa: bảng biểu đồ kính mờ + các thẻ chức năng nổi (chỉ trang trí, không phải số liệu thật) */
function Illustration() {
  return (
    <div className="relative mb-7 h-[230px] max-w-[580px]">
      {/* bảng chính */}
      <div className="absolute left-[18%] top-[13%] w-[62%] rounded-2xl border border-white/10 bg-white/[0.06] p-4 pb-3 shadow-2xl shadow-black/30 backdrop-blur-md">
        <div className="mb-2 flex items-center justify-between text-[11px] text-emerald-50/60">
          <span className="font-semibold text-emerald-50/80">Tiến độ hợp đồng</span>
          <span className="rounded-md bg-emerald-400/15 px-1.5 py-0.5 font-bold text-emerald-300">▲ Lũy kế</span>
        </div>
        <svg viewBox="0 0 300 110" className="h-[110px] w-full">
          <defs>
            <linearGradient id="lg-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="lg-line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#5eead4" />
              <stop offset="100%" stopColor="#fcd34d" />
            </linearGradient>
          </defs>
          {[20, 50, 80].map(y => <line key={y} x1="0" x2="300" y1={y} y2={y} stroke="rgba(255,255,255,0.07)" />)}
          {[18, 58, 98, 138, 178, 218, 258].map((x, i) => <rect key={x} x={x} y={100 - (14 + i * 7)} width="14" height={14 + i * 7} rx="3" fill="rgba(255,255,255,0.06)" />)}
          <path d="M0 92 C 30 86, 45 70, 75 72 S 120 50, 150 54 S 200 30, 225 34 S 270 14, 300 10 L300 110 L0 110 Z" fill="url(#lg-area)" />
          <path className="login-draw" d="M0 92 C 30 86, 45 70, 75 72 S 120 50, 150 54 S 200 30, 225 34 S 270 14, 300 10" fill="none" stroke="url(#lg-line)" strokeWidth="3" strokeLinecap="round" />
          {[[75, 72], [150, 54], [225, 34], [300, 10]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="4" fill="#05201a" stroke="#fcd34d" strokeWidth="2" />)}
        </svg>
      </div>

      {/* thẻ nổi */}
      <Chip className="left-0 top-[4%]" icon={FileText} text="Sinh 08A / BBNT" tone="bg-sky-400/20 text-sky-200" delay="0s" />
      <Chip className="right-0 top-0" icon={CalendarCheck} text="Chấm công tự động" tone="bg-amber-300/20 text-amber-200" delay="-2s" />
      <Chip className="bottom-0 left-[2%]" icon={MailCheck} text="NV xác nhận qua email" tone="bg-emerald-400/20 text-emerald-200" delay="-4s" />
      <Chip className="bottom-[4%] right-0" icon={BadgeCheck} text="Phân quyền từng mục" tone="bg-teal-400/20 text-teal-200" delay="-1s" />
    </div>
  )
}

function Chip({ className, icon: Icon, text, tone, delay }: { className: string; icon: typeof FileText; text: string; tone: string; delay: string }) {
  return (
    <div className={`login-float absolute flex items-center gap-2 rounded-xl border border-white/10 bg-[#0b2a23]/80 px-3 py-2 text-[12px] font-semibold shadow-xl shadow-black/30 backdrop-blur-md ${className}`} style={{ animationDelay: delay }}>
      <span className={`grid h-6 w-6 place-items-center rounded-lg ${tone}`}><Icon size={14} /></span>
      {text}
    </div>
  )
}
