// Gom dữ liệu từ DB → bộ thẻ để điền vào mẫu 08A / BBNT.
// Kết quả được hiển thị cho người dùng xem / sửa trước khi sinh file.
import { prisma } from '@/lib/prisma'
import { properName } from '@/lib/importDocs'
import { isBasisAppendix, byBasisOrder } from '@/lib/appendix'
import { fmtDate, fmtDateLong, fmtMoney, fmtQty, moneyToWords } from '@/lib/format'

export type CumulativeMode = 'PREVIOUS_ONLY' | 'INCLUDE_CURRENT' | 'BY_PAYMENT_RECEIVED' | 'NONE'
export const CUMULATIVE_LABEL: Record<CumulativeMode, string> = {
  PREVIOUS_ONLY: 'Tổng các đơn trước (không gồm kỳ này)',
  INCLUDE_CURRENT: 'Tổng các đơn trước + cả kỳ này',
  BY_PAYMENT_RECEIVED: 'Theo tiền đã về tài khoản',
  NONE: 'Không tính (để 0)',
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)
export function monthRange(ym: string): [Date, Date] {
  const [y, m] = ym.split('-').map(Number)
  return [new Date(y, m - 1, 1), new Date(y, m, 0, 23, 59, 59, 999)]
}
const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-')
  return `${m}/${y}`
}

/** "41214 và 41215 ngày 27/10/2026; 41300 ngày 28/10/2026" — gộp hóa đơn cùng ngày */
function invoiceRefs(invoices: { invoiceNumber: string; invoiceDate: Date }[]) {
  const by = new Map<string, string[]>()
  for (const i of invoices) {
    const d = fmtDate(i.invoiceDate)
    by.set(d, [...(by.get(d) ?? []), i.invoiceNumber])
  }
  const join = (a: string[]) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' và ' + a[a.length - 1])
  return [...by].map(([d, ns]) => `${join(ns)} ngày ${d}`).join('; ')
}

// ─── Thông tin chung: HĐ + phụ lục + hai bên ─────────────────────────────────

