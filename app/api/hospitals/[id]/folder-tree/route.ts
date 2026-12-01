import { NextRequest, NextResponse } from 'next/server'
import { buildFolderTree } from '@/lib/engines/snapshotManager'

export async function GET(
  _: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const tree = await buildFolderTree(Number(params.id))
    return NextResponse.json(tree)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
