import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const hospitalId  = searchParams.get('hospitalId')
  const docType     = searchParams.get('docType')
  const year        = searchParams.get('year')
  const folderPath  = searchParams.get('folderPath')

  const snapshots = await prisma.generatedDocumentSnapshot.findMany({
    where: {
      ...(hospitalId  ? { hospitalId: Number(hospitalId) }     : {}),
      ...(docType     ? { documentType: docType }              : {}),
      ...(year        ? { documentYear: Number(year) }         : {}),
      ...(folderPath  ? { folderPath }                         : {}),
    },
    orderBy: [{ documentYear: 'desc' }, { documentMonth: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true, fileName: true, folderPath: true, fileUrl: true,
      documentType: true, documentYear: true, documentMonth: true,
      documentDate: true, createdAt: true, createdBy: true,
      saleBatchId: true,
      saleBatch: {
        select: { id: true, batchMonth: true, batchYear: true, isFileDeleted: true },
      },
    },
  })
  return NextResponse.json(snapshots)
}
