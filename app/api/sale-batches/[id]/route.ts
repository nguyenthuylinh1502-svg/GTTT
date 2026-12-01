import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(
  _: NextRequest,
  { params }: { params: { id: string } }
) {
  const batch = await prisma.saleBatch.findUniqueOrThrow({
    where:   { id: Number(params.id) },
    include: { items: { orderBy: { id: 'asc' } } },
  })
  return NextResponse.json(batch)
}

/** Soft-delete file Sale: đánh dấu isFileDeleted=true, GIỮ NGUYÊN dữ liệu và snapshots */
export async function DELETE(
  _: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const batch = await prisma.saleBatch.update({
      where: { id: Number(params.id) },
      data:  {
        isFileDeleted:    true,
        deletedAt:        new Date(),
        uploadedFileUrl:  null,  // Xóa reference đến file vật lý
        uploadedFileKey:  null,
      },
    })
    return NextResponse.json({
      success: true,
      message: 'File sale đã được đánh dấu xóa. Toàn bộ snapshot kết quả đã tạo vẫn được giữ nguyên.',
      batchId: batch.id,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
