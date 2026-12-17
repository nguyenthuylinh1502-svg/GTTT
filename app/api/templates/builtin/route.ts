// Tải mẫu gốc (có thẻ) về để sửa câu chữ trong Word rồi tải lên làm mẫu riêng.
import { handle, requireAnyOf, DOC_MODULES } from '@/lib/auth'
import { builtinTemplate } from '@/lib/docs/builtinTemplates'
import { downloadResponse } from '@/lib/storage'

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request) => {
  await requireAnyOf(DOC_MODULES)
  const type = new URL(req.url).searchParams.get('type') === 'BBNT' ? 'BBNT' : 'MAU_08A'
  return downloadResponse(await builtinTemplate(type), type === 'BBNT' ? 'Mau goc BBNT.docx' : 'Mau goc 08A.docx')
})
