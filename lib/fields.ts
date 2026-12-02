// Các trường cho phép ghi từ form — dùng chung giữa các API route.
import { num, str } from '@/lib/upload'

export const HOSPITAL_FIELDS = ['name', 'shortName', 'province', 'budgetCode', 'sourceCode', 'ctmtqgCode', 'taxCode', 'address', 'bankAccount', 'representative', 'repTitle', 'position', 'bbntMode'] as const

export function hospitalData(body: any) {
  const d: Record<string, string | null> = {}
  for (const f of HOSPITAL_FIELDS) if (body[f] !== undefined) d[f] = str(body[f])
  if (d.shortName) d.shortName = d.shortName.replace(/[^A-Za-z0-9_-]/g, '')
  if (d.bbntMode && !['DAY', 'MONTH'].includes(d.bbntMode)) d.bbntMode = 'DAY'
  return d
}

export const CONTRACT_FIELDS = ['contractNumber', 'contractKind', 'category', 'packageName', 'buyerName', 'buyerTaxCode', 'buyerAddress', 'buyerBank', 'buyerRep', 'buyerRepTitle', 'buyerPosition'] as const

export const APPENDIX_FIELDS = ['appendixNumber', 'buyerAddress', 'buyerBank', 'buyerRep', 'buyerRepTitle', 'buyerPosition', 'summary'] as const

export function itemRows(items: any[]) {
  return (Array.isArray(items) ? items : [])
    .filter(i => str(i.itemName) && num(i.unitPrice) != null)
    .map(i => ({
      itemCode: str(i.itemCode),
      itemName: String(i.itemName).trim(),
      activeIngr: str(i.activeIngr),
      specification: str(i.specification),
      packing: str(i.packing),
      unit: str(i.unit),
      quantity: num(i.quantity),
      unitPrice: Number(i.unitPrice),
    }))
}
