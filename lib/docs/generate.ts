// Chọn mẫu (riêng của viện > chung > mẫu gốc), điền dữ liệu, lưu file bất biến vào kho.
import { prisma } from '@/lib/prisma'
import { HttpError } from '@/lib/auth'
import { readFile, saveFileUnique } from '@/lib/storage'
import { builtinTemplate } from './builtinTemplates'
import { renderDocx, validateTemplate } from './render'
import { build08AData, buildBBNTData } from './data'

export type DocType = 'MAU_08A' | 'BBNT'

export interface GenerateParams {
  docType: DocType
  contractId: number
  month?: string // 08A, BBNT theo tháng: "2026-03"
  day?: string // BBNT theo ngày: "2026-03-13"
  bbntMode?: 'DAY' | 'MONTH'
  docDate?: string
  invoiceIds?: number[]
}

export async function pickTemplate(hospitalId: number, docType: DocType) {
  // Mẫu của viện → mẫu chung → mẫu gốc. Bỏ qua mẫu không có thẻ {…} hoặc file đã mất.
  const list = [
    ...(await prisma.docTemplate.findMany({ where: { hospitalId, docType, isActive: true }, orderBy: { createdAt: 'desc' } })),
    ...(await prisma.docTemplate.findMany({ where: { hospitalId: null, docType, isActive: true }, orderBy: { createdAt: 'desc' } })),
  ]
  for (const t of list) {
    const buf = await readFile(t.fileKey).catch(() => null)
    if (buf && !validateTemplate(buf)) return { id: t.id as number | null, name: t.name, buf: async () => buf }
  }
  return { id: null, name: 'Mẫu gốc của hệ thống', buf: () => builtinTemplate(docType) }
}

export async function previewData(p: GenerateParams) {
  if (p.docType === 'MAU_08A') {
    if (!p.month) throw new Error('Chưa chọn tháng')
    return build08AData({ contractId: p.contractId, month: p.month, invoiceIds: p.invoiceIds })
  }
  const mode = p.bbntMode ?? 'DAY'
  const period = mode === 'DAY' ? p.day : p.month
  if (!period) throw new Error(mode === 'DAY' ? 'Chưa chọn ngày' : 'Chưa chọn tháng')
  return buildBBNTData({ contractId: p.contractId, mode, period, docDate: p.docDate, invoiceIds: p.invoiceIds })
}

const short = (ym: string) => {
  const [y, m] = ym.split('-')
  return `${Number(m)}.${y.slice(2)}`
}

/** "08a T3.26.docx" | "BBNT 13.3.26.docx" | "BBNT T3.26.docx" */
export function fileNameFor(p: GenerateParams): { fileName: string; period: string } {
  if (p.docType === 'MAU_08A') return { fileName: `08a T${short(p.month!)}.docx`, period: p.month! }
  if ((p.bbntMode ?? 'DAY') === 'MONTH') return { fileName: `BBNT T${short(p.month!)}.docx`, period: p.month! }
  const [y, m, d] = p.day!.split('-')
  return { fileName: `BBNT ${Number(d)}.${Number(m)}.${y.slice(2)}.docx`, period: p.day! }
}

export async function generateDocument(p: GenerateParams, data: Record<string, unknown>, createdBy: string) {
  const contract = await prisma.contract.findUniqueOrThrow({ where: { id: p.contractId }, include: { hospital: true } })
  const tpl = await pickTemplate(contract.hospitalId, p.docType)
  const out = renderDocx(await tpl.buf(), data)
  const { fileName, period } = fileNameFor(p)
  const folderPath = `${contract.hospital.shortName}/${p.docType === 'MAU_08A' ? 'MAU08A' : 'BBNT'}/${period.slice(0, 4)}`
  const saved = await saveFileUnique(`files/${folderPath}`, fileName, out)
  return prisma.generatedDocument.create({
    data: {
      hospitalId: contract.hospitalId,
      docType: p.docType,
      period,
      fileName: saved.fileName,
      folderPath,
      fileKey: saved.key,
      dataJson: JSON.stringify({ params: p, contractNumber: contract.contractNumber, data }),
      templateId: tpl.id,
      createdBy,
    },
  })
}

/** Đọc & kiểm tra tham số từ body request. */
export function readParams(b: any): GenerateParams {
  const docType = b.docType === 'BBNT' ? 'BBNT' : b.docType === 'MAU_08A' ? 'MAU_08A' : null
  const contractId = Number(b.contractId)
  if (!docType || !contractId) throw new HttpError(400, 'Chưa chọn loại mẫu hoặc hợp đồng')
  const ok = (s: unknown, re: RegExp) => (typeof s === 'string' && re.test(s) ? s : undefined)
  return {
    docType,
    contractId,
    month: ok(b.month, /^\d{4}-\d{2}$/),
    day: ok(b.day, /^\d{4}-\d{2}-\d{2}$/),
    bbntMode: b.bbntMode === 'MONTH' ? 'MONTH' : 'DAY',
    docDate: ok(b.docDate, /^\d{4}-\d{2}-\d{2}$/),
    invoiceIds: Array.isArray(b.invoiceIds) ? b.invoiceIds.map(Number).filter(Boolean) : undefined,
  }
}

