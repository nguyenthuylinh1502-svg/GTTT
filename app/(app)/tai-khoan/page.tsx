'use client'
import { useState } from 'react'
import { Plus, RotateCcw, Trash2, Lock, Unlock, Pencil } from 'lucide-react'
import { api, useApi, Alert, RefreshButton, Field, Modal, PageHeader } from '@/components/ui'
import { MODULES, type ModuleKey, type PermissionMap } from '@/lib/permissions'

type U = { id: number; phone: string; fullName: string | null; isAdmin: boolean; isActive: boolean; mustChangePw: boolean; permissions: PermissionMap }

function PermEditor({ value, onChange }: { value: PermissionMap; onChange: (v: PermissionMap) => void }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-slate-500">
          <th className="py-1">Chức năng</th>
          <th className="text-center">Không</th>
          <th className="text-center">Chỉ xem</th>
          <th className="text-center">Xem & sửa</th>
        </tr>
      </thead>
      <tbody>
        {(Object.keys(MODULES) as ModuleKey[]).map(k => (
          <tr key={k} className="border-t">
            <td className="py-1.5">{MODULES[k]}</td>
            {(['', 'view', 'edit'] as const).map(lv => (
              <td key={lv} className="text-center">
                <input
                  type="radio"
                  name={'perm-' + k}
                  checked={(value[k] ?? '') === lv}
                  onChange={() => {
                    const next = { ...value }
                    if (lv) next[k] = lv
                    else delete next[k]
                    onChange(next)
                  }}
                />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function UsersPage() {
  const { data: users, reload, loading, error: loadErr } = useApi<U[]>('/api/users', [])
  const [edit, setEdit] = useState<Partial<U> | null>(null)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  async function save() {
    setError('')
    try {
      if (edit!.id) await api(`/api/users/${edit!.id}`, { method: 'PATCH', body: { fullName: edit!.fullName, isAdmin: edit!.isAdmin, permissions: edit!.permissions } })
      else await api('/api/users', { body: edit })
      setMsg(edit!.id ? 'Đã lưu.' : `Đã tạo tài khoản ${edit!.phone}. Mật khẩu ban đầu = số điện thoại.`)
      setEdit(null)
      reload()
    } catch (e: any) {
      setError(e.message)
    }
  }
  async function act(u: U, body: any, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return
    setMsg('')
    try {
      if (body === 'delete') await api(`/api/users/${u.id}`, { method: 'DELETE' })
      else await api(`/api/users/${u.id}`, { method: 'PATCH', body })
      reload()
    } catch (e: any) {
      alert(e.message)
    }
  }

  return (
    <div className="p-6">
      <PageHeader title="Tài khoản & Phân quyền" desc="Tên đăng nhập là số điện thoại; mật khẩu ban đầu cũng là số điện thoại. Mỗi người tự đổi mật khẩu sau khi đăng nhập. Hệ thống luôn giữ ít nhất 1 admin.">
        <RefreshButton onClick={reload} loading={loading} />
        <button className="btn-primary" onClick={() => { setError(''); setEdit({ phone: '', fullName: '', isAdmin: false, permissions: {} }) }}>
          <Plus size={16} /> Thêm tài khoản
        </button>
      </PageHeader>
      <Alert>{loadErr}</Alert>
      {msg && <div className="mb-3"><Alert kind="ok">{msg}</Alert></div>}
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr><th className="p-3">Số điện thoại</th><th>Họ tên</th><th>Vai trò / Quyền</th><th>Trạng thái</th><th className="text-right p-3">Thao tác</th></tr>
          </thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} className="border-t">
                <td className="p-3 font-mono">{u.phone}</td>
                <td>{u.fullName}</td>
                <td className="text-xs">
                  {u.isAdmin ? <span className="badge-blue">Admin — mọi quyền</span> : (Object.keys(u.permissions) as ModuleKey[]).map(k => (
                    <span key={k} className={(u.permissions[k] === 'edit' ? 'badge-green' : 'badge-slate') + ' mr-1 mb-1'}>{MODULES[k]}{u.permissions[k] === 'view' ? ' (xem)' : ''}</span>
                  ))}
                  {!u.isAdmin && !Object.keys(u.permissions).length && <span className="text-slate-400">Chưa có quyền</span>}
                </td>
                <td className="text-xs">
                  {u.isActive ? <span className="badge-green">Hoạt động</span> : <span className="badge-red">Đã khóa</span>}{' '}
                  {u.mustChangePw && <span className="badge-amber">MK mặc định</span>}
                </td>
                <td className="p-3 text-right whitespace-nowrap space-x-1">
                  <button className="btn-secondary !px-2 !py-1" title="Sửa quyền" onClick={() => { setError(''); setEdit(u) }}><Pencil size={14} /></button>
                  <button className="btn-secondary !px-2 !py-1" title="Đặt lại mật khẩu = số điện thoại" onClick={() => act(u, { resetPassword: true }, `Đặt lại mật khẩu của ${u.phone} về số điện thoại?`)}><RotateCcw size={14} /></button>
                  <button className="btn-secondary !px-2 !py-1" title={u.isActive ? 'Khóa' : 'Mở khóa'} onClick={() => act(u, { isActive: !u.isActive })}>{u.isActive ? <Lock size={14} /> : <Unlock size={14} />}</button>
                  <button className="btn-danger !px-2 !py-1" title="Xóa" onClick={() => act(u, 'delete', `Xóa tài khoản ${u.phone}?`)}><Trash2 size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {edit && (
        <Modal title={edit.id ? `Sửa tài khoản ${edit.phone}` : 'Thêm tài khoản'} onClose={() => setEdit(null)}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Số điện thoại (tên đăng nhập)">
                <input className="input" value={edit.phone ?? ''} disabled={!!edit.id} onChange={e => setEdit({ ...edit, phone: e.target.value })} placeholder="09xxxxxxxx" />
              </Field>
              <Field label="Họ tên"><input className="input" value={edit.fullName ?? ''} onChange={e => setEdit({ ...edit, fullName: e.target.value })} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!edit.isAdmin} onChange={e => setEdit({ ...edit, isAdmin: e.target.checked })} />
              Là admin (mọi quyền, được quản lý tài khoản)
            </label>
            {!edit.isAdmin && <PermEditor value={edit.permissions ?? {}} onChange={permissions => setEdit({ ...edit, permissions })} />}
            <Alert>{error}</Alert>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setEdit(null)}>Hủy</button>
              <button className="btn-primary" onClick={save}>Lưu</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
