import { NextResponse } from 'next/server'
import { handle, requireAdmin } from '@/lib/auth'
import { BACKUP_DIR, createBackup, listBackups } from '@/lib/backup'

export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  await requireAdmin()
  return NextResponse.json({ dir: BACKUP_DIR, backups: listBackups() })
})

export const POST = handle(async () => {
  await requireAdmin()
  return NextResponse.json(await createBackup('tay'), { status: 201 })
})
