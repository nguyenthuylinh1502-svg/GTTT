/**
 * contractMerger.ts
 * Engine hợp nhất thông tin Hợp đồng + Phụ lục mới nhất
 * Áp dụng logic: Thông tin PL gần nhất ghi đè thông tin HĐ gốc
 * nếu PL có thay đổi (địa chỉ bên mua, số TK, người đại diện...)
 */

import { prisma } from '@/lib/prisma'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface MergedParty {
  name:            string
  taxCode:         string | null
  address:         string | null
  representative:  string | null
  position:        string | null
  bankAccount:     string | null
  bankName:        string | null
}

export interface MergedContractInfo {
  // Thông tin HĐ gốc
  contractId:       number
  contractNumber:   string
  signingDate:      Date
  effectiveDate:    Date | null
  expiryDate:       Date | null
  originalValue:    number       // Giá trị HĐ gốc
  currentValue:     number       // Giá trị hiện hành (sau PL mới nhất)
  valueChanged:     boolean

  // Phụ lục
  appendices: Array<{
    id:            number
    appendixNumber: string
    signingDate:   Date
    valueChanged:  boolean
    adjustedValue: number | null
    contentSummary: string | null
  }>
  latestAppendix: {
    id:            number
    appendixNumber: string
    signingDate:   Date
    adjustedValue: number | null
  } | null

  // Bên bán (không thay đổi theo PL thông thường)
  seller: MergedParty

  // Bên mua (ghi đè theo PL gần nhất nếu có thay đổi)
  buyer: MergedParty

  // Snapshot JSON — dùng lưu vào GeneratedDocumentSnapshot
  snapshotJson: string
}

// ─── Main function ────────────────────────────────────────────────────────────

/**
 * Lấy và hợp nhất thông tin HĐ + PL mới nhất cho một TenderPackage
 */
export async function mergeContractWithLatestAppendix(
  tenderPackageId: number
): Promise<MergedContractInfo | null> {

  // Lấy HĐ mới nhất (một gói thầu có thể ký lại HĐ mới)
  const contract = await prisma.contract.findFirst({
    where:   { tenderPackageId },
    include: {
      appendices: { orderBy: { signingDate: 'asc' } },
    },
    orderBy: { signingDate: 'desc' },
  })

  if (!contract) return null

  const appendices = contract.appendices
  const latestAppendix = appendices.length > 0
    ? appendices[appendices.length - 1]
    : null

  // ── Giá trị hiện hành ─────────────────────────────────────────────────────
  // Tính từ PL có giá trị điều chỉnh gần nhất
  const latestValueChangePL = [...appendices]
    .reverse()
    .find(a => a.valueChanged && a.adjustedValue !== null)

  const currentValue = latestValueChangePL?.adjustedValue ?? contract.totalValue
  const valueChanged = currentValue !== contract.totalValue

  // ── Thông tin bên mua — merge với PL gần nhất nếu có thay đổi ────────────
  const buyer: MergedParty = {
    name:           contract.buyerName,
    taxCode:        contract.buyerTaxCode,
    address:        contract.buyerAddress,
    representative: contract.buyerRepresentative,
    position:       contract.buyerPosition,
    bankAccount:    contract.buyerBankAccount,
    bankName:       contract.buyerBankName,
  }

  // Áp dụng thay đổi từ phụ lục (theo thứ tự thời gian — PL sau ghi đè PL trước)
  for (const appendix of appendices) {
    if (appendix.buyerAddressNew)     buyer.address        = appendix.buyerAddressNew
    if (appendix.buyerBankAccountNew) buyer.bankAccount    = appendix.buyerBankAccountNew
    if (appendix.buyerBankNameNew)    buyer.bankName       = appendix.buyerBankNameNew
    if (appendix.buyerRepNew)         buyer.representative = appendix.buyerRepNew
    if (appendix.buyerRepPositionNew) buyer.position       = appendix.buyerRepPositionNew
  }

  // ── Snapshot ──────────────────────────────────────────────────────────────
  const result: MergedContractInfo = {
    contractId:     contract.id,
    contractNumber: contract.contractNumber,
    signingDate:    contract.signingDate,
    effectiveDate:  contract.effectiveDate,
    expiryDate:     contract.expiryDate,
    originalValue:  contract.totalValue,
    currentValue,
    valueChanged,
    appendices: appendices.map(a => ({
      id:             a.id,
      appendixNumber: a.appendixNumber,
      signingDate:    a.signingDate,
      valueChanged:   a.valueChanged,
      adjustedValue:  a.adjustedValue,
      contentSummary: a.contentSummary,
    })),
    latestAppendix: latestAppendix
      ? {
          id:             latestAppendix.id,
          appendixNumber: latestAppendix.appendixNumber,
          signingDate:    latestAppendix.signingDate,
          adjustedValue:  latestAppendix.adjustedValue,
        }
      : null,
    seller: {
      name:           contract.sellerName,
      taxCode:        contract.sellerTaxCode,
      address:        contract.sellerAddress,
      representative: contract.sellerRepresentative,
      position:       contract.sellerPosition,
      bankAccount:    contract.sellerBankAccount,
      bankName:       contract.sellerBankName,
    },
    buyer,
    snapshotJson: '', // điền sau
  }

  result.snapshotJson = JSON.stringify({
    contractId:     result.contractId,
    contractNumber: result.contractNumber,
    signingDate:    result.signingDate,
    originalValue:  result.originalValue,
    currentValue:   result.currentValue,
    valueChanged:   result.valueChanged,
    seller:         result.seller,
    buyer:          result.buyer,
    appendicesCount: appendices.length,
    latestAppendix:  result.latestAppendix,
    mergedAt:        new Date().toISOString(),
  }, null, 2)

  return result
}

/**
 * Lấy thông tin tóm tắt danh sách phụ lục để hiển thị trong Mục 4 Mẫu 08A
 * Format: "Căn cứ phụ lục số [X] ngày [ngày] ký kèm theo hợp đồng..."
 */
export function buildAppendixSection4Text(
  appendices: MergedContractInfo['appendices'],
  currentValue: number
): string {
  if (appendices.length === 0) return ''

  const lines: string[] = []
  for (const a of appendices) {
    const dateStr = formatDate(a.signingDate)
    if (a.valueChanged && a.adjustedValue) {
      lines.push(
        `Phụ lục số ${a.appendixNumber} ngày ${dateStr} ` +
        `điều chỉnh giá trị hợp đồng thành ${formatCurrency(a.adjustedValue)}`
      )
    } else {
      lines.push(`Phụ lục số ${a.appendixNumber} ngày ${dateStr}`)
    }
  }
  return lines.join('\n')
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return `${d.getDate().toString().padStart(2, '0')}/${
    (d.getMonth() + 1).toString().padStart(2, '0')}/${d.getFullYear()}`
}

export function formatDateShort(date: Date | string, year2Digit = true): string {
  const d = typeof date === 'string' ? new Date(date) : date
  const y = year2Digit ? String(d.getFullYear()).slice(-2) : d.getFullYear()
  return `${d.getDate()}.${d.getMonth() + 1}.${y}`
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(value) + ' đồng'
}

export function formatCurrencyNumber(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(value)
}
