// prisma/seed.ts — Dữ liệu mẫu thực tế hệ thống y tế
import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Seeding Medical Contract Manager...')

  // ── Năm ───────────────────────────────────────────────────────────────────
  const year2026 = await prisma.year.upsert({
    where: { year: 2026 }, update: {}, create: { year: 2026 },
  })

  // ── Tỉnh ──────────────────────────────────────────────────────────────────
  const haNoi = await prisma.province.upsert({
    where:  { yearId_name: { yearId: year2026.id, name: 'Hà Nội' } },
    update: {}, create: { yearId: year2026.id, name: 'Hà Nội', code: 'HN' },
  })

  // ── Bệnh viện ─────────────────────────────────────────────────────────────
  const bachMai = await prisma.hospital.upsert({
    where:  { id: 1 },
    update: {},
    create: {
      provinceId:      haNoi.id,
      name:            'Bệnh viện Bạch Mai',
      shortName:       'BM',
      address:         '78 Giải Phóng, Phương Mai, Đống Đa, Hà Nội',
      taxCode:         '0100109106',
      representative:  'PGS.TS. Đào Xuân Cơ',
      position:        'Giám đốc',
      bankAccount:     '102010000123456',
      bankName:        'Vietinbank - CN Hai Bà Trưng',
    },
  })

  // ── Gói thầu ──────────────────────────────────────────────────────────────
  const goiThuoc = await prisma.tenderPackage.upsert({
    where:  { hospitalId_packageCode: { hospitalId: bachMai.id, packageCode: 'GT-01' } },
    update: {},
    create: {
      hospitalId:  bachMai.id,
      packageCode: 'GT-01',
      packageName: 'Gói thầu cung cấp thuốc tân dược 2026',
      category:    'Thuốc',
    },
  })

  // ── Hợp đồng ──────────────────────────────────────────────────────────────
  const contract = await prisma.contract.upsert({
    where:  { tenderPackageId_contractNumber: { tenderPackageId: goiThuoc.id, contractNumber: 'HĐ-01/2026/BM' } },
    update: {},
    create: {
      tenderPackageId:     goiThuoc.id,
      contractNumber:      'HĐ-01/2026/BM',
      signingDate:         new Date('2026-01-10'),
      effectiveDate:       new Date('2026-01-15'),
      expiryDate:          new Date('2026-12-31'),
      totalValue:          8_500_000_000,
      sellerName:          'Công ty TNHH Dược phẩm ABC',
      sellerTaxCode:       '0109876543',
      sellerAddress:       '25 Láng Hạ, Ba Đình, Hà Nội',
      sellerRepresentative:'Nguyễn Văn Minh',
      sellerPosition:      'Giám đốc',
      sellerBankAccount:   '0021001234567',
      sellerBankName:      'Vietcombank - CN Hà Nội',
      buyerName:           'Bệnh viện Bạch Mai',
      buyerTaxCode:        '0100109106',
      buyerAddress:        '78 Giải Phóng, Phương Mai, Đống Đa, Hà Nội',
      buyerRepresentative: 'PGS.TS. Đào Xuân Cơ',
      buyerPosition:       'Giám đốc',
      buyerBankAccount:    '102010000123456',
      buyerBankName:       'Vietinbank - CN Hai Bà Trưng',
    },
  })

  // ── Phụ lục ───────────────────────────────────────────────────────────────
  await prisma.appendix.upsert({
    where:  { contractId_appendixNumber: { contractId: contract.id, appendixNumber: 'PL01/HĐ-01/2026' } },
    update: {},
    create: {
      contractId:         contract.id,
      appendixNumber:     'PL01/HĐ-01/2026',
      signingDate:        new Date('2026-02-20'),
      valueChanged:       false,
      buyerAddressNew:    '78 Giải Phóng, Phương Mai, Đống Đa, Hà Nội (Nhà B1)',
      buyerBankAccountNew:'102010000123456',
      buyerBankNameNew:   'Vietinbank - CN Hai Bà Trưng',
      contentSummary:     'Bổ sung địa chỉ giao hàng chi tiết, bổ sung số tài khoản thụ hưởng',
    },
  })

  // ── Quy tắc nghiệp vụ ────────────────────────────────────────────────────
  // Quy tắc global
  await prisma.noteRule.upsert({
    where:  { id: 1 },
    update: {},
    create: {
      hospitalId:      null,
      tenderPackageId: null,
      ruleType:        'CUMULATIVE_MODE',
      ruleValue:       'INCLUDE_CURRENT',
      description:     'Mặc định toàn hệ thống: lũy kế bao gồm cả kỳ này',
      priority:        0,
      isActive:        true,
    },
  })

  // Quy tắc riêng BV Bạch Mai
  await prisma.noteRule.upsert({
    where:  { id: 2 },
    update: {},
    create: {
      hospitalId:      bachMai.id,
      tenderPackageId: null,
      ruleType:        'CUMULATIVE_MODE',
      ruleValue:       'PREVIOUS_ONLY',
      description:     'BV Bạch Mai: lũy kế chỉ tính các kỳ trước (không gồm kỳ này)',
      priority:        10,
      isActive:        true,
    },
  })

  await prisma.noteRule.upsert({
    where:  { id: 3 },
    update: {},
    create: {
      hospitalId:      bachMai.id,
      tenderPackageId: null,
      ruleType:        'PAGE_BREAK',
      ruleValue:       '4_TABLE',
      description:     'BV Bạch Mai: chia 4 bảng hàng hóa, trang ký tách biệt',
      priority:        10,
      isActive:        true,
    },
  })

  // ── Dữ liệu Sale mẫu ────────────────────────────────────────────────────
  const saleBatch = await prisma.saleBatch.upsert({
    where:  { id: 1 },
    update: {},
    create: {
      hospitalId:      bachMai.id,
      tenderPackageId: goiThuoc.id,
      batchMonth:      3,
      batchYear:       2026,
      invoiceNumber:   'HĐ-00123/2026',
      invoiceDate:     new Date('2026-03-28'),
      totalAmount:     485_250_000,
      status:          'PENDING',
    },
  })

  // Sale items
  const saleItems = [
    { itemCode:'DM001', itemName:'Amoxicillin 500mg', specification:'Hộp 100 viên', unit:'Hộp', quantity:120, unitPrice:85000, vatRate:5, pageGroup:1 },
    { itemCode:'DM002', itemName:'Paracetamol 500mg', specification:'Hộp 100 viên', unit:'Hộp', quantity:200, unitPrice:32000, vatRate:5, pageGroup:1 },
    { itemCode:'DM003', itemName:'Omeprazole 20mg',   specification:'Hộp 30 viên',  unit:'Hộp', quantity: 80, unitPrice:120000,vatRate:5, pageGroup:2 },
    { itemCode:'DM004', itemName:'Metformin 500mg',   specification:'Hộp 60 viên',  unit:'Hộp', quantity: 60, unitPrice:95000, vatRate:5, pageGroup:2 },
    { itemCode:'DM005', itemName:'Amlodipine 5mg',    specification:'Hộp 30 viên',  unit:'Hộp', quantity: 50, unitPrice:145000,vatRate:5, pageGroup:3 },
  ]

  for (const item of saleItems) {
    const amount   = item.quantity * item.unitPrice
    const vatAmt   = amount * item.vatRate / 100
    await prisma.saleItem.upsert({
      where:  { id: saleItems.indexOf(item) + 1 },
      update: {},
      create: {
        saleBatchId:  saleBatch.id,
        itemCode:     item.itemCode,
        itemName:     item.itemName,
        specification:item.specification,
        unit:         item.unit,
        quantity:     item.quantity,
        unitPrice:    item.unitPrice,
        amount,
        vatRate:      item.vatRate,
        vatAmount:    vatAmt,
        totalWithVat: amount + vatAmt,
        pageGroup:    item.pageGroup,
      },
    })
  }

  console.log('✅ Seed hoàn tất!')
  console.log('   - 1 Năm, 1 Tỉnh, 1 Bệnh viện (Bạch Mai)')
  console.log('   - 1 Gói thầu, 1 Hợp đồng, 1 Phụ lục')
  console.log('   - 3 Quy tắc NoteRule (1 global, 2 BV-specific)')
  console.log('   - 1 Đợt Sale T3/2026 với 5 dòng hàng hóa')
}

main()
  .catch(e => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
