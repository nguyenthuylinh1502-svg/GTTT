'use client'
// Kho đề nghị thanh toán đã lập: xếp Tỉnh → Năm (của kỳ) → Viện; mỗi bộ có Word + PDF + Excel.
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight, Folder, MapPin, Trash2 } from 'lucide-react'
import { api, useApi, Alert, Empty, PageHeader, RefreshButton, dmy, money } from '@/components/ui'
import { cmpProvince, cmpYear, groupBy, provinceOf, uniq } from '@/components/group'
import { FileLinks, canEditDntt } from '@/components/dntt'

type Doc = {
  id: number
  customerCode: string
  customerName: string
  vienName: string
  province: string | null
  year: number
  period: string
  docDate: string
  total: number
  invoiceCount: number
  baseName: string
  hasPdf: boolean
  createdBy: string | null
  createdAt: string
}

const sum = (ds: Doc[]) => ds.reduce((s, d) => s + d.total, 0)

export default function DnttStorePage() {
  const me = useApi<any>('/api/auth/me', null)
  const canEdit = canEditDntt(me.data)
  const { data: docs, reload, loading, error: loadErr } = useApi<Doc[]>('/api/dntt/documents', [])
  const [error, setError] = useState('')
  const [province, setProvince] = useState('')
  const [year, setYear] = useState('')
  const [q, setQ] = useState('')
  const [closed, setClosed] = useState<Record<string, boolean>>({})

  // ?q=<mã viện> khi bấm "n bộ" ở trang Mẫu theo viện
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('q')
    if (v) setQ(v)
  }, [])

  const provinces = uniq(docs.map(d => provinceOf(d))).sort(cmpProvince)
  const years = uniq(docs.map(d => String(d.year))).sort(cmpYear)
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return docs.filter(
      d =>
        (!province || provinceOf(d) === province) &&
        (!year || String(d.year) === year) &&
        (!s || `${d.customerCode} ${d.vienName} ${d.customerName} ${d.period} ${d.baseName}`.toLowerCase().includes(s)),
    )
  }, [docs, province, year, q])

  const toggle = (k: string) => setClosed(c => ({ ...c, [k]: !c[k] }))
  const Toggle = ({ k, children, className = '' }: { k: string; children: React.ReactNode; className?: string }) => (
    <button className={'flex items-center gap-2 py-1 text-left ' + className} onClick={() => toggle(k)}>
      {closed[k] ? <ChevronRight size={14} /> : <ChevronDown size={14} />}{children}
    </button>
  )
  const Count = ({ ds }: { ds: Doc[] }) => <span className="text-xs font-normal text-slate-400">({ds.length} bộ · {money(sum(ds))} đ)</span>

  async function remove(d: Doc) {
    if (!confirm(`Xóa bộ file ${d.baseName} (Word, PDF, Excel)?`)) return
    try {
      await api(`/api/dntt/documents/${d.id}`, { method: 'DELETE' })
      reload()
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Kho đề nghị đã lập" desc="Xếp theo Tỉnh → Năm → Viện. Năm tính theo kỳ hóa đơn (không theo ngày lập giấy). Mỗi bộ gồm Word, PDF, Excel, lưu cố định — lập lại cùng kỳ sẽ thành bản mới “(2)”, không ghi đè.">
        <select className="input !w-auto" value={province} onChange={e => setProvince(e.target.value)}>
          <option value="">Tất cả tỉnh</option>
          {provinces.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className="input !w-auto" value={year} onChange={e => setYear(e.target.value)}>
          <option value="">Tất cả năm</option>
          {years.map(y => <option key={y} value={y}>Năm {y}</option>)}
        </select>
        <input className="input w-56" placeholder="Tìm mã / tên viện / kỳ…" value={q} onChange={e => setQ(e.target.value)} />
        <RefreshButton onClick={reload} loading={loading} />
      </PageHeader>

      <Alert>{loadErr || error}</Alert>

      <div className="card">
        {!docs.length && !loading && <Empty>Chưa lập giấy đề nghị nào. Vào <Link className="text-blue-700 hover:underline" href="/de-nghi-thanh-toan">Lập đề nghị</Link> để tạo.</Empty>}
        {!!docs.length && !shown.length && <Empty>Không có bộ nào khớp bộ lọc.</Empty>}
        {!!shown.length && (
          <p className="text-sm text-slate-600 mb-3">Đang xem <b>{shown.length}</b> bộ · tổng đề nghị <b>{money(sum(shown))}</b> đồng</p>
        )}
        {groupBy(shown, d => provinceOf(d), cmpProvince).map(([prov, ps]) => (
          <div key={prov} className="mb-3">
            <Toggle k={prov} className="font-semibold">
              <MapPin size={16} className="text-brand-link" /> {prov} <Count ds={ps} />
            </Toggle>
            {!closed[prov] && groupBy(ps, d => String(d.year), cmpYear).map(([y, ys]) => (
              <div key={y} className="ml-5">
                <Toggle k={prov + '|' + y} className="text-sm font-semibold text-slate-700">
                  <Folder size={15} className="text-amber-500" /> Năm {y} <Count ds={ys} />
                </Toggle>
                {!closed[prov + '|' + y] && groupBy(ys, d => d.customerCode, (a, b) => {
                  const na = ys.find(d => d.customerCode === a)!.vienName, nb = ys.find(d => d.customerCode === b)!.vienName
                  return na.localeCompare(nb, 'vi')
                }).map(([code, vs]) => (
                  <div key={code} className="ml-5">
                    <Toggle k={prov + '|' + y + '|' + code} className="text-sm text-slate-700">
                      <Folder size={15} className="text-amber-400" /> {vs[0].vienName} <span className="font-mono text-xs text-slate-400">{code}</span> <Count ds={vs} />
                    </Toggle>
                    {!closed[prov + '|' + y + '|' + code] && (
                      <div className="ml-6 mb-2 overflow-x-auto">
                        <table className="w-full text-sm table-fixed min-w-[900px]">
                          <colgroup><col className="w-[25%]" /><col className="w-[10%]" /><col className="w-[7%]" /><col className="w-[12%]" /><col className="w-[25%]" /><col className="w-[18%]" /><col className="w-[3%]" /></colgroup>
                          <thead>
                            <tr className="text-left text-slate-500 border-b text-xs">
                              <th className="p-1.5">Kỳ</th><th className="p-1.5">Ngày lập</th><th className="p-1.5 text-right">Số HĐ</th><th className="p-1.5 text-right">Tổng tiền</th><th className="p-1.5">Tải về</th><th className="p-1.5">Người lập</th><th className="p-1.5" />
                            </tr>
                          </thead>
                          <tbody>
                            {vs.map(d => (
                              <tr key={d.id} className="border-b last:border-0 align-top">
                                <td className="p-1.5">{d.period}<p className="text-xs text-slate-400">{d.baseName}</p></td>
                                <td className="p-1.5 whitespace-nowrap">{dmy(d.docDate)}</td>
                                <td className="p-1.5 text-right">{d.invoiceCount}</td>
                                <td className="p-1.5 text-right font-semibold whitespace-nowrap">{money(d.total)}</td>
                                <td className="p-1.5 text-xs"><FileLinks id={d.id} hasPdf={d.hasPdf} /></td>
                                <td className="p-1.5 text-xs text-slate-500">{d.createdBy}<br />{new Date(d.createdAt).toLocaleString('vi-VN')}</td>
                                <td className="p-1.5 text-right">{canEdit && <button className="text-red-600 hover:text-red-700" title="Xóa bộ file này" onClick={() => remove(d)}><Trash2 size={15} /></button>}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
