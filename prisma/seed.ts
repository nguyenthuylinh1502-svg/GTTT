// Dữ liệu mẫu để chạy thử (tên giả). Chạy: npm run db:seed
// Không tạo tài khoản: lần đầu mở app sẽ có màn hình tạo tài khoản admin bằng số điện thoại.
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  await prisma.company.upsert({
    where: { id: 1 },
    update: {},
    create: {
      name: 'Công ty Cổ phần Dược phẩm Mẫu',
      taxCode: '0100000000',
      address: 'Số 1 Đường Mẫu, Hà Nội',
      phone: '024 0000 0000',
      email: 'lienhe@vidu.vn',
      bankAccount: '0000000000 tại Ngân hàng Mẫu chi nhánh Hà Nội',
      representative: 'Nguyễn Văn A',
      repTitle: 'Ông',
      position: 'Chủ tịch Hội đồng quản trị',
      positionShort: 'Chủ tịch HĐQT',
    },
  })

  if (await prisma.hospital.findUnique({ where: { shortName: 'BVMau' } })) {
    console.log('Dữ liệu mẫu đã có — bỏ qua.')
    return
  }
  const h = await prisma.hospital.create({
    data: {
      name: 'Bệnh viện Đa khoa Mẫu',
      shortName: 'BVMau',
      province: 'Hà Nội',
      budgetCode: '1000000',
      taxCode: '0100000001',
      address: 'Số 2 Đường Mẫu, Hà Nội',
      bankAccount: '3700.0.1000000.00000, Tại: KBNN khu vực I',
      representative: 'Trần Văn B',
      repTitle: 'Ông',
      position: 'Giám đốc',
      bbntMode: 'DAY',
    },
  })
  const c = await prisma.contract.create({
    data: { hospitalId: h.id, contractNumber: 'HD-MAU-01/2026', contractKind: 'Hợp đồng kinh tế', category: 'Thuốc', signingDate: new Date(2026, 0, 15), totalValue: 50_000_000 },
  })
  const cat = await prisma.appendix.create({ data: { contractId: c.id, kind: 'CATALOG', appendixNumber: 'Danh mục kèm HĐ', signingDate: new Date(2026, 0, 15) } })
  const items = await Promise.all(
    [
      { itemName: 'Paracetamol 500mg', unit: 'Viên', unitPrice: 500, quantity: 20000 },
      { itemName: 'Natri clorid 0,9% 500ml', unit: 'Chai', unitPrice: 9_800, quantity: 1000 },
      { itemName: 'Vitamin C 500mg', unit: 'Viên', unitPrice: 300, quantity: 10000 },
    ].map(i => prisma.catalogItem.create({ data: { ...i, contractId: c.id, appendixId: cat.id } })),
  )
  const inv = async (no: string, d: Date, lines: [number, number][]) =>
    prisma.invoice.create({
      data: {
        hospitalId: h.id,
        contractId: c.id,
        invoiceNumber: no,
        invoiceDate: d,
        totalAmount: lines.reduce((s, [i, q]) => s + q * items[i].unitPrice, 0),
        lines: { create: lines.map(([i, q]) => ({ catalogItemId: items[i].id, itemName: items[i].itemName, unit: items[i].unit, quantity: q, unitPrice: items[i].unitPrice, amount: q * items[i].unitPrice })) },
      },
    })
  await inv('0000101', new Date(2026, 1, 10), [[0, 2000], [1, 50]])
  await inv('0000102', new Date(2026, 2, 5), [[0, 1000], [2, 500]])
  await inv('0000103', new Date(2026, 2, 13), [[1, 100]])
  await prisma.noteRule.create({ data: { hospitalId: h.id, cumulativeMode: 'PREVIOUS_ONLY', description: 'BV Mẫu: lũy kế = tổng các đơn trước' } })
  console.log('✅ Đã tạo dữ liệu mẫu: 1 công ty, 1 bệnh viện, 1 hợp đồng, 3 mặt hàng, 3 hóa đơn.')
}

main().finally(() => prisma.$disconnect())
