import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, requireUser } from '@/lib/auth'

// Xóa hóa đơn không ảnh hưởng các file 08A / BBNT đã sinh (file đã lưu riêng, bất biến)
export const DELETE = handle(async (_r: Request, { params }: { params: { id: string } }) => {
  await requireUser('SALE', 'edit')
  await prisma.invoice.delete({ where: { id: Number(params.id) } })
  return NextResponse.json({ ok: true })
})
