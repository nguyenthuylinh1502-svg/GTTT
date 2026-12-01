'use client'
// app/contracts/page.tsx — Quản lý Hợp đồng & Phụ lục
import { useState, useEffect, useCallback } from 'react'
import { Plus, FileText, FileStack, ChevronDown, ChevronRight, Pencil, Shield } from 'lucide-react'

interface Hospital      { id: number; name: string }
interface TenderPackage { id: number; packageCode: string; packageName: string; hospitalId: number }
interface Appendix {
  id: number; contractId: number; appendixNumber: string; signingDate: string
  valueChanged: boolean; adjustedValue: number | null; contentSummary: string | null
}
interface Contract {
  id: number; contractNumber: string; signingDate: string; totalValue: number
  sellerName: string; buyerName: string; status?: string
  tenderPackageId: number
  tenderPackage: { packageCode: string; packageName: string; hospital: { name: string } }
  appendices: Appendix[]
}

const FMT  = (n: number) => new Intl.NumberFormat('vi-VN').format(n)
const FMTD = (s: string) => new Date(s).toLocaleDateString('vi-VN')

const EMPTY_C = {
  tenderPackageId:'', contractNumber:'', signingDate:'', effectiveDate:'', expiryDate:'',
  totalValue:'', sellerName:'', sellerTaxCode:'', sellerAddress:'', sellerRepresentative:'', sellerPosition:'',
  sellerBankAccount:'', sellerBankName:'', buyerName:'', buyerTaxCode:'', buyerAddress:'',
  buyerRepresentative:'', buyerPosition:'', buyerBankAccount:'', buyerBankName:'', notes:'',
}

const EMPTY_A = {
  contractId:'', appendixNumber:'', signingDate:'', valueChanged: false,
  adjustedValue:'', buyerAddressNew:'', buyerBankAccountNew:'', buyerBankNameNew:'',
  buyerRepNew:'', buyerRepPositionNew:'', contentSummary:'',
}