async function contractContext(contractId: number, asOf: Date) {
  const contract = await prisma.contract.findUniqueOrThrow({
    where: { id: contractId },
    include: { hospital: true, appendices: { orderBy: { signingDate: 'asc' } } },
  })
  const company = await prisma.company.findUnique({ where: { id: 1 } })
  const h = contract.hospital
  const warnings: string[] = []
  if (!company?.name) warnings.push('Chưa nhập thông tin công ty (bên bán) — vào Cài đặt › Thông tin công ty.')

  // Bên mua: HĐ → nếu trống lấy từ hồ sơ khách hàng → phụ lục sửa đổi gần nhất (đã ký trước ngày lập) ghi đè
  const buyer = {
    // HĐ ghi tên IN HOA → dùng cách viết thường (tên khách hàng); thẻ *_ten_hoa vẫn in hoa
    name: contract.buyerName && contract.buyerName === contract.buyerName.toLocaleUpperCase('vi') ? properName(contract.buyerName, [h.name, contract.extractedText ?? ''].join('\n')) : contract.buyerName || h.name,
    taxCode: contract.buyerTaxCode || h.taxCode || '',
    address: contract.buyerAddress || h.address || '',
    bank: contract.buyerBank || h.bankAccount || '',
    rep: contract.buyerRep || h.representative || '',
    repTitle: contract.buyerRepTitle || h.repTitle || '',
    position: contract.buyerPosition || h.position || '',
  }
  if (!contract.signingDate) warnings.push(`Hợp đồng ${contract.contractNumber} chưa có ngày ký — mở hợp đồng, bấm "Sửa" để nhập.`)
  // Phụ lục sửa đổi chưa có ngày ký: vẫn áp dụng (coi như đã ký) và nhắc nhập ngày
  const amendments = contract.appendices.filter(a => a.kind === 'AMENDMENT' && (!a.signingDate || a.signingDate <= endOfDay(asOf)))
  for (const a of amendments) if (!a.signingDate) warnings.push(`Phụ lục ${a.appendixNumber} chưa có ngày ký.`)
  // Căn cứ: mọi phụ lục thật (sửa đổi / bổ sung danh mục…) đã ký trước ngày lập — có phụ lục mới thì tự thêm dòng
  const basis = contract.appendices.filter(a => isBasisAppendix(a) && (!a.signingDate || a.signingDate <= endOfDay(asOf))).sort(byBasisOrder)
  for (const a of basis) if (!a.signingDate && a.kind !== 'AMENDMENT') warnings.push(`Phụ lục ${a.appendixNumber} chưa có ngày ký — dòng "Căn cứ" sẽ thiếu ngày.`)
  let currentValue = contract.totalValue
  for (const a of amendments) {
    if (a.buyerAddress) buyer.address = a.buyerAddress
    if (a.buyerBank) buyer.bank = a.buyerBank
    if (a.buyerRep) buyer.rep = a.buyerRep
    if (a.buyerRepTitle) buyer.repTitle = a.buyerRepTitle
    if (a.buyerPosition) buyer.position = a.buyerPosition
    if (a.newValue != null) currentValue = a.newValue
  }

  const data = {
    ten_benh_vien: h.name,
    ma_don_vi: h.budgetCode ?? '',
    ma_nguon: h.sourceCode ?? '',
    ma_ctmtqg: h.ctmtqgCode ?? '',
    loai_hop_dong: contract.contractKind || 'Hợp đồng',
    so_hop_dong: contract.contractNumber,
    ngay_hop_dong: fmtDate(contract.signingDate),
    ngay_hop_dong_chu: fmtDateLong(contract.signingDate),
    gia_tri_hop_dong: fmtMoney(contract.totalValue),
    gia_tri_hien_hanh: fmtMoney(currentValue),
    co_dieu_chinh: currentValue !== contract.totalValue,
    phu_luc: basis.map(a => ({
      so: a.appendixNumber,
      ngay: fmtDate(a.signingDate),
      ngay_chu: fmtDateLong(a.signingDate),
      gia_tri_moi: a.newValue != null ? fmtMoney(a.newValue) : '',
    })),
    ben_mua_ten: buyer.name,
    ben_mua_ten_hoa: buyer.name.toLocaleUpperCase('vi'),
    ben_mua_mst: buyer.taxCode,
    ben_mua_dia_chi: buyer.address,
    ben_mua_tai_khoan: buyer.bank,
    ben_mua_xung_ho: buyer.repTitle,
    ben_mua_dai_dien: buyer.rep,
    ben_mua_chuc_vu: buyer.position,
    ben_ban_ten: company?.name ?? '',
    ben_ban_ten_hoa: (company?.name ?? '').toLocaleUpperCase('vi'),
    ben_ban_mst: company?.taxCode ?? '',
    ben_ban_dia_chi: company?.address ?? '',
    ben_ban_dien_thoai: company?.phone ?? '',
    ben_ban_email: company?.email ?? '',
    ben_ban_tai_khoan: company?.bankAccount ?? '',
    ben_ban_xung_ho: company?.repTitle ?? '',
    ben_ban_dai_dien: company?.representative ?? '',
    ben_ban_chuc_vu: company?.position ?? '',
    ben_ban_chuc_vu_ky: company?.positionShort || company?.position || '',
  }
  return { contract, hospital: h, data, warnings }
}

// ─── Quy tắc lũy kế (File Note) ──────────────────────────────────────────────

/** Ưu tiên: theo hợp đồng > theo viện + danh mục > theo viện > quy tắc chung > mặc định. */
export async function resolveCumulativeMode(hospitalId: number, contractId: number, category: string | null) {
  const rules = await prisma.noteRule.findMany({
    where: { isActive: true, OR: [{ hospitalId }, { hospitalId: null }] },
  })
  const score = (r: (typeof rules)[number]) => {
    if (r.contractId && r.contractId !== contractId) return -1
    if (r.category && r.category !== category) return -1
    return (r.contractId ? 8 : 0) + (r.category ? 4 : 0) + (r.hospitalId ? 2 : 0)
  }
  const best = rules.map(r => ({ r, s: score(r) })).filter(x => x.s >= 0).sort((a, b) => b.s - a.s)[0]
  return {
    mode: (best?.r.cumulativeMode as CumulativeMode) ?? 'PREVIOUS_ONLY',
    rule: best ? best.r.description || `Quy tắc #${best.r.id}` : 'Mặc định (chưa có quy tắc riêng cho viện này)',
  }
}

