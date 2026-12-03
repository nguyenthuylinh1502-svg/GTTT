// Chọn cách tính lũy kế riêng cho 1 hợp đồng (ưu tiên cao nhất). mode = null → bỏ, dùng quy tắc của viện.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { CUM_MODES } from '@/lib/parse/noteRules'

export const PUT = handle(async (req: Request) => {
  await requireUser('QUY_TAC', 'edit')
  const b = await req.json()
  const c = await prisma.contract.findUniqueOrThrow({ where: { id: Number(b.contractId) } })
  if (b.mode && !(CUM_MODES as readonly string[]).includes(b.mode)) throw new HttpError(400, 'Cách tính không hợp lệ')
  const where = { contractId: c.id, category: null }
  if (!b.mode) {
    await prisma.noteRule.deleteMany({ where })
    return NextResponse.json({ ok: true })
  }
  const old = await prisma.noteRule.findFirst({ where })
  if (old) await prisma.noteRule.update({ where: { id: old.id }, data: { cumulativeMode: b.mode, isActive: true } })
  else await prisma.noteRule.create({ data: { hospitalId: c.hospitalId, contractId: c.id, cumulativeMode: b.mode, description: `Chọn ở mục Lũy kế cho HĐ ${c.contractNumber}` } })
  return NextResponse.json({ ok: true })
})
