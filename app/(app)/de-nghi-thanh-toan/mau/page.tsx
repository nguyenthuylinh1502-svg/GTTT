'use client'
// Mẫu giấy đề nghị thanh toán: mẫu mặc định + mẫu riêng của từng viện, xếp theo Tỉnh → Viện.
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { api, useApi, Alert, CardHead, Empty, PageHeader, dmy } from '@/components/ui'
import { cmpProvince, groupBy, provinceOf, uniq } from '@/components/group'
import { DNTT_TAGS } from '@/lib/dntt/shared'
import { TplReportAlert, UploadButton, VienModal, canEditDntt, uploadDnttTemplate, type Tpl, type TplUploadResult, type Vien } from '@/components/dntt'

export default function DnttTemplatesPage() {
  const me = useApi<any>('/api/auth/me', null)
  const canEdit = canEditDntt(me.data)
  const tpls = useApi<Tpl[]>('/api/dntt/templates', [])
  const viens = useApi<Vien[]>('/api/dntt/customers', [])
  const defTpl = tpls.data.find(t => !t.customerCode)

  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('') // '_mac-dinh' | mã viện đang tải mẫu
  const [result, setResult] = useState<{ title: string; r: TplUploadResult; code: string | null } | null>(null)
  const [edit, setEdit] = useState<Partial<Vien> | null>(null)
  const [province, setProvince] = useState('')
  const [q, setQ] = useState('')
  const [closed, setClosed] = useState<Record<string, boolean>>({})

  const provinces = uniq(viens.data.map(v => provinceOf(v))).sort(cmpProvince)
  const knownProvinces = uniq(viens.data.map(v => v.province?.trim() || '').filter(Boolean)).sort((a, b) => a.localeCompare(b, 'vi'))
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return viens.data.filter(v => (!province || provinceOf(v) === province) && (!s || `${v.code} ${v.name} ${v.contractNumber ?? ''}`.toLowerCase().includes(s)))
  }, [viens.data, province, q])
  const ownCount = viens.data.filter(v => v.template).length

  async function upload(f: File, v: Vien | null) {
    setError('')
    setNotice('')
    setResult(null)
    setBusy(v?.code ?? '_mac-dinh')
    try {
      const r = await uploadDnttTemplate(f, v?.code ?? null)
      setResult({ title: v ? `Đã lưu mẫu riêng cho ${v.name} (${v.code}).` : 'Đã lưu mẫu mặc định.', r, code: v?.code ?? null })
      await Promise.all([tpls.reload(), viens.reload()])
    } catch (e: any) {
      setError((v ? `${v.name}: ` : '') + e.message)
    } finally {
      setBusy('')
    }
  }

  async function stopTemplate(id: number, label: string) {
    if (!confirm(`Bỏ ${label}? (file vẫn được giữ lại để tra cứu; viện sẽ quay về dùng mẫu mặc định)`)) return
    try {
      await api(`/api/dntt/templates/${id}`, { method: 'DELETE' })
      await Promise.all([tpls.reload(), viens.reload()])
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function removeVien(v: Vien) {
    if (!confirm(`Xóa viện ${v.name} (${v.code}) khỏi danh sách?\nMẫu riêng của viện sẽ ngừng dùng. ${v.docCount ? `${v.docCount} bộ đề nghị đã lập vẫn giữ nguyên trong kho.` : ''}`)) return
    try {
      await api(`/api/dntt/customers/${encodeURIComponent(v.code)}`, { method: 'DELETE' })
      viens.reload()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const toggle = (k: string) => setClosed(c => ({ ...c, [k]: !c[k] }))

  return (
    <div className="space-y-4">
      <PageHeader
        title="Mẫu theo viện"
        desc="Mẫu mặc định dùng cho mọi viện. Viện nào có giấy đề nghị theo mẫu riêng thì tải mẫu đó lên ở đúng dòng của viện — khi lập, hệ thống tự dùng mẫu riêng của viện."
      >
        <Link href="/de-nghi-thanh-toan" className="btn-secondary">🪄 Lập đề nghị</Link>
        <Link href="/de-nghi-thanh-toan/kho" className="btn-secondary">🗂️ Kho đề nghị</Link>
      </PageHeader>

      <Alert>{error}</Alert>
      <Alert kind="ok">{notice}</Alert>
      {result && <TplReportAlert title={result.title} r={result.r} onClose={() => setResult(null)} />}

      {/* ── Mẫu mặc định ── */}
      <div className="card space-y-3">
        <CardHead title="Mẫu mặc định — dùng cho viện chưa có mẫu riêng" onReload={tpls.reload} loading={tpls.loading} />
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          {defTpl ? (
            <div className="space-y-1">
              <p><span className="badge-green">Đang dùng</span> <b>{defTpl.name}</b> <span className="text-slate-500">· tải lên {dmy(defTpl.createdAt)}{defTpl.createdBy ? ` · ${defTpl.createdBy}` : ''}</span></p>
              <p className="flex flex-wrap gap-3">
                <a className="text-blue-700 hover:underline" href={`/api/dntt/templates/${defTpl.id}`}>Tải mẫu có thẻ</a>
                {defTpl.hasSource && <a className="text-blue-700 hover:underline" href={`/api/dntt/templates/${defTpl.id}?f=goc`}>Tải file gốc</a>}
              </p>
            </div>
          ) : (
            <p className="text-amber-700">Chưa có mẫu mặc định — tải lên 1 giấy đề nghị thanh toán (Word) đã điền sẵn của một viện bất kỳ.</p>
          )}
          {canEdit && <UploadButton label={defTpl ? 'Thay mẫu mặc định' : 'Tải mẫu mặc định'} accept=".docx,.doc" busy={busy === '_mac-dinh'} onFile={f => upload(f, null)} />}
        </div>
      </div>

      {/* ── Mẫu riêng theo viện ── */}
      <div className="card space-y-3">
        <CardHead title={<>Mẫu riêng theo viện <span className="ml-2 text-sm font-normal text-slate-500">{viens.data.length} viện · {ownCount} có mẫu riêng</span></>} onReload={viens.reload} loading={viens.loading}>
          <select className="input !w-auto !py-1" value={province} onChange={e => setProvince(e.target.value)}>
            <option value="">Tất cả tỉnh</option>
            {provinces.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <input className="input !w-52 !py-1" placeholder="Tìm mã / tên viện…" value={q} onChange={e => setQ(e.target.value)} />
          {canEdit && <button className="btn-primary !py-1.5" onClick={() => setEdit({})}><Plus size={15} /> Thêm viện</button>}
        </CardHead>

        {!viens.data.length && !viens.loading && (
          <Empty>Chưa có viện nào. Viện tự vào danh sách khi lập đề nghị lần đầu — hoặc bấm “Thêm viện” để thêm trước rồi tải mẫu riêng.</Empty>
        )}
        {!!viens.data.length && !shown.length && <Empty>Không có viện nào khớp bộ lọc.</Empty>}

        {groupBy(shown, v => provinceOf(v), cmpProvince).map(([prov, vs]) => (
          <div key={prov}>
            <button className="flex items-center gap-2 py-1 font-semibold" onClick={() => toggle(prov)}>
              {closed[prov] ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
              <MapPin size={16} className="text-brand-link" /> {prov} <span className="text-xs font-normal text-slate-400">({vs.length} viện)</span>
            </button>
            {!closed[prov] && (
              <div className="overflow-x-auto ml-5 mb-2">
                <table className="w-full text-sm table-fixed min-w-[920px]">
                  <colgroup><col className="w-[33%]" /><col className="w-[15%]" /><col className="w-[21%]" /><col className="w-[11%]" /><col className="w-[20%]" /></colgroup>
                  <thead>
                    <tr className="text-left text-slate-500 border-b whitespace-nowrap">
                      <th className="p-1.5">Viện</th><th className="p-1.5">Hợp đồng</th><th className="p-1.5">Mẫu đang dùng</th><th className="p-1.5 text-right">Đã lập</th><th className="p-1.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {vs.map(v => (
                      <tr key={v.code} className="border-b last:border-0 align-top">
                        <td className="p-1.5">
                          <p>{v.name}</p>
                          <p className="font-mono text-xs text-slate-500">{v.code}</p>
                        </td>
                        <td className="p-1.5 text-xs break-words">
                          {v.contractNumber ? <>{v.contractNumber}<br /><span className="text-slate-500">{v.contractDate ? `ký ${dmy(v.contractDate + 'T00:00:00')}` : 'chưa có ngày ký'}</span></> : <span className="badge-amber">chưa có HĐ</span>}
                        </td>
                        <td className="p-1.5 text-xs">
                          {v.template ? (
                            <div className="space-y-0.5">
                              <p><span className="badge-blue">Mẫu riêng</span> {v.template.name}</p>
                              <p className="text-slate-500">tải lên {dmy(v.template.createdAt)}</p>
                              <p className="flex flex-wrap gap-x-3">
                                <a className="text-blue-700 hover:underline" href={`/api/dntt/templates/${v.template.id}`}>mẫu có thẻ</a>
                                {v.template.hasSource && <a className="text-blue-700 hover:underline" href={`/api/dntt/templates/${v.template.id}?f=goc`}>file gốc</a>}
                                {canEdit && <button className="text-red-600 hover:underline" onClick={() => stopTemplate(v.template!.id, `mẫu riêng của ${v.name}`)}>bỏ mẫu riêng</button>}
                              </p>
                            </div>
                          ) : <span className="text-slate-500">Mẫu mặc định</span>}
                        </td>
                        <td className="p-1.5 text-right text-xs whitespace-nowrap">
                          {v.docCount ? <Link className="text-blue-700 hover:underline" href={`/de-nghi-thanh-toan/kho?q=${encodeURIComponent(v.code)}`}>{v.docCount} bộ</Link> : <span className="text-slate-400">—</span>}
                          {v.lastDocDate && <p className="text-slate-500">gần nhất {dmy(v.lastDocDate)}</p>}
                        </td>
                        <td className="p-1.5">
                          {canEdit && (
                            <div className="flex justify-end items-center gap-2 whitespace-nowrap">
                              <UploadButton small label={v.template ? 'Thay mẫu riêng' : 'Tải mẫu riêng'} accept=".docx,.doc" busy={busy === v.code} onFile={f => upload(f, v)} />
                              <button className="btn-secondary !py-1 !px-2" title="Sửa tên, tỉnh, hợp đồng" onClick={() => setEdit(v)}><Pencil size={13} /></button>
                              <button className="text-red-600 hover:text-red-700 p-1" title="Xóa viện khỏi danh sách" onClick={() => removeVien(v)}><Trash2 size={15} /></button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}

        <details className="text-xs text-slate-600 pt-1">
          <summary className="cursor-pointer select-none">Cách hệ thống dùng mẫu</summary>
          <div className="mt-2 space-y-1">
            <p>Tải lên file Word đã điền sẵn (một giấy đề nghị đã từng gửi). Hệ thống tự tìm các chỗ cần thay — ngày lập, số – ngày hợp đồng, kỳ, tổng tiền, bằng chữ, bảng hóa đơn — và giữ nguyên phần còn lại (tên công ty, tài khoản, người ký, định dạng).</p>
            <p><b>Mẫu mặc định</b>: tên viện sau “Kính gửi” được thay theo từng viện. <b>Mẫu riêng</b>: tên viện giữ nguyên như trong mẫu; nếu viện chưa có số / ngày hợp đồng thì lấy luôn từ mẫu.</p>
            <p>Bảng hóa đơn tách 2 cột “Ký hiệu” và “Số hóa đơn” cũng được. Mẫu không có bảng thì chỉ điền tổng tiền.</p>
            <p>Muốn tự chỉnh: tải “mẫu có thẻ” về, sửa trong Word (giữ nguyên các thẻ trong ngoặc nhọn) rồi tải lên lại.</p>
            <ul className="list-disc pl-5">{DNTT_TAGS.map(([t, d]) => <li key={t}><code>{t}</code> — {d}</li>)}</ul>
          </div>
        </details>
      </div>

      {edit && (
        <VienModal
          init={edit}
          provinces={knownProvinces}
          onClose={() => setEdit(null)}
          onSaved={(code, isNew) => {
            setEdit(null)
            setError('')
            setResult(null)
            setNotice(isNew ? `Đã thêm viện ${code}. Nếu viện có mẫu riêng, bấm “Tải mẫu riêng” ở dòng của viện.` : `Đã lưu thông tin viện ${code}.`)
            viens.reload()
          }}
        />
      )}
    </div>
  )
}
