/**
 * ruleEngine.ts
 * Đọc NoteRule từ DB → Áp dụng quy tắc tính lũy kế Mục 6 Mẫu 08A
 * và các quy tắc nghiệp vụ đặc thù khác
 */

import { prisma } from '@/lib/prisma'

// ─── Types ───────────────────────────────────────────────────────────────────

export type CumulativeMode =
  | 'PREVIOUS_ONLY'           // Lũy kế = tổng các kỳ trước (không gồm kỳ này)
  | 'INCLUDE_CURRENT'         // Lũy kế = tổng kể cả kỳ này
  | 'BY_PAYMENT_RECEIVED'     // Lũy kế = dựa trên tiền đã về TK
  | 'NONE'                    // Không tính lũy kế

export interface ResolvedRules {
  cumulativeMode:    CumulativeMode
  customAdjustment:  number           // Điều chỉnh cộng thêm/trừ bớt vào lũy kế
  pageBreakMode:     'AUTO' | 'MANUAL' | '4_TABLE'  // Chế độ ngắt trang
  sectionFormat:     Record<string, string>           // Format đặc thù từng mục
  rawRules:          Array<{ id: number; ruleType: string; ruleValue: string; description?: string | null }>
  ruleSnapshotJson:  string
}

// ─── Lấy và giải quyết quy tắc ───────────────────────────────────────────────

/**
 * Lấy quy tắc áp dụng cho một Hospital + TenderPackage (cụ thể hơn > chung hơn)
 * Độ ưu tiên: TenderPackage-specific > Hospital-specific > Global
 */
export async function resolveRules(
  hospitalId: number,
  tenderPackageId?: number
): Promise<ResolvedRules> {

  // Lấy tất cả rule liên quan — sắp xếp theo priority (cao → thấp)
  const rules = await prisma.noteRule.findMany({
    where: {
      isActive: true,
      OR: [
        { hospitalId: null,       tenderPackageId: null },              // Global
        { hospitalId,             tenderPackageId: null },              // Hospital-level
        ...(tenderPackageId
          ? [{ hospitalId, tenderPackageId },                           // Package-level
             { hospitalId: null,  tenderPackageId }]
          : []),
      ],
    },
    orderBy: { priority: 'desc' },
  })

  // ── Defaults ──────────────────────────────────────────────────────────────
  let cumulativeMode:    CumulativeMode = 'INCLUDE_CURRENT'
  let customAdjustment:  number         = 0
  let pageBreakMode:    'AUTO' | 'MANUAL' | '4_TABLE' = '4_TABLE'
  const sectionFormat:  Record<string, string> = {}

  // ── Áp dụng rule theo độ ưu tiên (cao → thấp, rule cao nhất ghi đè) ──────
  // Vì đã sort priority DESC, rule đầu tiên match là rule ưu tiên cao nhất
  const applied = new Set<string>()

  for (const rule of rules) {
    if (rule.ruleType === 'CUMULATIVE_MODE' && !applied.has('CUMULATIVE_MODE')) {
      const val = rule.ruleValue.trim() as CumulativeMode
      if (['PREVIOUS_ONLY','INCLUDE_CURRENT','BY_PAYMENT_RECEIVED','NONE'].includes(val)) {
        cumulativeMode = val
        applied.add('CUMULATIVE_MODE')
      }
    }
    if (rule.ruleType === 'CUMULATIVE_ADJUSTMENT' && !applied.has('CUMULATIVE_ADJUSTMENT')) {
      try {
        const parsed = JSON.parse(rule.ruleValue)
        customAdjustment = parsed.amount ?? 0
        applied.add('CUMULATIVE_ADJUSTMENT')
      } catch {}
    }
    if (rule.ruleType === 'PAGE_BREAK' && !applied.has('PAGE_BREAK')) {
      const val = rule.ruleValue.trim()
      if (['AUTO','MANUAL','4_TABLE'].includes(val)) {
        pageBreakMode = val as typeof pageBreakMode
        applied.add('PAGE_BREAK')
      }
    }
    if (rule.ruleType === 'SECTION_FORMAT') {
      try {
        const parsed = JSON.parse(rule.ruleValue) as Record<string, string>
        Object.assign(sectionFormat, parsed)
      } catch {}
    }
  }

  const result: ResolvedRules = {
    cumulativeMode,
    customAdjustment,
    pageBreakMode,
    sectionFormat,
    rawRules: rules.map(r => ({
      id:          r.id,
      ruleType:    r.ruleType,
      ruleValue:   r.ruleValue,
      description: r.description,
    })),
    ruleSnapshotJson: '',
  }

  result.ruleSnapshotJson = JSON.stringify({
    hospitalId,
    tenderPackageId,
    resolvedAt:     new Date().toISOString(),
    cumulativeMode,
    customAdjustment,
    pageBreakMode,
    rulesApplied:   rules.map(r => r.id),
  }, null, 2)

  return result
}

