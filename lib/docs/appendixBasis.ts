// Phần "Căn cứ" của 08A / BBNT: tự thêm 1 dòng cho mỗi phụ lục hợp đồng.
// Mẫu học từ file của khách thường chỉ có dòng "Căn cứ Hợp đồng số …" → khi sinh file, chèn ngay sau dòng đó
// vòng lặp {#phu_luc}…{/phu_luc} chép đúng định dạng dòng hợp đồng. Không có phụ lục → không thêm gì.
import { applyEdits, paraText, PARA, type Edit } from './autoTemplate'

/** Dòng căn cứ phụ lục ghi cứng (học từ file đã điền) — bỏ đi, máy tự sinh theo dữ liệu phụ lục */
export const STATIC_APPENDIX_LINE = /^\s*(?:\d{1,2}\s*[.)]\s*)?Căn\s*cứ\s*(?:vào\s*)?(?:các\s*)?Phụ\s*lục/iu
const CONTRACT_LINE = /^\s*(?:\d{1,2}\s*[.)]\s*)?Căn\s*cứ\s*(?:vào\s*)?(?:Hợp\s*đồng|\{loai_hop_dong\})/iu
const enc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Đoạn chỉ chứa 1 thẻ vòng lặp (docxtemplater paragraphLoop sẽ bỏ đoạn này khi sinh) */
const tagPara = (pPr: string, tag: string) => `<w:p>${pPr}<w:r><w:t>${tag}</w:t></w:r></w:p>`

/** Sao chép đoạn: bỏ đánh số tự động, bookmark, mã đoạn (tránh trùng / nhảy số mục) */
const cleanClone = (p: string) =>
  p.replace(/<w:numPr>[\s\S]*?<\/w:numPr>/g, '')
    .replace(/<w:bookmark(?:Start|End)\b[^>]*\/>/g, '')
    .replace(/\s+w14:(?:paraId|textId)="[^"]*"/g, '')

/** Câu căn cứ phụ lục dựng từ câu căn cứ hợp đồng: đổi chữ "Hợp đồng … số" → "Phụ lục hợp đồng số", thẻ HĐ → thẻ phụ lục */
function appendixLine(p: string): string {
  const t = paraText(p)
  const edits: Edit[] = []
  const lead = t.match(/^\s*\d{1,2}\s*[.)]\s*/) // "4. " — dòng phụ lục không đánh số
  if (lead) edits.push({ s: 0, e: lead[0].length, tag: '' })
  const kind = /(?:Hợp\s*đồng|\{loai_hop_dong\})[^{;]*?số\s*:?\s*(?=\{so_hop_dong\})/iu.exec(t)
  if (!kind) return ''
  edits.push({ s: kind.index, e: kind.index + kind[0].length, tag: 'Phụ lục hợp đồng số ' })
  // Mệnh đề giá trị HĐ ("; giá trị hợp đồng đã ký: … đồng") → bỏ, kết câu bằng ";"
  const val = /\s*[;,]?\s*(?:và\s+)?giá\s*trị[^{]*\{gia_tri_[a-z_]+\}/iu.exec(t)
  const cutFrom = val && val.index > kind.index ? val.index : t.length
  if (cutFrom < t.length) edits.push({ s: cutFrom, e: t.length, tag: ';' })
  for (const [from, to] of [['{so_hop_dong}', '{so}'], ['{ngay_hop_dong_chu}', '{ngay_chu}'], ['{ngay_hop_dong}', '{ngay}']]) {
    let i = t.indexOf(from)
    while (i >= 0) {
      if (i < cutFrom) edits.push({ s: i, e: i + from.length, tag: to })
      i = t.indexOf(from, i + from.length)
    }
  }
  return applyEdits(cleanClone(p), edits)
}

/** Chèn vòng lặp phụ lục vào document.xml nếu mẫu chưa có. Trả về xml mới (giữ nguyên nếu không tìm thấy dòng hợp đồng). */
export function injectAppendixBasis(xml: string): string {
  const paras = [...xml.matchAll(PARA)].map(m => ({ x: m[0], at: m.index!, t: paraText(m[0]) }))
  if (paras.some(p => /\{#\s*phu_luc\s*\}/.test(p.t))) return xml
  const isContract = (p: { t: string }) => p.t.includes('{so_hop_dong}') && !STATIC_APPENDIX_LINE.test(p.t)
  const target = paras.find(p => isContract(p) && CONTRACT_LINE.test(p.t)) ?? paras.find(p => isContract(p) && /Căn\s*cứ/iu.test(p.t))
  if (!target) return xml
  const pl = appendixLine(target.x)
  const pPr = cleanClone(target.x.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] ?? '')
  const body = pl || (() => {
    const rPr = target.x.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] ?? ''
    return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${enc('Căn cứ Phụ lục hợp đồng số {so} {ngay_chu} giữa {ben_mua_ten} và {ben_ban_ten};')}</w:t></w:r></w:p>`
  })()
  const block = tagPara(pPr, '{#phu_luc}') + body + tagPara(pPr, '{/phu_luc}')
  // Ghép lại: bỏ các dòng căn cứ phụ lục ghi cứng, chèn khối mới ngay sau dòng hợp đồng
  let out = '', pos = 0
  for (const p of paras) {
    out += xml.slice(pos, p.at)
    pos = p.at + p.x.length
    if (STATIC_APPENDIX_LINE.test(p.t)) continue
    out += p.x
    if (p === target) out += block
  }
  return out + xml.slice(pos)
}
