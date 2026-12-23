// File kiểm tra call: mọi call máy đã xử lý + đạt / không đạt giờ + loại call (VP / nhà riêng có lý do hay không)
// + bảng đếm giống pivot chấm tay + công theo ngày, kèm hướng dẫn và quy tắc đã dùng — để ai cũng đối chiếu được.
import * as XLSX from 'xlsx'
import { DEFAULT_RULES, type CallCheck } from './engine'
import { KIND_LABEL, type FileKind } from './parsers'
import { guideSections } from './guide'
import type { GridRow, StoredResult } from './service'
import { RG_LABEL } from './reasons'

const THU = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7']
const KIND_NAME: Record<string, string> = { KH: 'KH', VP: 'VP', NR: 'Nhà riêng', BO: 'Không tính' }

function sheet(rows: (string | number | null)[][], widths: number[], filter = true): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(rows)
  ws['!cols'] = widths.map(w => ({ wch: w }))
  if (filter && rows.length > 1) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }) }
  return ws
}

export function buildCallCheckXlsx(res: StoredResult, grid: GridRow[], files: { kind: string; fileName: string; info: string | null }[]): Buffer {
  const { month, year } = res
  const N = new Date(year, month, 0).getDate()
  const rules = { ...DEFAULT_RULES, ...(res.rulesUsed?.base ?? {}) }
  const changes = res.rulesUsed?.changes ?? []
  const gridBy = new Map(grid.map(g => [g.code, g]))
  const isNew = Object.values(res.calls).some(byDay => Object.values(byDay).some(cs => cs.some(c => c.length >= 8)))
  const wb = XLSX.utils.book_new()

  // 1. Hướng dẫn + nguồn dữ liệu + quy tắc
  const g: (string | number | null)[][] = [[`FILE KIỂM TRA CHẤM CÔNG GP — THÁNG ${month}/${year}`], [`Máy xuất lúc ${new Date().toLocaleString('vi-VN')}`], []]
  if (!isNew) g.push(['⚠ Kết quả tính từ bản cũ, chưa có cột đạt / không đạt — bấm "Tính lại" trên web rồi xuất lại file này.'], [])
  g.push(['FILE ĐẦU VÀO MÁY ĐÃ DÙNG'])
  for (const f of files) g.push([`• ${KIND_LABEL[f.kind as FileKind] ?? f.kind}: ${f.fileName}${f.info ? ` (${f.info})` : ''}`])
  g.push([])
  for (const s of guideSections(rules, changes)) {
    g.push([s.title.toUpperCase()])
    s.items.forEach((it, i) => g.push([`${i + 1}. ${it}`]))
    g.push([])
  }
  g.push(['CÁC SHEET TRONG FILE'], ['• Call tổng — mỗi dòng 1 call: loại call, trạng thái duyệt, đạt / không đạt giờ, có được tính không, lý do.'], ['• Check theo giờ — đếm call đạt giờ + được tính theo NV × buổi × ngày (giống pivot "check call theo giờ").'], ['• Số call — đếm call được tính theo NV × buổi × ngày.'], ['• Công theo ngày — máy chấm gì, ô cuối cùng (sau sửa tay) và lý do.'])
  XLSX.utils.book_append_sheet(wb, sheet(g, [160], false), 'Hướng dẫn')

  // 2. Call tổng
  const head = ['Mã NV', 'Tên nhân viên', 'Nhóm', 'Ngày', 'Thứ', 'Giờ', 'Buổi', 'Nơi check (tên tổ chức)', 'Loại gốc', 'Loại call', 'Trạng thái duyệt', 'Trạng thái check (giờ)', 'Được tính', 'Làm buổi có công', 'Lý do / ghi chú', 'Máy chấm ô ngày', 'Ô sau sửa tay']
  const rows: (string | number | null)[][] = [head]
  const cnt = new Map<string, { on: number; all: number }>() // code|AM|day
  for (const e of res.employees) {
    const byDay = res.calls[e.emp.code] ?? {}
    const gr = gridBy.get(e.emp.code)
    for (let d = 1; d <= N; d++) {
      const dow = new Date(year, month - 1, d).getDay()
      for (const c of (byDay[d] ?? []) as CallCheck[]) {
        const [t, org, kind, status, label, inTime, counted, why] = c
        const ses = Number(t.slice(0, 2)) < 12 ? 'AM' : 'PM'
        const hasNew = c.length >= 8
        rows.push([
          e.emp.code, e.emp.name, e.emp.group, `${String(d).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`, THU[dow], t, ses, org, KIND_NAME[kind] ?? kind,
          hasNew ? label : '', status, hasNew ? (inTime ? 'Đạt' : 'Không đạt') : '', hasNew ? (counted ? 'Có' : 'Không') : '',
          hasNew && inTime && counted && dow !== 0 && !(dow === 6 && ses === 'PM') ? 'Có' : '', hasNew ? why : '',
          e.days[d - 1]?.v ?? '', gr?.days[d - 1]?.v ?? '',
        ])
        if (hasNew && counted) {
          const k = `${e.emp.code}|${ses}|${d}`
          const o = cnt.get(k) ?? { on: 0, all: 0 }
          o.all++
          if (inTime) o.on++
          cnt.set(k, o)
        }
      }
    }
  }
  XLSX.utils.book_append_sheet(wb, sheet(rows, [9, 24, 26, 11, 7, 7, 6, 40, 10, 22, 14, 12, 10, 10, 60, 10, 10]), 'Call tổng')

  // 3 + 4. Bảng đếm theo NV × buổi × ngày (giống pivot chấm tay)
  const days = Array.from({ length: N }, (_, i) => i + 1)
  const pivot = (pick: (o: { on: number; all: number }) => number) => {
    const out: (string | number | null)[][] = [['Mã NV', 'Tên nhân viên', 'Buổi', ...days.map(d => `${d} ${THU[new Date(year, month - 1, d).getDay()]}`), 'Tổng']]
    for (const e of res.employees) for (const ses of ['AM', 'PM']) {
      const vals = days.map(d => { const o = cnt.get(`${e.emp.code}|${ses}|${d}`); return o ? pick(o) || null : null })
      out.push([e.emp.code, e.emp.name, ses === 'AM' ? 'Sáng' : 'Chiều', ...vals, vals.reduce<number>((s, v) => s + (v ?? 0), 0)])
    }
    return sheet(out, [9, 24, 6, ...days.map(() => 6), 7])
  }
  XLSX.utils.book_append_sheet(wb, pivot(o => o.on), 'Check theo giờ')
  XLSX.utils.book_append_sheet(wb, pivot(o => o.all), 'Số call')

  // 5. Công theo ngày
  const cd: (string | number | null)[][] = [['Mã NV', 'Tên nhân viên', 'Ngày', 'Thứ', 'Call team', 'Call tính công', 'Sáng: call đầu', 'Chiều: call đầu', 'Máy chấm', 'Lý do sáng', 'Lý do chiều', 'Ô sau sửa tay', 'Sửa tay', 'Lý do sửa', 'Máy chấm vì sao']]
  for (const e of res.employees) {
    const gr = gridBy.get(e.emp.code)
    for (let d = 1; d <= N; d++) {
      const c = e.days[d - 1]
      if (!c) continue
      const gd = gr?.days[d - 1]
      const sat = /\/2$/.test(c.v) // thứ 7: chỉ buổi sáng
      cd.push([e.emp.code, e.emp.name, `${String(d).padStart(2, '0')}/${String(month).padStart(2, '0')}`, THU[new Date(year, month - 1, d).getDay()], c.team ?? '', c.calls ?? 0, c.am?.first ?? '', c.pm?.first ?? '', c.v,
        c.rg?.am ? RG_LABEL[c.rg.am] : sat && c.rg?.pm ? RG_LABEL[c.rg.pm] : '', !sat && c.rg?.pm ? RG_LABEL[c.rg.pm] : '', gd?.v ?? c.v, gd?.edited ? 'Có' : '', gd?.edited ? gd.reason ?? '' : '', c.why.join(' ; ')])
    }
  }
  XLSX.utils.book_append_sheet(wb, sheet(cd, [9, 24, 7, 7, 10, 8, 9, 9, 9, 20, 20, 10, 7, 30, 120]), 'Công theo ngày')

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}