/** Lũy kế Mục 6 của 1 hợp đồng tại kỳ [from, to].
 *  Lũy kế đầu kỳ (nhập tay) luôn được cộng (trừ khi "Không lũy kế").
 *  PREVIOUS_ONLY = đầu kỳ + hóa đơn trước kỳ; INCLUDE_CURRENT = + cả kỳ này; BY_PAYMENT_RECEIVED = đầu kỳ + tiền đã về đến hết kỳ. */
export async function computeCumulative(
  contract: { id: number; hospitalId: number; category: string | null; openingCumulative: number | null; cumulativeBaseDate?: Date | null },
  from: Date,
  to: Date,
  current?: number,
) {
  const { mode, rule } = await resolveCumulativeMode(contract.hospitalId, contract.id, contract.category)
  // Mốc: lũy kế đã gồm mọi hóa đơn/tiền về đến hết ngày base → chỉ cộng tiếp phần phát sinh SAU mốc
  const base = contract.cumulativeBaseDate ?? null
  const after = base ? { gt: base } : {}
  const sumInv = async (w: object) => (await prisma.invoice.aggregate({ _sum: { totalAmount: true }, where: { contractId: contract.id, ...w } }))._sum.totalAmount ?? 0
  const [prevAfterBase, cur, paid, backInRange] = await Promise.all([
    sumInv({ invoiceDate: { ...after, lt: from } }),
    current == null ? sumInv({ invoiceDate: { gte: from, lte: to } }) : Promise.resolve(current),
    prisma.payment.aggregate({ _sum: { amount: true }, where: { hospitalId: contract.hospitalId, OR: [{ contractId: contract.id }, { contractId: null }], paidDate: { ...after, lte: to } } }),
    // Làm lại 1 tháng CŨ hơn mốc: lùi mốc lại bằng cách trừ các hóa đơn từ đầu tháng đó đến mốc
    base && from <= base ? sumInv({ invoiceDate: { gte: from, lte: base } }) : Promise.resolve(0),
  ])
  const opening = (contract.openingCumulative ?? 0) - backInRange
  const prevInvoices = prevAfterBase
  const currentInvoices = cur
  const paidTotal = paid._sum.amount ?? 0
  const cumulative =
    mode === 'PREVIOUS_ONLY' ? opening + prevInvoices
    : mode === 'INCLUDE_CURRENT' ? opening + prevInvoices + currentInvoices
    : mode === 'BY_PAYMENT_RECEIVED' ? opening + paidTotal
    : 0
  return { mode, rule, opening, base, prevInvoices, currentInvoices, paidTotal, cumulative }
}

// ─── MẪU 08A (theo tháng) ────────────────────────────────────────────────────

