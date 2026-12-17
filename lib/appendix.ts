// Phụ lục hợp đồng: cái nào là phụ lục thật (ghi vào phần "Căn cứ" của 08A / BBNT),
// cái nào chỉ là bảng giá / danh mục đọc kèm từ chính file hợp đồng.

/** Tên tự đặt khi bảng giá nằm ngay trong file hợp đồng (không phải phụ lục riêng) */
export const OWN_CATALOG = 'Danh mục kèm HĐ'
/** Tên tự đặt khi tải bảng giá riêng mà file không ghi số phụ lục */
export const UNNUMBERED_CATALOG = 'Bảng giá hợp đồng'

/** Phụ lục có ghi vào phần "Căn cứ" không */
export const isBasisAppendix = (a: { appendixNumber: string }) => a.appendixNumber !== OWN_CATALOG && a.appendixNumber !== UNNUMBERED_CATALOG

/** Thứ tự căn cứ: theo ngày ký, cùng ngày thì theo số (01 < 02 < 10) */
export function byBasisOrder(a: { appendixNumber: string; signingDate: Date | string | null }, b: { appendixNumber: string; signingDate: Date | string | null }) {
  const ta = a.signingDate ? +new Date(a.signingDate) : Infinity
  const tb = b.signingDate ? +new Date(b.signingDate) : Infinity
  return ta - tb || a.appendixNumber.localeCompare(b.appendixNumber, 'vi', { numeric: true })
}
