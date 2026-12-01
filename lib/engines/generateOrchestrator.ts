/**
 * generateOrchestrator.ts
 * Điều phối toàn bộ luồng sinh biểu mẫu:
 * 1. Lấy và merge HĐ + PL
 * 2. Resolve quy tắc từ NoteRule
 * 3. Tính lũy kế Mục 6 (nếu 08A)
 * 4. Build .docx
 * 5. Lưu Snapshot bất biến
 */

import { prisma }                        from '@/lib/prisma'
import { mergeContractWithLatestAppendix } from './contractMerger'
import { resolveRules, computeCumulative } from './ruleEngine'
import { build08A, buildBBNT }           from './docxBuilder'
import { createSnapshot, type DocumentType } from './snapshotManager'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface GenerateRequest {
  saleBatchId:    number
  documentType:   DocumentType
  documentDate:   Date           // Ngày cụ thể (cho BBBG) hoặc ngày cuối tháng (cho 08A)
  bbntRef?:       string         // Số biên bản (cho 08A)
  createdBy?:     string
}

export interface GenerateResult {
  success:    boolean
  snapshotId: number
  fileName:   string
  fileUrl:    string
  error?:     string
}

// ─── Main orchestrator ────────────────────────────────────────────────────────

export async function generateDocument(req: GenerateRequest): Promise<GenerateResult> {
  try {
    // ── 1. Lấy SaleBatch + Hospital + TenderPackage ───────────────────────
    const batch = await prisma.saleBatch.findUniqueOrThrow({
      where:   { id: req.saleBatchId },
      include: {
        hospital:      { select: { id: true, name: true, shortName: true } },
        tenderPackage: { select: { id: true, packageCode: true, packageName: true } },
        items:         true,
      },
    })

    if (batch.isFileDeleted) {
      return { success: false, snapshotId: 0, fileName: '', fileUrl: '',
        error: 'File sale đã bị xóa. Không thể tạo tài liệu mới từ batch này.' }
    }

    const hospitalId       = batch.hospitalId
    const tenderPackageId  = batch.tenderPackageId ?? undefined
    const hospitalShortName = batch.hospital.shortName ?? batch.hospital.name.substring(0, 6)

    // ── 2. Merge HĐ + PL ─────────────────────────────────────────────────
    if (!tenderPackageId) {
      return { success: false, snapshotId: 0, fileName: '', fileUrl: '',
        error: 'SaleBatch không gắn với TenderPackage nào. Không thể tạo tài liệu.' }
    }

    const contractInfo = await mergeContractWithLatestAppendix(tenderPackageId)
    if (!contractInfo) {
      return { success: false, snapshotId: 0, fileName: '', fileUrl: '',
        error: 'Không tìm thấy Hợp đồng cho gói thầu này.' }
    }

    // ── 3. Resolve quy tắc ────────────────────────────────────────────────
    const rules = await resolveRules(hospitalId, tenderPackageId)

    // ── 4. Build file .docx ───────────────────────────────────────────────
    let fileBuffer: Buffer
    const totalAmount = batch.totalAmount
      ?? batch.items.reduce((s, i) => s + (i.totalWithVat ?? i.amount), 0)

    const saleBatchData = {
      batchMonth:    batch.batchMonth,
      batchYear:     batch.batchYear,
      batchDate:     batch.batchDate,
      invoiceNumber: batch.invoiceNumber,
      invoiceDate:   batch.invoiceDate,
      totalAmount,
    }

    if (req.documentType === 'MAU_08A') {
      // Tính lũy kế Mục 6
      const cumulative = await computeCumulative({
        hospitalId,
        tenderPackageId,
        currentBatchId: batch.id,
        currentAmount:  totalAmount,
      }, rules)

      fileBuffer = await build08A({
        contractInfo,
        saleBatch:  saleBatchData,
        items:      batch.items,
        cumulative,
        bbntDate:   req.documentDate,
        bbntRef:    req.bbntRef ?? `BBNT-${batch.batchMonth}/${batch.batchYear}`,
      })

      // ── 5. Tạo Snapshot ────────────────────────────────────────────────
      const snapshot = await createSnapshot({
        hospitalId,
        hospitalShortName,
        saleBatchId:   batch.id,
        documentType:  'MAU_08A',
        documentDate:  req.documentDate,
        documentMonth: batch.batchMonth,
        documentYear:  batch.batchYear,
        contractInfo,
        rules,
        cumulative,
        inputData: {
          saleBatchId:    batch.id,
          batchMonth:     batch.batchMonth,
          batchYear:      batch.batchYear,
          totalAmount,
          cumulativeMode: rules.cumulativeMode,
          itemCount:      batch.items.length,
        },
        fileBuffer,
        createdBy: req.createdBy,
      })

      return { success: true, ...snapshot }

    } else {
      // BBNT hoặc BBBG
      fileBuffer = await buildBBNT({
        contractInfo,
        saleBatch:    saleBatchData,
        items:        batch.items,
        documentDate: req.documentDate,
        documentType: req.documentType === 'BBNT' ? 'BBNT' : 'BBBG',
      })

      const snapshot = await createSnapshot({
        hospitalId,
        hospitalShortName,
        saleBatchId:  batch.id,
        documentType: req.documentType,
        documentDate: req.documentDate,
        documentMonth: batch.batchMonth,
        documentYear:  batch.batchYear,
        contractInfo,
        rules,
        inputData: {
          saleBatchId:  batch.id,
          batchMonth:   batch.batchMonth,
          batchYear:    batch.batchYear,
          totalAmount,
          itemCount:    batch.items.length,
        },
        fileBuffer,
        createdBy: req.createdBy,
      })

      return { success: true, ...snapshot }
    }

  } catch (err: any) {
    console.error('[generateDocument] Error:', err)
    return {
      success:    false,
      snapshotId: 0,
      fileName:   '',
      fileUrl:    '',
      error:      err?.message ?? 'Lỗi không xác định',
    }
  }
}
