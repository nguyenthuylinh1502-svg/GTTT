'use client'
// app/sale-batches/page.tsx
import { useState, useEffect, useCallback, useRef } from 'react'
import {
  Plus, Upload, Trash2, TrendingUp, AlertTriangle,
  CheckCircle2, FileSpreadsheet, Loader2, ChevronDown,
} from 'lucide-react'
import * as XLSX from 'xlsx'

interface Hospital      { id: number; name: string; shortName: string | null }
interface TenderPackage { id: number; packageCode: string; packageName: string }
interface SaleBatch {
  id: number; batchMonth: number; batchYear: number
  invoiceNumber: string | null; totalAmount: number | null
  isFileDeleted: boolean; deletedAt: string | null; status: string
  hospital: { id: number; name: string }
  tenderPackage: { id: number; packageCode: string } | null
  _count: { items: number; snapshots: number }
}

interface ParsedRow {
  itemCode?: string; itemName: string; specification?: string; unit?: string
  quantity: number; unitPrice: number; amount: number
  vatRate?: number; vatAmount?: number; totalWithVat?: number
  pageGroup?: number
}

const MONTH_OPTS = Array.from({length:12},(_,i)=>i+1)
const YEAR_OPTS  = [2024,2025,2026,2027]

export default function SaleBatchesPage() {
  const [batches,   setBatches]   = useState<SaleBatch[]>([])
  const [hospitals, setHospitals] = useState<Hospital[]>([])
  const [tpList,    setTpList]    = useState<TenderPackage[]>([])
  const [loading,   setLoading]   = useState(true)
  const [modal,     setModal]     = useState(false)
  const [filterH,   setFilterH]   = useState('')
  const fileRef                   = useRef<HTMLInputElement>(null)
  const [saving,    setSaving]    = useState(false)
  const [parseErr,  setParseErr]  = useState('')
  const [parsedRows,setParsed]    = useState<ParsedRow[]>([])

  // Form state
  const [form, setForm] = useState({
    hospitalId: '', tenderPackageId: '', batchMonth: String(new Date().getMonth()+1),
    batchYear: String(new Date().getFullYear()), invoiceNumber: '', invoiceDate: '',
    batchDate: '', totalAmount: '', status: 'PENDING',
  })

  const load = useCallback(async () => {
    setLoading(true)
    const q   = filterH ? `?hospitalId=${filterH}` : ''
    const res = await fetch(`/api/sale-batches${q}`)
    setBatches(await res.json())
    setLoading(false)
  }, [filterH])

  useEffect(() => {
    fetch('/api/hospitals').then(r => r.json()).then(setHospitals)
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!form.hospitalId) { setTpList([]); return }
    fetch(`/api/tender-packages?hospitalId=${form.hospitalId}`)
      .then(r => r.json()).then(setTpList)
  }, [form.hospitalId])

  // ── Parse Excel/CSV ────────────────────────────────────────────────────────
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setParseErr('')
    try {
      const ab  = await file.arrayBuffer()
      const wb  = XLSX.read(ab, { type: 'array' })
      const ws  = wb.Sheets[wb.SheetNames[0]]
      const raw = XLSX.utils.sheet_to_json<Record<string,unknown>>(ws, { defval: '' })

      // Map columns — tìm theo header phổ biến
      const rows: ParsedRow[] = raw.map((r, i) => {
        const qty      = Number(r['Số lượng'] ?? r['SL'] ?? r['Qty'] ?? r['quantity'] ?? 0)
        const price    = Number(r['Đơn giá'] ?? r['Unit Price'] ?? r['unitPrice'] ?? 0)
        const amount   = Number(r['Thành tiền'] ?? r['Amount'] ?? r['amount'] ?? qty * price)
        const vatRate  = Number(r['VAT%'] ?? r['Thuế'] ?? r['vatRate'] ?? 0)
        const vatAmt   = Number(r['Tiền thuế'] ?? r['vatAmount'] ?? 0)
        return {
          itemCode:    String(r['Mã'] ?? r['Code'] ?? r['itemCode'] ?? ''),
          itemName:    String(r['Tên hàng'] ?? r['Tên'] ?? r['itemName'] ?? `Dòng ${i+1}`),
          specification: String(r['Quy cách'] ?? r['specification'] ?? ''),
          unit:        String(r['ĐVT'] ?? r['Unit'] ?? r['unit'] ?? ''),
          quantity:    qty, unitPrice: price, amount,
          vatRate, vatAmount: vatAmt || amount * vatRate / 100,
          totalWithVat: amount + (vatAmt || amount * vatRate / 100),
          pageGroup:   Number(r['Bảng'] ?? r['pageGroup'] ?? 1),
        }
      }).filter(r => r.itemName && r.quantity > 0)

      if (rows.length === 0) { setParseErr('Không đọc được dữ liệu. Kiểm tra lại cột file Excel.'); return }

      const total = rows.reduce((s, r) => s + (r.totalWithVat ?? r.amount), 0)
      setForm(p => ({ ...p, totalAmount: String(Math.round(total)) }))
      setParsed(rows)
    } catch (err: any) {
      setParseErr('Lỗi đọc file: ' + err.message)
    }
  }

  const handleSave = async () => {
    if (!form.hospitalId || !form.batchMonth || !form.batchYear) {
      alert('Vui lòng điền đầy đủ thông tin bắt buộc'); return
    }
    setSaving(true)
    // 1. Tạo SaleBatch
    const bRes  = await fetch('/api/sale-batches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hospitalId:      Number(form.hospitalId),
        tenderPackageId: form.tenderPackageId ? Number(form.tenderPackageId) : null,
        batchMonth:      Number(form.batchMonth),
        batchYear:       Number(form.batchYear),
        invoiceNumber:   form.invoiceNumber || null,
        invoiceDate:     form.invoiceDate   || null,
        batchDate:       form.batchDate     || null,
        totalAmount:     form.totalAmount   ? Number(form.totalAmount) : null,
        status:          form.status,
      }),
    })
    const batch = await bRes.json()

    // 2. Lưu SaleItems nếu đã parse từ file
    if (parsedRows.length > 0 && batch.id) {
      await fetch(`/api/sale-batches/${batch.id}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsedRows),
      })
    }

    setSaving(false); setModal(false); setParsed([]); setParseErr(''); load()
  }

  const handleDelete = async (id: number, hasSnapshots: number) => {
    const msg = hasSnapshots > 0
      ? `Đánh dấu xóa file Sale?\n\n${hasSnapshots} Snapshot biểu mẫu đã tạo sẽ ĐƯỢC GIỮ NGUYÊN và vẫn có thể tải xuống.`
      : 'Đánh dấu xóa file Sale này?'
    if (!confirm(msg)) return
    const res  = await fetch(`/api/sale-batches/${id}`, { method: 'DELETE' })
    const data = await res.json()
    alert(data.message ?? 'Đã xóa')
    load()
  }

  const F = (k: keyof typeof form, v: string) => setForm(p => ({ ...p, [k]: v }))
  const totalAmt = (n: number|null) => n ? new Intl.NumberFormat('vi-VN').format(n) + 'đ' : '—'

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <TrendingUp size={22} className="text-amber-500" />
            Dữ liệu Sale hàng tháng
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Upload file Excel → Tính toán → Sinh biểu mẫu. Xóa file gốc không làm mất Snapshot.
          </p>
        </div>
        <button className="btn-primary" onClick={() => setModal(true)}>
          <Upload size={15}/>Upload đợt Sale mới
        </button>
      </div>

      {/* Info banner */}
      <div className="mb-5 flex gap-3 bg-blue-50 border border-blue-100 rounded-xl p-4 text-sm">
        <CheckCircle2 size={16} className="text-blue-500 flex-shrink-0 mt-0.5"/>
        <div className="text-blue-800">
          <strong>Vòng đời file Sale:</strong> File Excel upload chỉ dùng để bóc tách và tính toán.
          Sau khi sinh biểu mẫu, bạn có thể xóa file gốc — kết quả đã lưu Snapshot độc lập, không bị ảnh hưởng.
        </div>
      </div>

      {/* Filter */}
      <div className="mb-4 max-w-xs">
        <select className="input" value={filterH} onChange={e => setFilterH(e.target.value)}>
          <option value="">-- Tất cả bệnh viện --</option>
          {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex justify-center py-16 text-slate-400"><Loader2 className="animate-spin" /></div>
      ) : (
        <div className="card overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-100">
              <tr>
                {['Bệnh viện','Gói thầu','Tháng/Năm','Số HĐ','Tổng tiền','Dòng sale','Snapshots','Trạng thái',''].map(h=>(
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {batches.length === 0 && (
                <tr><td colSpan={9} className="text-center py-12 text-slate-400">Chưa có đợt Sale nào</td></tr>
              )}
              {batches.map(b => (
                <tr key={b.id} className={`hover:bg-slate-50/50 transition-colors ${b.isFileDeleted ? 'opacity-60' : ''}`}>
                  <td className="px-4 py-3 font-medium text-slate-800 max-w-[150px] truncate">{b.hospital.name}</td>
                  <td className="px-4 py-3">
                    {b.tenderPackage
                      ? <span className="badge-blue">{b.tenderPackage.packageCode}</span>
                      : <span className="text-slate-300">—</span>}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700">
                    T{b.batchMonth}/{b.batchYear}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{b.invoiceNumber ?? '—'}</td>
                  <td className="px-4 py-3 font-medium text-slate-800">{totalAmt(b.totalAmount)}</td>
                  <td className="px-4 py-3 text-center">
                    <span className="badge-slate">{b._count.items}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={b._count.snapshots > 0 ? 'badge-green' : 'badge-slate'}>
                      {b._count.snapshots}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {b.isFileDeleted
                      ? <span className="badge-red flex items-center gap-1 w-fit">
                          <AlertTriangle size={10}/>File đã xóa
                        </span>
                      : <span className="badge-green flex items-center gap-1 w-fit">
                          <CheckCircle2 size={10}/>Hoạt động
                        </span>
                    }
                  </td>
                  <td className="px-4 py-3">
                    {!b.isFileDeleted && (
                      <button onClick={() => handleDelete(b.id, b._count.snapshots)}
                        className="btn-danger text-xs" title="Xóa file Sale (giữ Snapshot)">
                        <Trash2 size={13}/>Xóa file
                      </button>
                    )}
                    {b.isFileDeleted && b._count.snapshots > 0 && (
                      <span className="text-xs text-slate-400 italic">Snapshot còn {b._count.snapshots}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Upload */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => { setModal(false); setParsed([]); setParseErr('') }}/>
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-bold text-lg">Upload đợt dữ liệu Sale mới</h2>
              <button onClick={() => { setModal(false); setParsed([]); setParseErr('') }}
                className="p-1 rounded hover:bg-slate-100 text-slate-400">✕</button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              {/* Basic info */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="label">Bệnh viện *</label>
                  <select className="input" value={form.hospitalId} onChange={e => F('hospitalId', e.target.value)}>
                    <option value="">-- Chọn BV --</option>
                    {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Gói thầu</label>
                  <select className="input" value={form.tenderPackageId} onChange={e => F('tenderPackageId', e.target.value)} disabled={!form.hospitalId}>
                    <option value="">-- Chọn gói --</option>
                    {tpList.map(tp => <option key={tp.id} value={tp.id}>{tp.packageCode}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Trạng thái</label>
                  <select className="input" value={form.status} onChange={e => F('status', e.target.value)}>
                    <option value="PENDING">PENDING</option>
                    <option value="PROCESSED">PROCESSED</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="label">Tháng *</label>
                  <select className="input" value={form.batchMonth} onChange={e => F('batchMonth', e.target.value)}>
                    {MONTH_OPTS.map(m => <option key={m} value={m}>Tháng {m}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Năm *</label>
                  <select className="input" value={form.batchYear} onChange={e => F('batchYear', e.target.value)}>
                    {YEAR_OPTS.map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Số hóa đơn</label>
                  <input className="input" value={form.invoiceNumber} onChange={e => F('invoiceNumber', e.target.value)} placeholder="HĐ-001" />
                </div>
                <div>
                  <label className="label">Ngày HĐ</label>
                  <input className="input" type="date" value={form.invoiceDate} onChange={e => F('invoiceDate', e.target.value)} />
                </div>
              </div>

              <div>
                <label className="label">Tổng tiền (tự điền từ file hoặc nhập tay)</label>
                <input className="input" type="number" value={form.totalAmount}
                  onChange={e => F('totalAmount', e.target.value)} placeholder="Tự động từ Excel" />
              </div>

              {/* File upload */}
              <div>
                <label className="label">File Excel/CSV dữ liệu Sale</label>
                <div
                  className="border-2 border-dashed border-slate-200 rounded-xl p-6 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors"
                  onClick={() => fileRef.current?.click()}>
                  <FileSpreadsheet size={28} className="mx-auto text-slate-300 mb-2" />
                  <p className="text-sm text-slate-500">Click để chọn file Excel (.xlsx) hoặc CSV</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Cột cần có: Tên hàng, Số lượng, Đơn giá, Thành tiền, VAT%
                  </p>
                  <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
                    onChange={handleFileChange} />
                </div>
                {parseErr && (
                  <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                    <AlertTriangle size={12}/>{parseErr}
                  </p>
                )}
              </div>

              {/* Parsed preview */}
              {parsedRows.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-semibold text-slate-600">
                      ✓ Đọc được {parsedRows.length} dòng —{' '}
                      Tổng: <strong className="text-green-600">
                        {new Intl.NumberFormat('vi-VN').format(Number(form.totalAmount))}đ
                      </strong>
                    </p>
                    <ChevronDown size={14} className="text-slate-400"/>
                  </div>
                  <div className="max-h-36 overflow-y-auto border border-slate-100 rounded-xl">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 sticky top-0">
                        <tr>
                          {['STT','Tên hàng','ĐVT','SL','Đơn giá','Thành tiền'].map(h => (
                            <th key={h} className="px-3 py-2 text-left font-medium text-slate-500">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {parsedRows.slice(0,20).map((r, i) => (
                          <tr key={i} className="hover:bg-slate-50">
                            <td className="px-3 py-1.5 text-slate-400">{i+1}</td>
                            <td className="px-3 py-1.5 max-w-[160px] truncate font-medium">{r.itemName}</td>
                            <td className="px-3 py-1.5 text-slate-500">{r.unit}</td>
                            <td className="px-3 py-1.5 text-right">{r.quantity}</td>
                            <td className="px-3 py-1.5 text-right">{new Intl.NumberFormat('vi-VN').format(r.unitPrice)}</td>
                            <td className="px-3 py-1.5 text-right font-medium text-blue-700">
                              {new Intl.NumberFormat('vi-VN').format(r.amount)}
                            </td>
                          </tr>
                        ))}
                        {parsedRows.length > 20 && (
                          <tr><td colSpan={6} className="px-3 py-1.5 text-slate-400 italic text-center">
                            +{parsedRows.length - 20} dòng nữa...
                          </td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => { setModal(false); setParsed([]); setParseErr('') }}>Hủy</button>
              <button className="btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? <><Loader2 size={14} className="animate-spin"/>Đang lưu...</> : <><Upload size={14}/>Lưu đợt Sale</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
