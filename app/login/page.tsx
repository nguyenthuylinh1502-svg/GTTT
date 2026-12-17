'use client'
import { useEffect, useState } from 'react'
import { FileStack } from 'lucide-react'
import { api, Alert } from '@/components/ui'

export default function LoginPage() {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null)
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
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
      }
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand flex items-center justify-center">
            <FileStack size={20} className="text-white" />
          </div>
          <div>
            <h1 className="font-bold">Hợp đồng & Biểu mẫu</h1>
            <p className="text-xs text-slate-500">{needsSetup ? 'Lần đầu sử dụng — tạo tài khoản admin' : 'Đăng nhập'}</p>
          </div>
        </div>
        {info && <Alert kind="ok">{info}</Alert>}
        <label className="block">
          <span className="label">Số điện thoại</span>
          <input className="input" inputMode="numeric" autoComplete="username" value={phone} onChange={e => setPhone(e.target.value)} placeholder="09xxxxxxxx" required autoFocus />
        </label>
        {needsSetup ? (
          <label className="block">
            <span className="label">Họ tên</span>
            <input className="input" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Quản trị viên" />
          </label>
        ) : (
          <label className="block">
            <span className="label">Mật khẩu</span>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
            <span className="block text-xs text-slate-400 mt-1">Lần đầu đăng nhập: dùng mật khẩu tạm admin gửi riêng cho bạn, rồi đổi mật khẩu mới.</span>
          </label>
        )}
        <Alert>{error}</Alert>
        <button className="btn-primary w-full justify-center" disabled={busy || needsSetup === null}>
          {needsSetup ? 'Tạo tài khoản admin' : 'Đăng nhập'}
        </button>
      </form>
    </div>
  )
}
