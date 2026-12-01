'use client'
// app/generate/page.tsx — Trang sinh biểu mẫu tự động
import { useState, useEffect } from 'react'
import {
  FilePlus2, ChevronRight, CheckCircle2, Loader2,
  FileText, FileCheck, AlertTriangle, Download,
} from 'lucide-react'

type Step = 1 | 2 | 3 | 4

interface Hospital      { id: number; name: string; shortName: string | null; province: { name: string; year: { year: number } } }
interface SaleBatch     { id: number; batchMonth: number; batchYear: number; invoiceNumber: string | null; totalAmount: number | null; isFileDeleted: boolean; _count: { items: number } }
interface GenerateResult { success: boolean; snapshotId: number; fileName: string; fileUrl: string; error?: string }

const DOC_TYPES = [
  { value: 'MAU_08A', label: 'Mẫu 08A',           desc: 'Phiếu đề nghị thanh toán (theo tháng)',   color: 'blue'  },
  { value: 'BBNT',    label: 'Biên bản nghiệm thu', desc: 'BBNT theo ngày hoặc tháng',              color: 'green' },
  { value: 'BBBG',    label: 'Biên bản bàn giao',   desc: 'BBBG theo ngày hoặc tháng',              color: 'amber' },
]

export default function GeneratePage() {
  const [step,        setStep]       = useState<Step>(1)
  const [hospitals,   setHospitals]  = useState<Hospital[]>([])
  const [batches,     setBatches]    = useState<SaleBatch[]>([])
  const [selHospital, setSelH]       = useState<Hospital | null>(null)
  const [selBatch,    setSelB]       = useState<SaleBatch | null>(null)
  const [docType,     setDocType]    = useState('MAU_08A')
  const [docDate,     setDocDate]    = useState(new Date().toISOString().slice(0, 10))
  const [bbntRef,     setBbntRef]    = useState('')
  const [generating,  setGenerating] = useState(false)
  const [result,      setResult]     = useState<GenerateResult | null>(null)

  useEffect(() => {
    fetch('/api/hospitals').then(r => r.json()).then(setHospitals)
  }, [])

  useEffect(() => {
    if (!selHospital) return
    fetch(`/api/sale-batches?hospitalId=${selHospital.id}`)
      .then(r => r.json()).then(setBatches)
  }, [selHospital])

  const handleGenerate = async () => {
    if (!selBatch) return
    setGenerating(true)
    setResult(null)
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        saleBatchId: selBatch.id,
        documentType: docType,
        documentDate: new Date(docDate).toISOString(),
        bbntRef: bbntRef || undefined,
        createdBy: 'Admin',
      }),
    })
    const data = await res.json()
    setResult(data)
    setGenerating(false)
    if (data.success) setStep(4)
  }

  const STEPS = [
    { n: 1, label: 'Chọn Bệnh viện' },
    { n: 2, label: 'Chọn đợt Sale'  },
    { n: 3, label: 'Cấu hình mẫu'   },
    { n: 4, label: 'Kết quả'        },
  ]

  return (
    <div className="p-8">
      {/* Header */}
      <div className="mb-7">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <FilePlus2 size={24} className="text-blue-600" />
          Sinh biểu mẫu tự động
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          Map dữ liệu Hợp đồng + Sale → Mẫu 08A / BBNT / BBBG (.docx)
        </p>
      </div>

      {/* Step indicator */}
      <div className="flex items-center gap-2 mb-8 no-print">
        {STEPS.map((s, i) => (
          <div key={s.n} className="flex items-center gap-1.5">
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
              step === s.n
                ? 'bg-blue-600 text-white shadow-sm'
                : step > s.n
                ? 'bg-green-100 text-green-700'
                : 'bg-slate-100 text-slate-400'
            }`}>
              {step > s.n ? <CheckCircle2 size={12} /> : <span>{s.n}</span>}
              {s.label}
            </div>
            {i < STEPS.length - 1 && <ChevronRight size={14} className="text-slate-300" />}
          </div>
        ))}
      </div>

      <div className="max-w-2xl space-y-5">
        {/* STEP 1 — Chọn Bệnh viện */}
        {step === 1 && (
          <div className="card">
            <h2 className="font-semibold text-slate-800 mb-4">Chọn Bệnh viện / Khách hàng</h2>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {hospitals.map(h => (
                <label key={h.id}
                  className={`flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${
                    selHospital?.id === h.id
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-slate-100 hover:border-slate-200'
                  }`}>
                  <input type="radio" name="hospital" checked={selHospital?.id === h.id}
                    onChange={() => setSelH(h)} className="text-blue-600" />
                  <div>
                    <p className="font-medium text-slate-900 text-sm">{h.name}</p>
                    <p className="text-xs text-slate-400">{h.province?.name} · {h.province?.year?.year}</p>
                  </div>
                </label>
              ))}
              {hospitals.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-8">Chưa có bệnh viện nào. Thêm tại trang Bệnh viện.</p>
              )}
            </div>
            <div className="mt-4 flex justify-end">
              <button className="btn-primary" disabled={!selHospital} onClick={() => setStep(2)}>
                Tiếp theo <ChevronRight size={15} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2 — Chọn đợt Sale */}
        {step === 2 && (
          <div className="card">
            <h2 className="font-semibold text-slate-800 mb-4">
              Chọn đợt dữ liệu Sale — {selHospital?.name}
            </h2>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {batches.filter(b => !b.isFileDeleted).map(b => (
                <label key={b.id}
                  className={`flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${
                    selBatch?.id === b.id
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-slate-100 hover:border-slate-200'
                  }`}>
                  <input type="radio" name="batch" checked={selBatch?.id === b.id}
                    onChange={() => setSelB(b)} />
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm">Tháng {b.batchMonth}/{b.batchYear}</span>
                      <span className="badge-blue">{b._count.items} dòng</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {b.invoiceNumber ? `HĐ: ${b.invoiceNumber}` : 'Chưa có số HĐ'} ·{' '}
                      {b.totalAmount
                        ? new Intl.NumberFormat('vi-VN').format(b.totalAmount) + 'đ'
                        : 'Chưa có tổng tiền'}
                    </p>
                  </div>
                </label>
              ))}
              {batches.filter(b => !b.isFileDeleted).length === 0 && (
                <p className="text-sm text-slate-400 text-center py-8">
                  Chưa có đợt Sale nào cho bệnh viện này.
                </p>
              )}
            </div>
            <div className="mt-4 flex justify-between">
              <button className="btn-secondary" onClick={() => setStep(1)}>Quay lại</button>
              <button className="btn-primary" disabled={!selBatch} onClick={() => setStep(3)}>
                Tiếp theo <ChevronRight size={15} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3 — Cấu hình */}
        {step === 3 && (
          <div className="card space-y-5">
            <h2 className="font-semibold text-slate-800">Cấu hình biểu mẫu</h2>

            {/* Summary box */}
            <div className="bg-slate-50 rounded-xl p-4 text-sm space-y-1">
              <p><span className="text-slate-400">Bệnh viện:</span> <strong>{selHospital?.name}</strong></p>
              <p><span className="text-slate-400">Đợt Sale:</span> Tháng {selBatch?.batchMonth}/{selBatch?.batchYear}
                · {selBatch?._count.items} dòng
              </p>
              {selBatch?.totalAmount && (
                <p><span className="text-slate-400">Tổng tiền:</span>{' '}
                  <strong>{new Intl.NumberFormat('vi-VN').format(selBatch.totalAmount)}đ</strong>
                </p>
              )}
            </div>

            {/* Loại tài liệu */}
            <div>
              <label className="label">Loại biểu mẫu</label>
              <div className="grid gap-2">
                {DOC_TYPES.map(dt => (
                  <label key={dt.value}
                    className={`flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${
                      docType === dt.value
                        ? 'border-blue-500 bg-blue-50'
                        : 'border-slate-100 hover:border-slate-200'
                    }`}>
                    <input type="radio" name="docType" value={dt.value}
                      checked={docType === dt.value}
                      onChange={() => setDocType(dt.value)} />
                    <div>
                      <p className="font-medium text-sm">{dt.label}</p>
                      <p className="text-xs text-slate-400">{dt.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Ngày tài liệu */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Ngày lập / Ngày BBNT</label>
                <input type="date" className="input" value={docDate}
                  onChange={e => setDocDate(e.target.value)} />
              </div>
              {docType === 'MAU_08A' && (
                <div>
                  <label className="label">Số biên bản nghiệm thu (Mục 5)</label>
                  <input className="input" placeholder="BBNT-3/2026"
                    value={bbntRef} onChange={e => setBbntRef(e.target.value)} />
                </div>
              )}
            </div>

            {/* Warning nếu không có HĐ */}
            <div className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 rounded-xl p-3">
              <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
              <span>Hệ thống sẽ tự động lấy Hợp đồng + Phụ lục mới nhất gắn với gói thầu.
                Quy tắc lũy kế (Mục 6) sẽ lấy từ File Note đã cấu hình cho bệnh viện này.</span>
            </div>

            <div className="flex justify-between pt-2">
              <button className="btn-secondary" onClick={() => setStep(2)}>Quay lại</button>
              <button className="btn-primary" onClick={handleGenerate} disabled={generating}>
                {generating
                  ? <><Loader2 size={15} className="animate-spin" />Đang tạo...</>
                  : <><FileText size={15} />Tạo biểu mẫu</>
                }
              </button>
            </div>
          </div>
        )}

        {/* STEP 4 — Kết quả */}
        {step === 4 && result && (
          <div className="card">
            {result.success ? (
              <div className="text-center space-y-4 py-4">
                <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto">
                  <CheckCircle2 size={32} className="text-green-600" />
                </div>
                <div>
                  <h2 className="font-bold text-lg text-slate-900">Tạo thành công!</h2>
                  <p className="text-sm text-slate-500 mt-1">{result.fileName}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-4 text-left space-y-2 text-sm">
                  <p><span className="text-slate-400">File:</span> <strong>{result.fileName}</strong></p>
                  <p><span className="text-slate-400">Snapshot ID:</span> #{result.snapshotId}</p>
                  <p className="text-xs text-slate-400">
                    ✓ Kết quả đã lưu Snapshot độc lập — không bị ảnh hưởng nếu xóa file Sale
                  </p>
                </div>
                <div className="flex justify-center gap-3 pt-2">
                  <a href={result.fileUrl} download className="btn-primary">
                    <Download size={15} />Tải file .docx
                  </a>
                  <button className="btn-secondary"
                    onClick={() => { setStep(1); setResult(null); setSelH(null); setSelB(null) }}>
                    Tạo tài liệu khác
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center space-y-3 py-4">
                <div className="w-14 h-14 rounded-full bg-red-100 flex items-center justify-center mx-auto">
                  <AlertTriangle size={28} className="text-red-500" />
                </div>
                <h2 className="font-bold text-lg text-red-700">Lỗi tạo tài liệu</h2>
                <p className="text-sm text-red-500">{result.error}</p>
                <button className="btn-secondary" onClick={() => setStep(3)}>Thử lại</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
