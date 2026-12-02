// Tích nhanh: đặt cách tính lũy kế chung cho 1 viện (quy tắc cấp viện, không theo HĐ / danh mục).
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { CUM_MODES } from '@/lib/parse/noteRules'
import { str } from '@/lib/upload'

export const PUT = handle(async (req: Request) => {
  await requireUser('QUY_TAC', 'edit')
  const b = await req.json()
  const items: { hospitalId: number; mode: string | null; description?: string }[] = Array.isArray(b.items) ? b.items : [b]
  for (const it of items) {
    const hospitalId = Number(it.hospitalId)
    if (!hospitalId) throw new HttpError(400, 'Thiếu khách hàng')
    if (it.mode && !(CUM_MODES as readonly string[]).includes(it.mode)) throw new HttpError(400, 'Cách tính lũy kế không hợp lệ')
    const where = { hospitalId, contractId: null, category: null }
    const old = await prisma.noteRule.findMany({ where, orderBy: { id: 'asc' } })
    if (!it.mode) {
      await prisma.noteRule.deleteMany({ where })
      continue
    }
    const data = { cumulativeMode: it.mode, isActive: true, ...(str(it.description) ? { description: str(it.description) } : {}) }
    if (old.length) {
      await prisma.noteRule.update({ where: { id: old[0].id }, data })
      if (old.length > 1) await prisma.noteRule.deleteMany({ where: { id: { in: old.slice(1).map(o => o.id) } } })
    } else await prisma.noteRule.create({ data: { hospitalId, ...data } })
  }
  return NextResponse.json({ ok: true, count: items.length })
})