export async function build08AData(opts: { contractId: number; month: string; invoiceIds?: number[] }) {
  const [from, to] = monthRange(opts.month)
  const ctx = await contractContext(opts.contractId, to)
  const { contract, hospital } = ctx
  const warnings = [...ctx.warnings]

  const invoices = await prisma.invoice.findMany({
    where: opts.invoiceIds?.length
      ? { id: { in: opts.invoiceIds }, contractId: contract.id }
      : { contractId: contract.id, invoiceDate: { gte: from, lte: to } },
    orderBy: [{ invoiceDate: 'asc' }, { invoiceNumber: 'asc' }],
  })
  if (!invoices.length) warnings.push(`Không có hóa đơn nào của hợp đồng này trong tháng ${monthLabel(opts.month)}.`)
  const current = invoices.reduce((s, i) => s + i.totalAmount, 0)

  // Mục 6 — lũy kế (dùng chung với trang Lũy kế)
  const cum = await computeCumulative(contract, from, to, current)
  const { mode, rule } = cum
  const cumulative = cum.cumulative
  if (!cum.prevInvoices && !cum.opening && mode !== 'NONE' && contract.signingDate && contract.signingDate < new Date(from.getFullYear(), from.getMonth() - 1, 1))
    warnings.push(
      `Lũy kế Mục 6 đang = 0: app chưa có hóa đơn nào của HĐ này trước tháng ${monthLabel(opts.month)} (HĐ ký ${fmtDate(contract.signingDate)}). ` +
        'Nếu đã bán trước đó: tải file Sale từ đầu hợp đồng, hoặc nhập "Lũy kế đầu kỳ" ở mục Lũy kế / trang hợp đồng.',
    )

  // Mục 5 — căn cứ BBNT theo ngày hoặc theo tháng (cài đặt của từng viện)
  const days = [...new Set(invoices.map(i => fmtDate(i.invoiceDate)))]
  const canCuBbnt =
    hospital.bbntMode === 'MONTH' || !days.length
      ? `tháng ${monthLabel(opts.month)}`
      : days.length === 1
        ? `ngày ${days[0]}`
        : `các ngày ${days.join(', ')}`

  const data = {
    ...ctx.data,
    ky: `tháng ${monthLabel(opts.month)}`,
    ngay_lap: fmtDate(invoices.at(-1)?.invoiceDate ?? monthRange(opts.month)[1]),
    ngay_lap_dai: fmtDateLong(invoices.at(-1)?.invoiceDate ?? monthRange(opts.month)[1]),
    hoa_don_can_cu: invoiceRefs(invoices),
    can_cu_bbnt: canCuBbnt,
    hoa_don: invoices.map((inv, i) => ({
      stt: String(i + 1),
      noi_dung: `Hóa đơn số ${inv.invoiceNumber} ngày ${fmtDate(inv.invoiceDate)}`,
      dvt: '',
      so_luong: '',
      don_gia: '',
      thanh_tien: fmtMoney(inv.totalAmount),
    })),
    tong_so: fmtMoney(current),
    luy_ke_truoc: fmtMoney(cumulative),
    luy_ke_tam_ung: '0',
    luy_ke_truc_tiep: fmtMoney(cumulative),
    du_tam_ung: '0',
    de_nghi: fmtMoney(current),
    de_nghi_tam_ung: '0',
    de_nghi_truc_tiep: fmtMoney(current),
    bang_chu: moneyToWords(current),
  }
  return {
    data,
    warnings,
    info: { hospitalId: hospital.id, hospitalShortName: hospital.shortName, cumulativeMode: mode, cumulativeRule: rule, invoiceIds: invoices.map(i => i.id) },
  }
}

// ─── BBNT (theo ngày hóa đơn hoặc gộp theo tháng) ────────────────────────────

