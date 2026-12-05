// Chấm công GP: lấy toàn bộ dữ liệu 1 tháng (file đầu vào, bảng công đã áp sửa tay) / lưu quy tắc của tháng
import { NextResponse } from 'next/server'
import { handle, HttpError, requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { assertEditable, buildGrid, monthYear, COLOR_OPTIONS, getPeriod, periodRules, SLOTS, SYMBOLS, type StoredResult } from '@/lib/chamcong/service'
import { DEFAULT_RULES } from '@/lib/chamcong/engine'

export const dynamic = 'force-dynamic'


export const GET = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'view')
  const { month, year } = monthYear(new URL(req.url).searchParams)
  const p = await prisma.ccPeriod.findUnique({ where: { year_month: { year, month } }, include: { files: { orderBy: { createdAt: 'asc' } }, overrides: true } })
  const grid = p ? buildGrid(p) : []
  const res: StoredResult | null = p?.result ? JSON.parse(p.result) : null
  const lastFile = p?.files.reduce((m, f) => Math.max(m, +f.createdAt), 0) ?? 0
  const lastOv = p?.overrides.reduce((m, o) => Math.max(m, +o.updatedAt), 0) ?? 0
  return NextResponse.json({
    month, year,
    period: p ? { id: p.id, status: p.status, approvedAt: p.approvedAt, approvedBy: p.approvedBy, computedAt: p.computedAt, editedAt: lastOv || null } : null,
    stale: !!p && (!p.computedAt || lastFile > +p.computedAt),
    files: (p?.files ?? []).map(f => ({ id: f.id, kind: f.kind, fileName: f.fileName, size: f.size, info: f.info, uploadedBy: f.uploadedBy, createdAt: f.createdAt })),
    slots: SLOTS,
    grid,
    warnings: res?.warnings ?? [],
    prevSource: res?.prevSource ?? '',
    counts: res?.counts ?? null,
    rules: periodRules(p?.rules),
    defaultRules: DEFAULT_RULES,
    symbols: SYMBOLS,
    colors: COLOR_OPTIONS,
  })
})

export const PUT = handle(async (req: Request) => {
  await requireUser('CHAM_CONG', 'edit')
  const body = await req.json()
  const { month, year } = monthYear(body)
  const p = (await getPeriod(month, year))!
  assertEditable(p)
  const r = body.rules ?? {}
  const clean: Record<string, unknown> = {}
  for (const [k, def] of Object.entries(DEFAULT_RULES)) {
    if (!(k in r)) continue
    const v = r[k]
    if (typeof def === 'number' && v !== '' && !isNaN(Number(v))) clean[k] = Number(v)
    else if (typeof def === 'boolean') clean[k] = !!v
    else if (typeof def === 'string' && /^\d{1,2}:\d{2}$/.test(String(v))) clean[k] = String(v)
    else if (Array.isArray(def)) clean[k] = (Array.isArray(v) ? v : String(v).split(/[,;\n]/)).map((x: unknown) => String(x).trim()).filter(Boolean)
  }
  await prisma.ccPeriod.update({ where: { id: p.id }, data: { rules: JSON.stringify(clean) } })
  return NextResponse.json({ ok: true, rules: periodRules(JSON.stringify(clean)) })
})
