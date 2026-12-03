'use client'
// Sinh 08A / BBNT: chọn → xem trước dữ liệu (sửa được) → sinh file .docx
import { useEffect, useState } from 'react'
import { Wand2, Download, Eye } from 'lucide-react'
import { api, useApi, Alert, MonthPicker, RefreshButton, Field, PageHeader, dmy, money, ymd } from '@/components/ui'

type Kind = 'MAU_08A' | 'BBNT'

const EDIT_08A: [string, string][] = [
  ['can_cu_bbnt', 'Mục 5 — căn cứ BBNT (…nghiệm thu hàng hóa ___)'],
  ['luy_ke_truoc', 'Mục 6 — Lũy kế đến cuối kỳ trước'],
  ['luy_ke_tam_ung', 'Mục 6 — Thanh toán tạm ứng'],
  ['luy_ke_truc_tiep', 'Mục 6 — Thanh toán trực tiếp'],
  ['du_tam_ung', 'Mục 7 — Số dư tạm ứng'],
  ['de_nghi', 'Mục 8 — Số đề nghị thanh toán kỳ này'],
  ['de_nghi_tam_ung', 'Mục 8 — Thanh toán tạm ứng'],
  ['de_nghi_truc_tiep', 'Mục 8 — Thanh toán trực tiếp'],
  ['bang_chu', 'Bằng chữ'],
]
const EDIT_BBNT: [string, string][] = [
  ['ngay_bbnt_chu', 'Hôm nay, ___ (ngày lập biên bản)'],
  ['hoa_don_can_cu', 'Căn cứ Hóa đơn GTGT'],
  ['tong', 'Tổng'],
  ['bang_chu', 'Bằng chữ'],
  ['so_ban', 'Biên bản lập thành ___ bản'],
  ['moi_ben_giu', 'Mỗi bên giữ ___ bản'],
]
const EDIT_COMMON: [string, string][] = [
  ['ben_mua_ten', 'Tên bên mua'],
  ['ben_mua_dia_chi', 'Địa chỉ bên mua'],
  ['ben_mua_tai_khoan', 'Tài khoản bên mua'],
  ['ben_mua_dai_dien', 'Đại diện bên mua'],
  ['ben_mua_chuc_vu', 'Chức vụ bên mua'],
]

