'use client'
import { useState } from 'react'
import { api, Alert, Field, PageHeader } from '@/components/ui'

export default function ChangePasswordPage() {
  const [f, setF] = useState({ oldPassword: '', newPassword: '', confirm: '' })
  const [error, setError] = useState('')
  const [ok, setOk] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (f.newPassword !== f.confirm) return setError('Hai lần nhập mật khẩu mới không giống nhau')
    try {
      await api('/api/auth/change-password', { body: f })
      setOk(true)
      setF({ oldPassword: '', newPassword: '', confirm: '' })
      setTimeout(() => (window.location.href = '/'), 1200)
    } catch (e: any) {
      setError(e.message)
    }
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  return (
    <div className="max-w-md">
      <PageHeader title="Đổi mật khẩu" desc="Mật khẩu mới tối thiểu 8 ký tự, khác mật khẩu hiện tại và không trùng số điện thoại. Nên trộn chữ và số." />
      <form onSubmit={submit} className="card space-y-4">
        <Field label="Mật khẩu hiện tại"><input className="input" type="password" value={f.oldPassword} onChange={set('oldPassword')} required autoComplete="current-password" /></Field>
        <Field label="Mật khẩu mới"><input className="input" type="password" value={f.newPassword} onChange={set('newPassword')} required minLength={8} autoComplete="new-password" /></Field>
        <Field label="Nhập lại mật khẩu mới"><input className="input" type="password" value={f.confirm} onChange={set('confirm')} required autoComplete="new-password" /></Field>
        <Alert>{error}</Alert>
        {ok && <Alert kind="ok">Đã đổi mật khẩu. Các thiết bị khác đang đăng nhập bằng tài khoản này sẽ bị đăng xuất.</Alert>}
        <button className="btn-primary">Lưu mật khẩu mới</button>
      </form>
    </div>
  )
}