export default function ContractsPage() {
  const [contracts,  setContracts]  = useState<Contract[]>([])
  const [hospitals,  setHospitals]  = useState<Hospital[]>([])
  const [tpList,     setTpList]     = useState<TenderPackage[]>([])
  const [loading,    setLoading]    = useState(true)
  const [modal,      setModal]      = useState<'contract'|'appendix'|null>(null)
  const [formC,      setFormC]      = useState({ ...EMPTY_C })
  const [formA,      setFormA]      = useState({ ...EMPTY_A })
  const [editId,     setEditId]     = useState<number|null>(null)
  const [expanded,   setExpanded]   = useState<Set<number>>(new Set())
  const [saving,     setSaving]     = useState(false)
  const [filterH,    setFilterH]    = useState('')
  const [filterTP,   setFilterTP]   = useState('')
  const [filteredTP, setFilteredTP] = useState<TenderPackage[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    const q = new URLSearchParams()
    if (filterTP) q.set('tenderPackageId', filterTP)
    const res = await fetch('/api/contracts?' + q.toString())
    const data = await res.json()
    setContracts(data)
    setLoading(false)
  }, [filterTP])

  useEffect(() => {
    fetch('/api/hospitals').then(r => r.json()).then(setHospitals)
    fetch('/api/tender-packages').then(r => r.json()).then(setTpList)
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    setFilteredTP(filterH ? tpList.filter(tp => tp.hospitalId === Number(filterH)) : tpList)
  }, [filterH, tpList])

  const toggleExpand = (id: number) => setExpanded(prev => {
    const s = new Set(prev)
    s.has(id) ? s.delete(id) : s.add(id)
    return s
  })

  const handleSaveContract = async () => {
    setSaving(true)
    const url    = editId ? `/api/contracts/${editId}` : '/api/contracts'
    const method = editId ? 'PUT' : 'POST'
    const body   = { ...formC, tenderPackageId: Number(formC.tenderPackageId), totalValue: Number(formC.totalValue) }
    await fetch(url, { method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) })
    setSaving(false); setModal(null); load()
  }

  const handleSaveAppendix = async () => {
    setSaving(true)
    await fetch('/api/appendices', {
      method: 'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({
        ...formA,
        contractId:    Number(formA.contractId),
        adjustedValue: formA.adjustedValue ? Number(formA.adjustedValue) : null,
      }),
    })
    setSaving(false); setModal(null); load()
  }

  const openAddContract  = () => { setFormC({ ...EMPTY_C }); setEditId(null); setModal('contract') }
  const openAddAppendix  = (contractId: number) => {
    setFormA({ ...EMPTY_A, contractId: String(contractId) }); setModal('appendix')
  }

  const FC = (k: keyof typeof EMPTY_C, v: string) => setFormC(p => ({ ...p, [k]: v }))
  const FA = (k: keyof typeof EMPTY_A, v: any)    => setFormA(p => ({ ...p, [k]: v }))

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Hợp đồng & Phụ lục</h1>
          <p className="text-sm text-slate-500 mt-1">Kho lưu trữ gốc bền vững — lưu vết vĩnh viễn</p>
        </div>
        <button className="btn-primary" onClick={openAddContract}>
          <Plus size={15}/>Nhập hợp đồng
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-5">
        <select className="input max-w-[180px]" value={filterH} onChange={e => { setFilterH(e.target.value); setFilterTP('') }}>
          <option value="">-- Tất cả BV --</option>
          {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <select className="input max-w-[220px]" value={filterTP} onChange={e => setFilterTP(e.target.value)} disabled={!filterH}>
          <option value="">-- Tất cả gói thầu --</option>
          {filteredTP.map(tp => <option key={tp.id} value={tp.id}>{tp.packageCode} – {tp.packageName.substring(0,30)}</option>)}
        </select>
      </div>

      {/* Contract list */}
      {loading ? (
        <div className="flex justify-center py-16 text-slate-400">Đang tải...</div>
      ) : (
        <div className="space-y-3">
          {contracts.length === 0 && (
            <div className="card text-center py-12 text-slate-400">Chưa có hợp đồng nào</div>
          )}
          {contracts.map(c => {
            const isOpen = expanded.has(c.id)
            return (
              <div key={c.id} className="card p-0 overflow-hidden">
                {/* Header */}
                <div className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50/50 cursor-pointer"
                  onClick={() => toggleExpand(c.id)}>
                  <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center flex-shrink-0">
                    <FileText size={16} className="text-blue-600"/>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-slate-900">{c.contractNumber}</span>
                      <span className="badge-blue text-xs">{c.tenderPackage.packageCode}</span>
                      <span className="text-xs text-slate-400">{c.tenderPackage.hospital.name}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Ký: {FMTD(c.signingDate)} ·
                      Giá trị: <strong className="text-slate-700">{FMT(c.totalValue)}đ</strong> ·
                      Bên mua: {c.buyerName}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <span className="badge-slate">{c.appendices.length} PL</span>
                    <button onClick={e => { e.stopPropagation(); openAddAppendix(c.id) }}
                      className="btn-secondary text-xs">
                      <Plus size={12}/>Thêm PL
                    </button>
                    {isOpen ? <ChevronDown size={16} className="text-slate-400"/> : <ChevronRight size={16} className="text-slate-400"/>}
                  </div>
                </div>

                {/* Expanded: Appendices */}
                {isOpen && (
                  <div className="border-t border-slate-100 px-5 py-3 bg-slate-50/50">
                    {/* Contract details */}
                    <div className="grid grid-cols-3 gap-4 text-xs text-slate-600 mb-3 pb-3 border-b border-slate-100">
                      <div><span className="text-slate-400">Bên bán:</span> {c.sellerName}</div>
                      <div><span className="text-slate-400">Bên mua:</span> {c.buyerName}</div>
                      <div><span className="text-slate-400">Giá trị:</span> <strong>{FMT(c.totalValue)}đ</strong></div>
                    </div>

                    {/* Appendices */}
                    <p className="text-xs font-semibold text-slate-500 mb-2">Danh sách phụ lục ({c.appendices.length})</p>
                    {c.appendices.length === 0
                      ? <p className="text-xs text-slate-400 italic">Chưa có phụ lục nào</p>
                      : (
                        <div className="space-y-2">
                          {c.appendices.map(a => (
                            <div key={a.id} className="flex items-start gap-3 bg-white rounded-xl px-4 py-3 text-xs border border-slate-100">
                              <FileStack size={13} className="text-amber-500 flex-shrink-0 mt-0.5"/>
                              <div className="flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-slate-800">{a.appendixNumber}</span>
                                  {a.valueChanged && a.adjustedValue && (
                                    <span className="badge-amber">
                                      GT mới: {FMT(a.adjustedValue)}đ
                                    </span>
                                  )}
                                  {!a.valueChanged && (
                                    <span className="badge-slate">Không đổi GT</span>
                                  )}
                                </div>
                                <p className="text-slate-400 mt-0.5">
                                  Ký: {FMTD(a.signingDate)}
                                  {a.contentSummary && ` · ${a.contentSummary}`}
                                </p>
                              </div>
                              <Shield size={12} className="text-green-400" title="Lưu vết bền vững"/>
                            </div>
                          ))}
                        </div>
                      )
                    }
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Modal: Contract form */}
      {modal === 'contract' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setModal(null)}/>
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100">
              <h2 className="font-bold text-lg">Nhập Hợp đồng mới</h2>
              <p className="text-xs text-slate-400 mt-0.5">Thông tin sẽ được lưu vết vĩnh viễn</p>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Gói thầu *</label>
                  <select className="input" value={formC.tenderPackageId} onChange={e => FC('tenderPackageId', e.target.value)}>
                    <option value="">-- Chọn gói thầu --</option>
                    {tpList.map(tp => <option key={tp.id} value={tp.id}>{tp.packageCode} – {tp.packageName}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Số hợp đồng *</label>
                  <input className="input" value={formC.contractNumber} onChange={e => FC('contractNumber', e.target.value)} placeholder="HĐ-01/2026/BM"/>
                </div>
                <div>
                  <label className="label">Ngày ký *</label>
                  <input className="input" type="date" value={formC.signingDate} onChange={e => FC('signingDate', e.target.value)}/>
                </div>
                <div>
                  <label className="label">Giá trị hợp đồng (VNĐ) *</label>
                  <input className="input" type="number" value={formC.totalValue} onChange={e => FC('totalValue', e.target.value)} placeholder="1500000000"/>
                </div>
              </div>

              {/* Seller */}
              <div className="bg-blue-50 rounded-xl p-4 space-y-3">
                <p className="text-xs font-bold text-blue-700 uppercase">Bên Bán (công ty mình)</p>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="label">Tên đơn vị *</label><input className="input" value={formC.sellerName} onChange={e => FC('sellerName', e.target.value)}/></div>
                  <div><label className="label">Mã số thuế</label><input className="input" value={formC.sellerTaxCode} onChange={e => FC('sellerTaxCode', e.target.value)}/></div>
                  <div><label className="label">Địa chỉ</label><input className="input" value={formC.sellerAddress} onChange={e => FC('sellerAddress', e.target.value)}/></div>
                  <div><label className="label">Người đại diện</label><input className="input" value={formC.sellerRepresentative} onChange={e => FC('sellerRepresentative', e.target.value)}/></div>
                  <div><label className="label">Chức vụ</label><input className="input" value={formC.sellerPosition} onChange={e => FC('sellerPosition', e.target.value)}/></div>
                  <div><label className="label">Số TK ngân hàng</label><input className="input" value={formC.sellerBankAccount} onChange={e => FC('sellerBankAccount', e.target.value)}/></div>
                  <div><label className="label">Ngân hàng</label><input className="input" value={formC.sellerBankName} onChange={e => FC('sellerBankName', e.target.value)}/></div>
                </div>
              </div>

              {/* Buyer */}
              <div className="bg-green-50 rounded-xl p-4 space-y-3">
                <p className="text-xs font-bold text-green-700 uppercase">Bên Mua (bệnh viện)</p>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="label">Tên đơn vị *</label><input className="input" value={formC.buyerName} onChange={e => FC('buyerName', e.target.value)}/></div>
                  <div><label className="label">Mã số thuế</label><input className="input" value={formC.buyerTaxCode} onChange={e => FC('buyerTaxCode', e.target.value)}/></div>
                  <div><label className="label">Địa chỉ</label><input className="input" value={formC.buyerAddress} onChange={e => FC('buyerAddress', e.target.value)}/></div>
                  <div><label className="label">Người đại diện</label><input className="input" value={formC.buyerRepresentative} onChange={e => FC('buyerRepresentative', e.target.value)}/></div>
                  <div><label className="label">Chức vụ</label><input className="input" value={formC.buyerPosition} onChange={e => FC('buyerPosition', e.target.value)}/></div>
                  <div><label className="label">Số TK ngân hàng</label><input className="input" value={formC.buyerBankAccount} onChange={e => FC('buyerBankAccount', e.target.value)}/></div>
                  <div><label className="label">Ngân hàng</label><input className="input" value={formC.buyerBankName} onChange={e => FC('buyerBankName', e.target.value)}/></div>
                </div>
              </div>

              <div>
                <label className="label">Ghi chú</label>
                <textarea className="input min-h-[60px]" value={formC.notes} onChange={e => FC('notes', e.target.value)}/>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setModal(null)}>Hủy</button>
              <button className="btn-primary" onClick={handleSaveContract} disabled={saving}>
                {saving ? 'Đang lưu...' : 'Lưu hợp đồng'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Appendix form */}
      {modal === 'appendix' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setModal(null)}/>
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-xl p-6">
            <h2 className="font-bold text-lg mb-4">Thêm Phụ lục hợp đồng</h2>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Số phụ lục *</label>
                  <input className="input" value={formA.appendixNumber} onChange={e => FA('appendixNumber', e.target.value)} placeholder="PL01/HĐ-01/2026"/>
                </div>
                <div>
                  <label className="label">Ngày ký *</label>
                  <input className="input" type="date" value={formA.signingDate} onChange={e => FA('signingDate', e.target.value)}/>
                </div>
              </div>
              <div>
                <label className="label">Nội dung tóm tắt</label>
                <input className="input" value={formA.contentSummary} onChange={e => FA('contentSummary', e.target.value)} placeholder="Điều chỉnh giá trị, bổ sung danh mục..."/>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="valChanged" checked={formA.valueChanged}
                  onChange={e => FA('valueChanged', e.target.checked)}/>
                <label htmlFor="valChanged" className="text-sm">Có thay đổi giá trị hợp đồng?</label>
              </div>
              {formA.valueChanged && (
                <div>
                  <label className="label">Giá trị sau điều chỉnh (VNĐ)</label>
                  <input className="input" type="number" value={formA.adjustedValue} onChange={e => FA('adjustedValue', e.target.value)}/>
                </div>
              )}
              <div className="bg-amber-50 rounded-xl p-3 space-y-2">
                <p className="text-xs font-semibold text-amber-700">Thông tin cập nhật bên mua (nếu có thay đổi)</p>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="label">Địa chỉ mới</label><input className="input text-xs" value={formA.buyerAddressNew} onChange={e => FA('buyerAddressNew', e.target.value)}/></div>
                  <div><label className="label">Số TK mới</label><input className="input text-xs" value={formA.buyerBankAccountNew} onChange={e => FA('buyerBankAccountNew', e.target.value)}/></div>
                  <div><label className="label">Ngân hàng mới</label><input className="input text-xs" value={formA.buyerBankNameNew} onChange={e => FA('buyerBankNameNew', e.target.value)}/></div>
                  <div><label className="label">Người đại diện mới</label><input className="input text-xs" value={formA.buyerRepNew} onChange={e => FA('buyerRepNew', e.target.value)}/></div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5 pt-4 border-t border-slate-100">
              <button className="btn-secondary" onClick={() => setModal(null)}>Hủy</button>
              <button className="btn-primary" onClick={handleSaveAppendix} disabled={saving}>
                {saving ? 'Đang lưu...' : 'Thêm phụ lục'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
