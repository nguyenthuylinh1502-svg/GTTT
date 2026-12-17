// Nhóm dữ liệu theo Tỉnh → Năm cho các trang danh sách (khách hàng, hợp đồng, kho file).

export const NO_PROVINCE = 'Chưa ghi tỉnh'
export const NO_YEAR = 'Chưa có ngày'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const provinceOf = (h: any): string => (typeof h?.province === 'string' && h.province.trim()) || NO_PROVINCE

/** Tỉnh theo ABC, "Chưa ghi tỉnh" xuống cuối */
export const cmpProvince = (a: string, b: string) => Number(a === NO_PROVINCE) - Number(b === NO_PROVINCE) || a.localeCompare(b, 'vi')

/** Năm mới nhất lên trước, "Chưa có ngày" xuống cuối */
export const cmpYear = (a: string, b: string) => Number(a === NO_YEAR) - Number(b === NO_YEAR) || b.localeCompare(a)

/** Gom nhóm giữ thứ tự, rồi sắp xếp theo khóa */
export function groupBy<T>(xs: T[], key: (x: T) => string, cmp?: (a: string, b: string) => number): [string, T[]][] {
  const m = new Map<string, T[]>()
  for (const x of xs) {
    const k = key(x)
    if (!m.has(k)) m.set(k, [])
    m.get(k)!.push(x)
  }
  const out = [...m.entries()]
  return cmp ? out.sort((a, b) => cmp(a[0], b[0])) : out
}

export const uniq = (xs: string[]) => [...new Set(xs)]
