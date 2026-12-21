// Sửa / xóa 1 viện của Đề nghị thanh toán. Xóa viện: ngừng mẫu riêng của viện, các bộ đã lập vẫn giữ trong kho.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { CODE_RE, readCustomer } from '@/lib/dntt/service'

export const dynamic = 'force-dynamic'

type Ctx = { params: { code: string } }

function codeOf(params: Ctx['params']) {
  let code = params.code
  try {
    code = decodeURIComponent(code)
  } catch {}
  if (!CODE_RE.test(code)) throw new HttpError(400, 'Mã khách không hợp lệ')
  return code
}

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  await requireUser('DE_NGHI_TT', 'edit')
  const code = codeOf(params)
  const c = readCustomer(await req.json(), code)
  if (!(await prisma.dnttCustomer.findUnique({ where: { code } }))) throw new HttpError(404, `Không có viện mã ${code}`)
  const { code: _c, ...data } = c
  await prisma.dnttCustomer.update({ where: { code }, data })
  return NextResponse.json({ ok: true })
})

export const DELETE = handle(async (_r: Request, { params }: Ctx) => {
  await requireUser('DE_NGHI_TT', 'edit')
  const code = codeOf(params)
  if (!(await prisma.dnttCustomer.findUnique({ where: { code } }))) throw new HttpError(404, `Không có viện mã ${code}`)
  await prisma.$transaction([
    prisma.dnttTemplate.updateMany({ where: { customerCode: code, isActive: true }, data: { isActive: false } }),
    prisma.dnttCustomer.delete({ where: { code } }),
  ])
  return NextResponse.json({ ok: true })
})
