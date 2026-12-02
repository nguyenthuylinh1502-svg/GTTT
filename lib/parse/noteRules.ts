// Đọc File Note (ghi chú cách tính lũy kế từng viện) → gợi ý quy tắc để người dùng tích xác nhận.
import { normalizeName } from './saleParser'

export const CUM_MODES = ['PREVIOUS_ONLY', 'INCLUDE_CURRENT', 'BY_PAYMENT_RECEIVED', 'NONE'] as const
export type CumMode = (typeof CUM_MODES)[number]

// Viết không dấu, thường — so với dòng đã normalizeName
const KEYWORDS: [CumMode, RegExp][] = [
  ['NONE', /\bkhong (tinh |lay |ghi |can )?luy ke\b|\bluy ke (de )?(trong|0|khong)\b|\bbo trong luy ke\b/],
  ['BY_PAYMENT_RECEIVED', /\btien (da )?ve\b|\b(theo |da )?thanh toan( ve)?\b|\bve tai khoan\b|\bda chuyen khoan\b|\btien nhan\b|\bda tra\b/],
  ['INCLUDE_CURRENT', /\b(gom |tinh |cong )?ca (don|ky|dot|lan|hoa don) (nay|hien tai)\b|\bbao gom (don|ky|dot) nay\b|\bcong (don|ky) nay\b|\bgom ky nay\b|\btinh luon\b/],
  ['PREVIOUS_ONLY', /\b(cac )?(don|ky|dot|hoa don|lan) truoc\b|\bkhong (gom|tinh|cong) (don|ky|dot) nay\b|\btru (don|ky) nay\b/],
]

export function detectMode(line: string): CumMode | null {
  const n = normalizeName(line)
  for (const [m, re] of KEYWORDS) if (re.test(n)) return m
  return null
}

/** Các cách gọi 1 viện: tên đầy đủ, bỏ chữ "bệnh viện/TTYT", tên viết tắt */
function aliases(h: { name: string; shortName: string }) {
  const n = normalizeName(h.name)
  const core = n.replace(/^(benh vien|bv|trung tam y te|ttyt)( da khoa| dk)?( huyen| tinh| thi xa| thanh pho| khu vuc)?\s+/, '')
  return [n, core, normalizeName(h.shortName), 'bv ' + core, 'ttyt ' + core].filter(a => a.length >= 3)
}

export interface NoteSuggestion {
  hospitalId: number
  hospitalName: string
  mode: CumMode
  line: string
}

export function suggestRules(text: string, hospitals: { id: number; name: string; shortName: string }[]) {
  const lines = text.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const out = new Map<number, NoteSuggestion>()
  const unmatched: string[] = []
  const al = hospitals.map(h => ({ h, a: aliases(h) }))
  let lastHospitals: typeof hospitals = []
  for (const line of lines) {
    const n = ' ' + normalizeName(line) + ' '
    const found = al.filter(x => x.a.some(a => n.includes(' ' + a + ' '))).map(x => x.h)
    const mode = detectMode(line)
    // Dòng chỉ có tên viện → cách tính có thể nằm ở dòng kế tiếp
    const targets = found.length ? found : lastHospitals
    if (found.length) lastHospitals = found
    if (!mode) continue
    if (!targets.length) {
      unmatched.push(line)
      continue
    }
    for (const h of targets) if (!out.has(h.id) || found.length) out.set(h.id, { hospitalId: h.id, hospitalName: h.name, mode, line })
    if (!found.length) lastHospitals = []
  }
  return { suggestions: [...out.values()], unmatched }
}