export default function GeneratePage() {
  const { data: hospitals } = useApi<any[]>('/api/hospitals', [])
  const [hospitalId, setHospitalId] = useState('')
  const { data: contracts } = useApi<any[]>(hospitalId ? `/api/contracts?hospitalId=${hospitalId}` : null, [])
  const [contractId, setContractId] = useState('')
  const [docType, setDocType] = useState<Kind>('MAU_08A')
  const [bbntMode, setBbntMode] = useState<'DAY' | 'MONTH'>('DAY')
  const [month, setMonth] = useState('')
  const { data: allInv } = useApi<any[]>(contractId ? `/api/sales/invoices?contractId=${contractId}` : null, [])
  useEffect(() => {
    if (!contractId || month || !allInv.length) return
    const last = allInv.map(i => String(i.invoiceDate).slice(0, 7)).sort().pop()
    if (last) setMonth(last)
  }, [allInv, contractId, month])
  const [day, setDay] = useState('')
  const [docDate, setDocDate] = useState('')
  const { data: invoices, reload: reloadInv, loading: invLoading } = useApi<any[]>(contractId && month ? `/api/sales/invoices?contractId=${contractId}&month=${month}` : null, [])
  const [preview, setPreview] = useState<any>(null)
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState('')
  const [result, setResult] = useState<any>(null)
  const [busy, setBusy] = useState(false)

  const hospital = hospitals.find(h => String(h.id) === hospitalId)
  useEffect(() => {
    if (hospital) setBbntMode(hospital.bbntMode === 'MONTH' ? 'MONTH' : 'DAY')
  }, [hospital])
  useEffect(() => {
    setPreview(null)
    setResult(null)
  }, [hospitalId, contractId, docType, bbntMode, month, day, docDate])
  useEffect(() => {
    if (contracts.length && !contracts.some(c => String(c.id) === contractId)) setContractId(String((contracts.find(c => c.isActive) ?? contracts[0]).id))
  }, [contracts, contractId])

  // Ngày hóa đơn (theo giờ máy) trong tháng đã chọn
  const uniqDays = [...new Set(invoices.map(i => ymd(i.invoiceDate)))].sort()

  const params = () => ({ docType, contractId, month, day, bbntMode, docDate: docDate || undefined })

  async function doPreview() {
    setError('')
    setResult(null)
    setBusy(true)
    try {
      const r = await api('/api/generate/preview', { body: params() })
      setPreview(r)
      setData(r.data)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function doGenerate() {
    setError('')
    setBusy(true)
    try {
      setResult(await api('/api/generate', { body: { ...params(), data } }))
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const ready = contractId && month && (docType === 'MAU_08A' || bbntMode === 'MONTH' || day)
  const editFields = [...(docType === 'MAU_08A' ? EDIT_08A : EDIT_BBNT), ...EDIT_COMMON]

  return (
    <div className="p-6 space-y-4">
      <PageHeader title="Sinh mẫu 08A / Biên bản nghiệm thu" desc="Mẫu 08A theo tháng. BBNT theo ngày hóa đơn hoặc gộp theo tháng. Xem trước dữ liệu, sửa nếu cần, rồi sinh file Word (lề trái 1.18″, các lề khác 0.79″; trang ký tách riêng)." />

      <div className="card grid grid-cols-4 gap-3">
        <Field label="Khách hàng">
          <select className="input" value={hospitalId} onChange={e => { setHospitalId(e.target.value); setContractId('') }}>
            <option value="">— Chọn —</option>
            {hospitals.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </Field>
        <Field label="Hợp đồng">
          <select className="input" value={contractId} onChange={e => setContractId(e.target.value)} disabled={!hospitalId}>
            {contracts.map(c => <option key={c.id} value={c.id}>{c.contractNumber}{c.isActive ? '' : ' (ngừng)'}</option>)}
          </select>
        </Field>
        <Field label="Loại mẫu">
          <select className="input" value={docType} onChange={e => setDocType(e.target.value as Kind)}>
            <option value="MAU_08A">Mẫu 08A (theo tháng)</option>
            <option value="BBNT">Biên bản bàn giao & nghiệm thu</option>
          </select>
        </Field>
        {docType === 'BBNT' ? (
          <Field label="BBNT lập" hint={hospital ? `Cài đặt của viện: ${hospital.bbntMode === 'MONTH' ? 'theo tháng' : 'theo ngày'}` : undefined}>
            <select className="input" value={bbntMode} onChange={e => setBbntMode(e.target.value as any)}>
              <option value="DAY">Theo ngày hóa đơn</option>
              <option value="MONTH">Gộp theo tháng</option>
            </select>
          </Field>
        ) : <div />}
        <Field label="Tháng"><MonthPicker value={month} onChange={v => { setMonth(v); setDay('') }} /></Field>
        {docType === 'BBNT' && bbntMode === 'DAY' && (
          <Field label="Ngày hóa đơn" hint={month && !uniqDays.length ? 'Tháng này không có hóa đơn' : undefined}>
            <select className="input" value={day} onChange={e => setDay(e.target.value)} disabled={!uniqDays.length}>
              <option value="">— Chọn —</option>
              {uniqDays.map(d => <option key={d} value={d}>{dmy(d + 'T00:00:00')}</option>)}
            </select>
          </Field>
        )}
        {docType === 'BBNT' && bbntMode === 'MONTH' && (
          <Field label="Ngày lập biên bản" hint="Mặc định: ngày hóa đơn cuối cùng của tháng">
            <input type="date" className="input" value={docDate} onChange={e => setDocDate(e.target.value)} />
          </Field>
        )}
        <div className="col-span-4 flex items-center justify-between">
          <p className="text-xs text-slate-500">{month && contractId && <RefreshButton onClick={reloadInv} loading={invLoading} />} {month && contractId ? `${invoices.length} hóa đơn trong tháng · tổng ${money(invoices.reduce((s, i) => s + i.totalAmount, 0))} đ` : ''}</p>
          <button className="btn-primary" disabled={!ready || busy} onClick={doPreview}><Eye size={16} /> Xem trước dữ liệu</button>
        </div>
      </div>

      <Alert>{error}</Alert>

      {preview && data && (
        <div className="card space-y-4">
          <div className="flex justify-between items-start gap-4">
            <div className="text-sm space-y-1">
              <p>Mẫu dùng: <b>{preview.templateName}</b></p>
              {docType === 'MAU_08A' && <p>Lũy kế Mục 6: <b>{preview.info.cumulativeRule}</b></p>}
            </div>
            <button className="btn-primary" disabled={busy} onClick={doGenerate}><Wand2 size={16} /> Sinh file Word</button>
          </div>
          {preview.warnings.length > 0 && <Alert kind="warn">{preview.warnings.map((w: string) => <p key={w}>{w}</p>)}</Alert>}
          {result && (
            <Alert kind="ok">
              Đã sinh <b>{result.fileName}</b> (lưu ở {result.folderPath}).{' '}
              <a className="underline font-semibold" href={`/api/documents/${result.id}`}><Download size={14} className="inline" /> Tải về</a>
            </Alert>
          )}

          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-2">
              <p className="label">Thông tin căn cứ</p>
              <div className="text-sm bg-slate-50 rounded-lg p-3 space-y-1">
                <p>Căn cứ {data.loai_hop_dong} số <b>{data.so_hop_dong}</b> {data.ngay_hop_dong_chu}</p>
                {data.phu_luc.map((p: any) => <p key={p.so}>Căn cứ Phụ lục số <b>{p.so}</b> {p.ngay_chu}{p.gia_tri_moi && ` — giá trị mới ${p.gia_tri_moi}`}</p>)}
                <p>Giá trị HĐ đã ký: <b>{data.gia_tri_hop_dong}</b>{data.co_dieu_chinh && <> → sau điều chỉnh: <b>{data.gia_tri_hien_hanh}</b></>}</p>
                <p>Bên mua: {data.ben_mua_ten} · Bên bán: {data.ben_ban_ten || <span className="text-red-600">chưa nhập (Cài đặt › Thông tin công ty)</span>}</p>
              </div>
              <p className="label pt-2">{docType === 'MAU_08A' ? 'Bảng Mục 5 (theo hóa đơn)' : 'Bảng hàng hóa'}</p>
              <table className="w-full text-xs border">
                <tbody>
                  {(docType === 'MAU_08A' ? data.hoa_don : data.hang).map((r: any) => (
                    <tr key={r.stt} className="border-t">
                      <td className="p-1 w-6">{r.stt}</td>
                      <td className="p-1">{r.noi_dung ?? r.ten}</td>
                      <td className="p-1">{r.dvt}</td>
                      <td className="p-1 text-right">{r.so_luong}</td>
                      <td className="p-1 text-right">{r.don_gia}</td>
                      <td className="p-1 text-right">{r.thanh_tien}</td>
                    </tr>
                  ))}
                  <tr className="border-t font-semibold"><td colSpan={5} className="p-1 text-right">Tổng</td><td className="p-1 text-right">{data.tong_so ?? data.tong}</td></tr>
                </tbody>
              </table>
            </div>
            <div className="space-y-2">
              <p className="label">Các ô có thể sửa trước khi sinh</p>
              {editFields.map(([k, l]) => (
                <Field key={k} label={l}>
                  <input className="input" value={data[k] ?? ''} onChange={e => setData({ ...data, [k]: e.target.value })} />
                </Field>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