// ─── Tính lũy kế Mục 6 ───────────────────────────────────────────────────────

export interface CumulativeInput {
  hospitalId:       number
  tenderPackageId?: number
  currentBatchId:   number
  currentAmount:    number       // Thành tiền kỳ này (Mục 5)
  paymentReceived?: number       // Tiền đã về TK (nếu dùng BY_PAYMENT_RECEIVED)
}

export interface CumulativeResult {
  mode:             CumulativeMode
  previousTotal:    number        // Tổng các kỳ trước
  currentAmount:    number        // Kỳ này
  cumulativeTotal:  number        // Lũy kế hiển thị ở Mục 6
  adjustment:       number        // Điều chỉnh thêm/bớt
  breakdown:        Array<{       // Chi tiết từng kỳ
    batchId:   number
    month:     number
    year:      number
    amount:    number
    invoiceNo: string | null
  }>
}

export async function computeCumulative(
  input:    CumulativeInput,
  rules:    ResolvedRules
): Promise<CumulativeResult> {

  // Lấy tất cả SaleBatch đã xử lý trước đó (không tính batch hiện tại)
  const previousBatches = await prisma.saleBatch.findMany({
    where: {
      hospitalId:      input.hospitalId,
      tenderPackageId: input.tenderPackageId,
      id:              { not: input.currentBatchId },
      isFileDeleted:   false,       // Chỉ tính batch chưa bị xóa
    },
    orderBy: [{ batchYear: 'asc' }, { batchMonth: 'asc' }],
    select:  {
      id: true, batchMonth: true, batchYear: true,
      totalAmount: true, invoiceNumber: true,
    },
  })

  const breakdown = previousBatches.map(b => ({
    batchId:   b.id,
    month:     b.batchMonth,
    year:      b.batchYear,
    amount:    b.totalAmount ?? 0,
    invoiceNo: b.invoiceNumber,
  }))

  const previousTotal = breakdown.reduce((s, b) => s + b.amount, 0)

  let cumulativeTotal: number

  switch (rules.cumulativeMode) {
    case 'PREVIOUS_ONLY':
      cumulativeTotal = previousTotal
      break
    case 'INCLUDE_CURRENT':
      cumulativeTotal = previousTotal + input.currentAmount
      break
    case 'BY_PAYMENT_RECEIVED':
      cumulativeTotal = input.paymentReceived ?? (previousTotal + input.currentAmount)
      break
    case 'NONE':
      cumulativeTotal = 0
      break
    default:
      cumulativeTotal = previousTotal + input.currentAmount
  }

  cumulativeTotal += rules.customAdjustment

  return {
    mode:            rules.cumulativeMode,
    previousTotal,
    currentAmount:   input.currentAmount,
    cumulativeTotal,
    adjustment:      rules.customAdjustment,
    breakdown,
  }
}