export async function buildBBNTData(opts: { contractId: number; mode: 'DAY' | 'MONTH'; period: string; docDate?: string; invoiceIds?: number[] }) {
  const [from, to] =
    opts.mode === 'MONTH' ? monthRange(opts.period) : [startOfDay(new Date(opts.period + 'T00:00:00')), endOfDay(new Date(opts.period + 'T00:00:00'))]
  const ctx = await contractContext(opts.contractId, to)
  const warnings = [...ctx.warnings]

  const invoices = await prisma.invoice.findMany({
    where: opts.invoiceIds?.length
      ? { id: { in: opts.invoiceIds }, contractId: opts.contractId }
      : { contractId: opts.contractId, invoiceDate: { gte: from, lte: to } },
    include: { lines: { include: { catalogItem: true }, orderBy: { id: 'asc' } } },
    orderBy: [{ invoiceDate: 'asc' }, { invoiceNumber: 'asc' }],
  })
  if (!invoices.length) warnings.push('Không có hóa đơn nào trong kỳ đã chọn.')

  // Gộp dòng cùng mặt hàng + cùng đơn giá (BBNT theo tháng có nhiều hóa đơn)
  type Row = { ma: string; ten: string; quy_cach: string; ham_luong: string; hoat_chat: string; dang_bao_che: string; sdk: string; nha_sx: string; nuoc_sx: string; dvt: string; qty: number; price: number; amount: number }
  const rows = new Map<string, Row>()
  for (const inv of invoices) {
    for (const l of inv.lines) {
      const c = l.catalogItem
      if (!c) warnings.push(`HĐ ${inv.invoiceNumber}: "${l.itemName}" không khớp danh mục phụ lục — đang dùng tên/ĐVT/giá từ file Sale.`)
      const key = c ? `c${c.id}` : `${l.itemName}|${l.unitPrice}`
      const row = rows.get(key) ?? {
        ma: c?.itemCode ?? l.itemCode ?? '',
        ten: c?.itemName ?? l.itemName,
        quy_cach: c?.packing ?? c?.specification ?? '',
        ham_luong: c?.specification ?? '',
        hoat_chat: c?.activeIngr ?? '',
        dang_bao_che: c?.dosageForm ?? '',
        sdk: c?.regNumber ?? '',
        nha_sx: c?.manufacturer ?? '',
        nuoc_sx: c?.country ?? '',
        dvt: c?.unit ?? l.unit ?? '',
        qty: 0,
        // Giá mua theo hợp đồng (danh mục phụ lục); chỉ dùng giá Sale khi mặt hàng không có trong HĐ
        price: c?.unitPrice ?? l.unitPrice,
        amount: 0,
      }
      row.qty += l.quantity
      row.amount = Math.round(row.qty * row.price)
      rows.set(key, row)
    }
  }
  const total = invoices.reduce((s, i) => s + i.totalAmount, 0)
  const linesTotal = [...rows.values()].reduce((s, r) => s + r.amount, 0)
  if (invoices.length && Math.abs(linesTotal - total) >= 1) {
    warnings.push(`Tổng theo giá hợp đồng (${fmtMoney(linesTotal)}) khác tổng tiền hóa đơn Sale (${fmtMoney(total)}). BBNT in theo giá hợp đồng — kiểm tra lại giá trong hóa đơn hoặc bảng giá.`)
  }

  const docDate = opts.docDate
    ? new Date(opts.docDate + 'T00:00:00')
    : opts.mode === 'DAY'
      ? from
      : invoices.at(-1)?.invoiceDate ?? to
  const data = {
    ...ctx.data,
    ngay_bbnt: fmtDate(docDate),
    ngay_bbnt_chu: `ngày ${fmtDate(docDate)}`,
    hoa_don_can_cu: invoiceRefs(invoices),
    ngay_lap: fmtDate(docDate),
    ngay_lap_dai: fmtDateLong(docDate),
    hang: [...rows.values()].map((r, i) => ({
      stt: String(i + 1),
      ma: r.ma,
      ten: r.ten,
      quy_cach: r.quy_cach,
      ham_luong: r.ham_luong,
      hoat_chat: r.hoat_chat,
      dang_bao_che: r.dang_bao_che,
      sdk: r.sdk,
      nha_sx: r.nha_sx,
      nuoc_sx: r.nuoc_sx,
      dvt: r.dvt,
      so_luong: fmtQty(r.qty),
      don_gia: fmtMoney(r.price),
      thanh_tien: fmtMoney(r.amount),
    })),
    // Tổng theo bảng (SL × giá hợp đồng) — khớp với các dòng in ra
    tong: fmtMoney(linesTotal || total),
    bang_chu: moneyToWords(linesTotal || total),
    so_ban: '04',
    moi_ben_giu: '02',
  }
  return {
    data,
    warnings: [...new Set(warnings)],
    info: { hospitalId: ctx.hospital.id, hospitalShortName: ctx.hospital.shortName, docDate: fmtDate(docDate), invoiceIds: invoices.map(i => i.id) },
  }
}
