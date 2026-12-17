import { NextResponse } from 'next/server'
import { handle, requireUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const GET = handle(async () => NextResponse.json(await requireUser(undefined, 'view', true)))
