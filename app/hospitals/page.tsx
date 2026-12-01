'use client'
import { useState, useEffect, useCallback } from 'react'
import { Plus, Pencil, Eye, Building2, MapPin, Hash } from 'lucide-react'
import Link from 'next/link'

interface Year     { id: number; year: number }
interface Province { id: number; name: string; yearId: number; year: Year }
interface Hospital {
  id: number; name: string; shortName: string | null; address: string | null
  taxCode: string | null; representative: string | null; position: string | null
  provinceId: number; province: Province
  tenderPackages: Array<{ id: number; packageCode: string; packageName: string; _count: { contracts: number } }>
  _count: { saleBatches: number; snapshots: number }
}

const EMPTY_H = {
  name:'', shortName:'', address:'', taxCode:'', representative:'', position:'',
  bankAccount:'', bankName:'', phone:'', email:'', provinceId:'',
}

export default function HospitalsPage() {
  const [hospitals, setHospitals] = useState<Hospital[]>([])
  const [years,     setYears]     = useState<Year[]>([])
  const [provinces, setProvinces] = useState<Province[]>([])
  const [loading,   setLoading]   = useState(true)
  const [modal,     setModal]     = useState<'hospital'|'province'|'year'|null>(null)
  const [form,      setForm]      = useState({ ...EMPTY_H })
  const [editId,    setEditId]    = useState<number|null>(null)
  const [saving,    setSaving]    = useState(false)
  const [filterY,   setFilterY]   = useState('')
  const [filterP,   setFilterP]   = useState('')
  // Year/Province form
  const [yearForm,  setYearForm]  = useState('')
  const [provForm,  setProvForm]  = useState({ name:'', code:'', yearId:'' })

  const load = useCallback(async () => {
    setLoading(true)
    const q = new URLSearchParams()
    if (filterP) q.set('provinceId', filterP)
    if (filterY) q.set('yearId', filterY)
    const [hRes, yRes] = await Promise.all([
      fetch('/api/hospitals?' + q.toString()),
      fetch('/api/years'),
    ])
    setHospitals(await hRes.json())
    const ys = await yRes.json()
    setYears(ys)
    setLoading(false)
  }, [filterY, filterP])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!filterY) { setProvinces([]); return }
    fetch(`/api/provinces?yearId=${filterY}`).then(r => r.json()).then(setProvinces)
  }, [filterY])

  const openAdd  = () => { setForm({ ...EMPTY_H }); setEditId(null); setModal('hospital') }
  const openEdit = (h: Hospital) => {
    setForm({ name: h.name, shortName: h.shortName??'', address: h.address??'',
      taxCode: h.taxCode??'', representative: h.representative??'', position: h.position??'',
      bankAccount:'', bankName:'', phone:'', email:'', provinceId: String(h.provinceId) })
    setEditId(h.id); setModal('hospital')
  }

  const handleSave = async () => {
    setSaving(true)
    const url    = editId ? `/api/hospitals/${editId}` : '/api/hospitals'
    const method = editId ? 'PUT' : 'POST'
    await fetch(url, { method, headers:{'Content-Type':'application/json'}, body:JSON.stringify({ ...form, provinceId: Number(form.provinceId) }) })
    setSaving(false); setModal(null); load()
  }

  const saveYear = async () => {
    setSaving(true)
    await fetch('/api/years', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ year: Number(yearForm) }) })
    setSaving(false); setModal(null); load()
  }

  const saveProvince = async () => {
    setSaving(true)
    await fetch('/api/provinces', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ ...provForm, yearId: Number(provForm.yearId) }) })
    setSaving(false); setModal(null)
  }

  const F = (k: keyof typeof EMPTY_H, v: string) => setForm(p => ({ ...p, [k]: v }))

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Bệnh viện / Khách hàng</h1>
          <p className="text-slate-500 text-sm mt-1">{hospitals.length} bệnh viện</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary text-xs" onClick={() => setModal('year')}><Plus size={13}/>Thêm Năm</button>
          <button className="btn-secondary text-xs" onClick={() => setModal('province')}><Plus size={13}/>Thêm Tỉnh</button>
          <button className="btn-primary" onClick={openAdd}><Plus size={15}/>Thêm Bệnh viện</button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-5">
        <select className="input max-w-[160px]" value={filterY} onChange={e => { setFilterY(e.target.value); setFilterP('') }}>
          <option value="">-- Tất cả năm --</option>
          {years.map(y => <option key={y.id} value={y.id}>{y.year}</option>)}
        </select>
        <select className="input max-w-[200px]" value={filterP} onChange={e => setFilterP(e.target.value)} disabled={!filterY}>
          <option value="">-- Tất cả tỉnh --</option>
          {provinces.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="flex justify-center py-16 text-slate-400">Đang tải...</div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {hospitals.map(h => (
            <div key={h.id} className="card hover:shadow-md transition-shadow">
              <div className="flex items-start gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl bg-violet-100 flex items-center justify-center flex-shrink-0">
                  <Building2 size={18} className="text-violet-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{h.name}</p>
                  {h.shortName && (
                    <span className="inline-flex items-center gap-1 text-xs font-mono bg-slate-100 text-slate-500 px-2 py-0.5 rounded mt-0.5">
                      <Hash size={10}/>{h.shortName}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 text-xs text-slate-500 mb-3">
                {h.address && (
                  <div className="flex items-center gap-1.5"><MapPin size={11}/>{h.address}</div>
                )}
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-300">|</span>
                  {h.province?.year?.year} · {h.province?.name}
                </div>
              </div>

              {/* Stats */}
              <div className="flex items-center gap-3 mb-3 pt-2 border-t border-slate-50">
                <div className="text-center">
                  <p className="font-bold text-slate-800">{h.tenderPackages.length}</p>
                  <p className="text-xs text-slate-400">Gói thầu</p>
                </div>
                <div className="text-center">
                  <p className="font-bold text-slate-800">{h._count.saleBatches}</p>
                  <p className="text-xs text-slate-400">Đợt Sale</p>
                </div>
                <div className="text-center">
                  <p className="font-bold text-blue-600">{h._count.snapshots}</p>
                  <p className="text-xs text-slate-400">Biểu mẫu</p>
                </div>
              </div>

              {/* Tender packages */}
              {h.tenderPackages.length > 0 && (
                <div className="space-y-1 mb-3">
                  {h.tenderPackages.slice(0,3).map(tp => (
                    <div key={tp.id} className="flex items-center gap-2 text-xs">
                      <span className="badge-blue">{tp.packageCode}</span>
                      <span className="text-slate-500 truncate">{tp.packageName}</span>
                      <span className="ml-auto text-slate-300">{tp._count.contracts} HĐ</span>
                    </div>
                  ))}
                  {h.tenderPackages.length > 3 && (
                    <p className="text-xs text-slate-400">+{h.tenderPackages.length - 3} gói khác</p>
                  )}
                </div>
              )}

              <div className="flex gap-2 pt-2 border-t border-slate-50">
                <Link href={`/hospitals/${h.id}`} className="btn-secondary text-xs flex-1 justify-center">
                  <Eye size={13}/>Chi tiết
                </Link>
                <button onClick={() => openEdit(h)} className="btn-secondary text-xs px-3">
                  <Pencil size={13}/>
                </button>
              </div>
            </div>
          ))}
          {hospitals.length === 0 && (
            <div className="col-span-3 text-center py-16 text-slate-400">
              Chưa có bệnh viện nào. Nhấn &quot;Thêm Bệnh viện&quot; để bắt đầu.
            </div>
          )}
        </div>
      )}

      {/* Modal: Hospital */}
      {modal === 'hospital' && (
        <ModalWrap title={editId ? 'Chỉnh sửa Bệnh viện' : 'Thêm Bệnh viện mới'} onClose={() => setModal(null)}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="label">Tên bệnh viện *</label>
              <input className="input" value={form.name} onChange={e => F('name', e.target.value)} placeholder="BV Bạch Mai" />
            </div>
            <div>
              <label className="label">Tên viết tắt (mã thư mục)</label>
              <input className="input" value={form.shortName} onChange={e => F('shortName', e.target.value)} placeholder="BM" />
            </div>
            <div>
              <label className="label">Mã số thuế</label>
              <input className="input" value={form.taxCode} onChange={e => F('taxCode', e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="label">Địa chỉ</label>
              <input className="input" value={form.address} onChange={e => F('address', e.target.value)} />
            </div>
            <div>
              <label className="label">Người đại diện bên mua</label>
              <input className="input" value={form.representative} onChange={e => F('representative', e.target.value)} />
            </div>
            <div>
              <label className="label">Chức vụ</label>
              <input className="input" value={form.position} onChange={e => F('position', e.target.value)} />
            </div>
            <div>
              <label className="label">Số tài khoản</label>
              <input className="input" value={form.bankAccount} onChange={e => F('bankAccount', e.target.value)} />
            </div>
            <div>
              <label className="label">Ngân hàng</label>
              <input className="input" value={form.bankName} onChange={e => F('bankName', e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="label">Thuộc Tỉnh/Năm *</label>
              <select className="input" value={form.provinceId} onChange={e => F('provinceId', e.target.value)}>
                <option value="">-- Chọn tỉnh/năm --</option>
                {years.map(y => (
                  <optgroup key={y.id} label={`Năm ${y.year}`}>
                    {provinces.filter(p => p.yearId === y.id).map(p => (
                      <option key={p.id} value={p.id}>{p.name} ({y.year})</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-5 pt-4 border-t border-slate-100">
            <button className="btn-secondary" onClick={() => setModal(null)}>Hủy</button>
            <button className="btn-primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Đang lưu...' : editId ? 'Lưu thay đổi' : 'Thêm bệnh viện'}
            </button>
          </div>
        </ModalWrap>
      )}

      {/* Modal: Year */}
      {modal === 'year' && (
        <ModalWrap title="Thêm Năm" onClose={() => setModal(null)}>
          <label className="label">Năm *</label>
          <input className="input" type="number" placeholder="2026" value={yearForm}
            onChange={e => setYearForm(e.target.value)} />
          <div className="flex justify-end gap-2 mt-4">
            <button className="btn-secondary" onClick={() => setModal(null)}>Hủy</button>
            <button className="btn-primary" onClick={saveYear} disabled={saving}>Thêm</button>
          </div>
        </ModalWrap>
      )}

      {/* Modal: Province */}
      {modal === 'province' && (
        <ModalWrap title="Thêm Tỉnh/Thành phố" onClose={() => setModal(null)}>
          <div className="space-y-3">
            <div>
              <label className="label">Năm *</label>
              <select className="input" value={provForm.yearId}
                onChange={e => setProvForm(p => ({ ...p, yearId: e.target.value }))}>
                <option value="">-- Chọn năm --</option>
                {years.map(y => <option key={y.id} value={y.id}>{y.year}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Tên tỉnh/thành *</label>
              <input className="input" placeholder="Hà Nội" value={provForm.name}
                onChange={e => setProvForm(p => ({ ...p, name: e.target.value }))} />
            </div>
            <div>
              <label className="label">Mã (tùy chọn)</label>
              <input className="input" placeholder="HN" value={provForm.code}
                onChange={e => setProvForm(p => ({ ...p, code: e.target.value }))} />
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button className="btn-secondary" onClick={() => setModal(null)}>Hủy</button>
            <button className="btn-primary" onClick={saveProvince} disabled={saving}>Thêm</button>
          </div>
        </ModalWrap>
      )}
    </div>
  )
}

function ModalWrap({ title, onClose, children }: { title:string; onClose:()=>void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose}/>
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-xl p-6">
        <h2 className="font-bold text-lg mb-4">{title}</h2>
        {children}
      </div>
    </div>
  )
}
