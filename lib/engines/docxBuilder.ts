/**
 * docxBuilder.ts
 * Xuất file .docx chuẩn:
 *  - Khổ A4, lề trái 1.18in (1701 dxa), phải/trên/dưới 0.79in (1138 dxa)
 *  - Hỗ trợ Mẫu 08A và BBNT/BBBG
 *  - Ngắt trang bảo vệ: nội dung + trang ký tách riêng
 *  - Bảng hàng hóa chia thành 4 bảng theo pageGroup
 */

import {
  Document, Packer, Paragraph, Table, TableRow, TableCell,
  TextRun, AlignmentType, WidthType, BorderStyle,
  PageBreak, SectionType, HeadingLevel,
  convertInchesToTwip, UnderlineType,
  TableLayoutType,
} from 'docx'
import type { MergedContractInfo } from './contractMerger'
import type { CumulativeResult }   from './ruleEngine'
import type { SaleItem }           from '@prisma/client'
import { formatDate, formatDateShort, formatCurrencyNumber } from './contractMerger'

// ─── Constants — lề chuẩn ────────────────────────────────────────────────────
const MARGIN_LEFT   = 1701   // 1.18 inch in dxa (twips)
const MARGIN_RIGHT  = 1138   // 0.79 inch
const MARGIN_TOP    = 1138
const MARGIN_BOTTOM = 1138

const PAGE_MARGINS = {
  top:    MARGIN_TOP,
  right:  MARGIN_RIGHT,
  bottom: MARGIN_BOTTOM,
  left:   MARGIN_LEFT,
}

// Font tiêu chuẩn văn bản hành chính VN
const FONT = 'Times New Roman'
const FONT_SIZE_BODY  = 26  // 13pt (half-points)
const FONT_SIZE_SMALL = 24  // 12pt
const FONT_SIZE_TITLE = 28  // 14pt

// ─── Helper: TextRun factories ────────────────────────────────────────────────

function txt(text: string, opts: {
  bold?: boolean; italic?: boolean; size?: number; underline?: boolean
  color?: string
} = {}): TextRun {
  return new TextRun({
    text,
    bold:      opts.bold,
    italics:   opts.italic,
    size:      opts.size ?? FONT_SIZE_BODY,
    font:      FONT,
    color:     opts.color,
    underline: opts.underline ? { type: UnderlineType.SINGLE } : undefined,
  })
}

function para(children: TextRun[], align: AlignmentType = AlignmentType.LEFT, spacing = 160): Paragraph {
  return new Paragraph({
    children,
    alignment: align,
    spacing:   { after: spacing, line: 300 },
    style:     'Normal',
  })
}

function emptyLine(count = 1): Paragraph[] {
  return Array.from({ length: count }, () =>
    new Paragraph({ children: [txt('')], spacing: { after: 80, line: 240 } })
  )
}

// ─── Helper: Table builder ────────────────────────────────────────────────────

function makeCell(
  content: string | TextRun[],
  opts: {
    bold?: boolean; align?: AlignmentType; shade?: string
    colSpan?: number; width?: number; vAlign?: 'top' | 'center' | 'bottom'
  } = {}
): TableCell {
  const runs = typeof content === 'string'
    ? [txt(content, { bold: opts.bold, size: FONT_SIZE_SMALL })]
    : content
  return new TableCell({
    children: [new Paragraph({
      children:  runs,
      alignment: opts.align ?? AlignmentType.LEFT,
      spacing:   { after: 60, line: 276 },
    })],
    columnSpan: opts.colSpan,
    shading:    opts.shade ? { fill: opts.shade, type: 'clear' } : undefined,
    verticalAlign: opts.vAlign as any,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
  })
}

// ─── Helper: Tính tổng tiền từ SaleItem ──────────────────────────────────────

function computeTotals(items: SaleItem[]) {
  const subtotal   = items.reduce((s, i) => s + i.amount, 0)
  const vatTotal   = items.reduce((s, i) => s + (i.vatAmount ?? 0), 0)
  const grandTotal = items.reduce((s, i) => s + (i.totalWithVat ?? i.amount), 0)
  return { subtotal, vatTotal, grandTotal }
}

// ═══════════════════════════════════════════════════════════════════════════════
// BUILD MẪU 08A
// ═══════════════════════════════════════════════════════════════════════════════

export interface Build08AInput {
  contractInfo:  MergedContractInfo
  saleBatch:     {
    batchMonth:    number
    batchYear:     number
    invoiceNumber: string | null
    invoiceDate:   Date | null
    totalAmount:   number
  }
  items:         SaleItem[]
  cumulative:    CumulativeResult
  bbntDate:      Date                 // Ngày BBNT
  bbntRef:       string               // Số biên bản nghiệm thu
}

export async function build08A(input: Build08AInput): Promise<Buffer> {
  const { contractInfo, saleBatch, cumulative, bbntDate, bbntRef } = input
  const { seller, buyer, appendices } = contractInfo
  const monthYear = `tháng ${saleBatch.batchMonth} năm ${saleBatch.batchYear}`
  const hasAppendix = appendices.length > 0

  // ── SECTION 1: Nội dung chính ─────────────────────────────────────────────
  const contentChildren: (Paragraph | Table)[] = [
    // Tiêu đề
    para([txt('PHIẾU ĐỀ NGHỊ THANH TOÁN', { bold: true, size: FONT_SIZE_TITLE })], AlignmentType.CENTER, 100),
    para([txt(`(Mẫu số 08A — ${monthYear.toUpperCase()})`, { italic: true, size: FONT_SIZE_SMALL })], AlignmentType.CENTER, 200),

    // Mục 1: Bên mua
    para([txt('1. BÊN MUA:', { bold: true })]),
    para([txt(`Tên đơn vị: ${buyer.name}`)]),
    para([txt(`Địa chỉ: ${buyer.address ?? '...'} `)]),
    para([txt(`Mã số thuế: ${buyer.taxCode ?? '...'} `)]),
    para([txt(`Số tài khoản: ${buyer.bankAccount ?? '...'} `)]),
    para([txt(`Tại ngân hàng: ${buyer.bankName ?? '...'} `)]),
    ...emptyLine(1),

    // Mục 2: Bên bán
    para([txt('2. BÊN BÁN:', { bold: true })]),
    para([txt(`Tên đơn vị: ${seller.name}`)]),
    para([txt(`Địa chỉ: ${seller.address ?? '...'} `)]),
    para([txt(`Mã số thuế: ${seller.taxCode ?? '...'} `)]),
    para([txt(`Số tài khoản: ${seller.bankAccount ?? '...'} `)]),
    para([txt(`Tại ngân hàng: ${seller.bankName ?? '...'} `)]),
    ...emptyLine(1),

    // Mục 3: Căn cứ hợp đồng
    para([txt('3. CĂN CỨ HỢP ĐỒNG:', { bold: true })]),
    para([txt(
      `Hợp đồng số ${contractInfo.contractNumber} ngày ${formatDate(contractInfo.signingDate)}, ` +
      `trị giá ${formatCurrencyNumber(contractInfo.originalValue)} đồng.`
    )]),
    ...emptyLine(1),

    // Mục 4: Phụ lục (nếu có)
    ...(hasAppendix
      ? [
          para([txt('4. PHỤ LỤC HỢP ĐỒNG:', { bold: true })]),
          ...appendices.map(a => para([txt(
            `- Phụ lục số ${a.appendixNumber} ngày ${formatDate(a.signingDate)}` +
            (a.valueChanged && a.adjustedValue
              ? `, điều chỉnh giá trị hợp đồng thành ${formatCurrencyNumber(a.adjustedValue)} đồng`
              : ' (không thay đổi giá trị hợp đồng)'
            )
          )])),
          ...emptyLine(1),
        ]
      : [
          para([txt('4. PHỤ LỤC HỢP ĐỒNG:', { bold: true })]),
          para([txt('Không có phụ lục kèm theo.')]),
          ...emptyLine(1),
        ]
    ),

    // Mục 5: Đợt nghiệm thu
    para([txt('5. ĐỢT NGHIỆM THU:', { bold: true })]),
    para([txt(`Biên bản nghiệm thu số ${bbntRef} ngày ${formatDate(bbntDate)}.`)]),
    para([txt(`Số hóa đơn: ${saleBatch.invoiceNumber ?? '...'} ` +
      (saleBatch.invoiceDate ? `ngày ${formatDate(saleBatch.invoiceDate)}` : ''))]),
    para([
      txt('Thành tiền: '),
      txt(formatCurrencyNumber(saleBatch.totalAmount) + ' đồng', { bold: true }),
    ]),
    ...emptyLine(1),

    // Mục 6: Lũy kế
    para([txt('6. LŨY KẾ ĐẾN KỲ NÀY:', { bold: true })]),
    section6Table(cumulative),
    ...emptyLine(1),

    // Mục 7: Giá trị hợp đồng hiện hành
    para([txt('7. GIÁ TRỊ HỢP ĐỒNG HIỆN HÀNH:', { bold: true })]),
    para([txt(`${formatCurrencyNumber(contractInfo.currentValue)} đồng`)]),
    ...emptyLine(1),

    // Mục 8: Thành tiền đề nghị thanh toán (= Mục 5)
    para([txt('8. ĐỀ NGHỊ THANH TOÁN:', { bold: true })]),
    para([
      txt('Số tiền: '),
      txt(formatCurrencyNumber(saleBatch.totalAmount) + ' đồng', { bold: true }),
    ]),
    ...emptyLine(2),
  ]

  // ── SECTION 2: Trang ký — tách riêng hoàn toàn ───────────────────────────
  const signatureChildren: (Paragraph | Table)[] = [
    para([txt('ĐẠI DIỆN BÊN MUA', { bold: true })], AlignmentType.RIGHT),
    para([txt('(Ký, ghi rõ họ tên, đóng dấu)', { italic: true })], AlignmentType.RIGHT),
    ...emptyLine(5),
    para([txt(buyer.representative ?? '...', { bold: true })], AlignmentType.RIGHT),
    para([txt(buyer.position ?? '', { italic: true })], AlignmentType.RIGHT),
    ...emptyLine(2),
    para([txt('ĐẠI DIỆN BÊN BÁN', { bold: true })], AlignmentType.LEFT),
    para([txt('(Ký, ghi rõ họ tên, đóng dấu)', { italic: true })], AlignmentType.LEFT),
    ...emptyLine(5),
    para([txt(seller.representative ?? '...', { bold: true })], AlignmentType.LEFT),
    para([txt(seller.position ?? '', { italic: true })], AlignmentType.LEFT),
  ]

  const doc = new Document({
    sections: [
      // Section 1: Nội dung
      {
        properties: { page: { margin: PAGE_MARGINS } },
        children:   contentChildren,
      },
      // Section 2: Trang ký — ngắt trang hoàn toàn
      {
        properties: {
          type:  SectionType.NEXT_PAGE,
          page:  { margin: PAGE_MARGINS },
        },
        children: signatureChildren,
      },
    ],
  })

  return Packer.toBuffer(doc)
}

// ── Bảng lũy kế Mục 6 ────────────────────────────────────────────────────────

function section6Table(c: CumulativeResult): Table {
  const rows: TableRow[] = [
    // Header
    new TableRow({
      children: [
        makeCell('Kỳ', { bold: true, align: AlignmentType.CENTER, shade: 'D9E1F2', width: 15 }),
        makeCell('Tháng', { bold: true, align: AlignmentType.CENTER, shade: 'D9E1F2', width: 15 }),
        makeCell('Số tiền (đồng)', { bold: true, align: AlignmentType.CENTER, shade: 'D9E1F2', width: 30 }),
        makeCell('Ghi chú', { bold: true, align: AlignmentType.CENTER, shade: 'D9E1F2', width: 40 }),
      ],
    }),
    // Các kỳ trước
    ...c.breakdown.map((b, i) =>
      new TableRow({
        children: [
          makeCell(String(i + 1), { align: AlignmentType.CENTER }),
          makeCell(`T${b.month}/${b.year}`, { align: AlignmentType.CENTER }),
          makeCell(formatCurrencyNumber(b.amount), { align: AlignmentType.RIGHT }),
          makeCell(b.invoiceNo ?? '', { align: AlignmentType.LEFT }),
        ],
      })
    ),
    // Kỳ này
    new TableRow({
      children: [
        makeCell('Kỳ này', { bold: true, align: AlignmentType.CENTER }),
        makeCell('—', { align: AlignmentType.CENTER }),
        makeCell(formatCurrencyNumber(c.currentAmount), { bold: true, align: AlignmentType.RIGHT }),
        makeCell('', {}),
      ],
    }),
    // Điều chỉnh (nếu có)
    ...(c.adjustment !== 0
      ? [new TableRow({
          children: [
            makeCell('Điều chỉnh', { italic: true, align: AlignmentType.CENTER }),
            makeCell('—', { align: AlignmentType.CENTER }),
            makeCell(formatCurrencyNumber(c.adjustment), { italic: true, align: AlignmentType.RIGHT }),
            makeCell('Theo quy tắc từ File Note', { italic: true }),
          ],
        })]
      : []
    ),
    // Tổng lũy kế
    new TableRow({
      children: [
        makeCell('TỔNG LŨY KẾ', { bold: true, align: AlignmentType.CENTER, shade: 'FFF2CC', colSpan: 2 }),
        makeCell('', { shade: 'FFF2CC' }), // placeholder for colSpan
        makeCell(formatCurrencyNumber(c.cumulativeTotal), { bold: true, align: AlignmentType.RIGHT, shade: 'FFF2CC' }),
        makeCell(`Chế độ: ${c.mode}`, { shade: 'FFF2CC' }),
      ],
    }),
  ]

  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top:            { style: BorderStyle.SINGLE, size: 1 },
      bottom:         { style: BorderStyle.SINGLE, size: 1 },
      left:           { style: BorderStyle.SINGLE, size: 1 },
      right:          { style: BorderStyle.SINGLE, size: 1 },
      insideH:        { style: BorderStyle.SINGLE, size: 1 },
      insideV:        { style: BorderStyle.SINGLE, size: 1 },
    },
  })
}

// ═══════════════════════════════════════════════════════════════════════════════
// BUILD BBBG / BBNT
// ═══════════════════════════════════════════════════════════════════════════════

export interface BuildBBNTInput {
  contractInfo:  MergedContractInfo
  saleBatch:     {
    batchMonth:    number
    batchYear:     number
    batchDate?:    Date | null
    invoiceNumber: string | null
    invoiceDate:   Date | null
    totalAmount:   number
  }
  items:         SaleItem[]
  documentDate:  Date              // Ngày lập biên bản
  documentType:  'BBNT' | 'BBBG'  // Nghiệm thu hay Bàn giao
}

export async function buildBBNT(input: BuildBBNTInput): Promise<Buffer> {
  const { contractInfo, saleBatch, items, documentDate, documentType } = input
  const { seller, buyer, appendices } = contractInfo
  const title = documentType === 'BBNT' ? 'BIÊN BẢN NGHIỆM THU' : 'BIÊN BẢN BÀN GIAO'
  const { subtotal, vatTotal, grandTotal } = computeTotals(items)

  // Chia items thành 4 nhóm bảng theo pageGroup (1-4)
  const groups: Record<number, SaleItem[]> = { 1: [], 2: [], 3: [], 4: [] }
  for (const item of items) {
    const g = Math.min(4, Math.max(1, item.pageGroup ?? 1))
    groups[g].push(item)
  }

  // ── SECTION 1: Phần đầu (Header + Căn cứ + Thông tin 2 bên) ─────────────
  const headerChildren: (Paragraph | Table)[] = [
    para([txt('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { bold: true })], AlignmentType.CENTER),
    para([txt('Độc lập – Tự do – Hạnh phúc', { bold: true })], AlignmentType.CENTER, 60),
    para([txt('───────────────────────────────')], AlignmentType.CENTER, 200),

    para([txt(title, { bold: true, size: FONT_SIZE_TITLE })], AlignmentType.CENTER, 60),
    para([txt(
      `Ngày ${documentDate.getDate()} tháng ${documentDate.getMonth() + 1} năm ${documentDate.getFullYear()}`,
      { italic: true }
    )], AlignmentType.CENTER, 200),

    // Căn cứ
    para([txt('CĂN CỨ:', { bold: true })]),
    para([txt(
      `- Hợp đồng số ${contractInfo.contractNumber} ngày ${formatDate(contractInfo.signingDate)}, ` +
      `trị giá ${formatCurrencyNumber(contractInfo.originalValue)} đồng;`
    )]),
    ...appendices.map(a => para([txt(
      `- Phụ lục số ${a.appendixNumber} ngày ${formatDate(a.signingDate)}` +
      (a.valueChanged && a.adjustedValue
        ? ` (điều chỉnh giá trị thành ${formatCurrencyNumber(a.adjustedValue)} đồng);`
        : ';')
    )])),
    ...(saleBatch.invoiceNumber
      ? [para([txt(`- Hóa đơn số ${saleBatch.invoiceNumber}` +
          (saleBatch.invoiceDate ? ` ngày ${formatDate(saleBatch.invoiceDate)}` : '') + ';'
        )])]
      : []
    ),
    para([txt(`- Thực tế giao nhận hàng hóa tháng ${saleBatch.batchMonth}/${saleBatch.batchYear}.`)]),
    ...emptyLine(1),

    // Thông tin 2 bên — bảng 2 cột
    twoPartyTable(buyer, seller, documentDate),
    ...emptyLine(1),

    para([txt(
      documentType === 'BBNT'
        ? 'Hai bên tiến hành nghiệm thu hàng hóa với nội dung sau:'
        : 'Hai bên tiến hành bàn giao hàng hóa với nội dung sau:',
      { italic: true }
    )]),
    ...emptyLine(1),
  ]

  // ── SECTION 2: Các bảng hàng hóa (chia 4 nhóm) ───────────────────────────
  const tableChildren: (Paragraph | Table)[] = []

  for (let g = 1; g <= 4; g++) {
    const groupItems = groups[g]
    if (groupItems.length === 0) continue

    tableChildren.push(
      para([txt(`Bảng ${g}: Danh mục hàng hóa (nhóm ${g})`, { bold: true })], AlignmentType.LEFT, 80)
    )
    tableChildren.push(goodsTable(groupItems, g))
    tableChildren.push(...emptyLine(1))
  }

  // Tổng cộng cuối
  tableChildren.push(summaryTable(subtotal, vatTotal, grandTotal))
  tableChildren.push(...emptyLine(2))

  // ── SECTION 3: Trang ký — hoàn toàn tách biệt ────────────────────────────
  const signatureChildren: (Paragraph | Table)[] = [
    para([txt('KẾT LUẬN:', { bold: true })]),
    para([txt(
      documentType === 'BBNT'
        ? 'Hai bên thống nhất nghiệm thu toàn bộ hàng hóa nêu trên đảm bảo chất lượng, số lượng.'
        : 'Hai bên thống nhất bàn giao toàn bộ hàng hóa nêu trên đảm bảo chất lượng, số lượng.'
    )]),
    para([txt(`Tổng giá trị: ${formatCurrencyNumber(grandTotal)} đồng`, { bold: true })]),
    ...emptyLine(3),

    // Chữ ký 2 cột
    signatureBlock(buyer, seller),
  ]

  const doc = new Document({
    sections: [
      // Section 1: Header + căn cứ + thông tin 2 bên
      {
        properties: { page: { margin: PAGE_MARGINS } },
        children:   [...headerChildren, ...tableChildren],
      },
      // Section 2: Trang ký — tách riêng để in lại độc lập
      {
        properties: {
          type: SectionType.NEXT_PAGE,
          page: { margin: PAGE_MARGINS },
        },
        children: signatureChildren,
      },
    ],
  })

  return Packer.toBuffer(doc)
}

// ── Bảng thông tin 2 bên ─────────────────────────────────────────────────────

function twoPartyTable(buyer: any, seller: any, date: Date): Table {
  const rows = [
    ['Bên mua (Bên A):', 'Bên bán (Bên B):'],
    ['Tên đơn vị: ' + buyer.name, 'Tên đơn vị: ' + seller.name],
    ['Địa chỉ: ' + (buyer.address ?? ''), 'Địa chỉ: ' + (seller.address ?? '')],
    ['MST: ' + (buyer.taxCode ?? ''), 'MST: ' + (seller.taxCode ?? '')],
    ['TK: ' + (buyer.bankAccount ?? ''), 'TK: ' + (seller.bankAccount ?? '')],
    ['Ngân hàng: ' + (buyer.bankName ?? ''), 'Ngân hàng: ' + (seller.bankName ?? '')],
    [
      'Đại diện: ' + (buyer.representative ?? '') + ' — ' + (buyer.position ?? ''),
      'Đại diện: ' + (seller.representative ?? '') + ' — ' + (seller.position ?? ''),
    ],
  ]

  return new Table({
    rows: rows.map((row, i) =>
      new TableRow({
        children: row.map(cell =>
          makeCell(cell, { bold: i === 0, shade: i === 0 ? 'D9E1F2' : undefined })
        ),
      })
    ),
    width:  { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      insideH: { style: BorderStyle.NONE },
      insideV: { style: BorderStyle.SINGLE, size: 1 },
      top:     { style: BorderStyle.NONE },
      bottom:  { style: BorderStyle.NONE },
      left:    { style: BorderStyle.NONE },
      right:   { style: BorderStyle.NONE },
    },
  })
}

// ── Bảng hàng hóa ─────────────────────────────────────────────────────────────

function goodsTable(items: SaleItem[], groupNumber: number): Table {
  const headers = ['STT', 'Tên hàng hóa', 'Quy cách', 'ĐVT', 'SL', 'Đơn giá', 'Thành tiền']
  const widths  = [5,     35,              20,          8,    7,    12,    13]

  return new Table({
    rows: [
      // Header
      new TableRow({
        children: headers.map((h, i) =>
          makeCell(h, {
            bold: true, align: AlignmentType.CENTER,
            shade: 'D9E1F2', width: widths[i],
          })
        ),
        tableHeader: true,
      }),
      // Data rows
      ...items.map((item, idx) =>
        new TableRow({
          children: [
            makeCell(String(idx + 1), { align: AlignmentType.CENTER }),
            makeCell(item.itemName, {}),
            makeCell(item.specification ?? '', {}),
            makeCell(item.unit ?? '', { align: AlignmentType.CENTER }),
            makeCell(formatCurrencyNumber(item.quantity), { align: AlignmentType.RIGHT }),
            makeCell(formatCurrencyNumber(item.unitPrice), { align: AlignmentType.RIGHT }),
            makeCell(formatCurrencyNumber(item.amount), { align: AlignmentType.RIGHT }),
          ],
        })
      ),
    ],
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top:     { style: BorderStyle.SINGLE, size: 1 },
      bottom:  { style: BorderStyle.SINGLE, size: 1 },
      left:    { style: BorderStyle.SINGLE, size: 1 },
      right:   { style: BorderStyle.SINGLE, size: 1 },
      insideH: { style: BorderStyle.SINGLE, size: 1 },
      insideV: { style: BorderStyle.SINGLE, size: 1 },
    },
  })
}

// ── Bảng tổng cộng ───────────────────────────────────────────────────────────

function summaryTable(subtotal: number, vatTotal: number, grandTotal: number): Table {
  const rows = [
    ['Tổng cộng trước thuế:', formatCurrencyNumber(subtotal) + ' đồng'],
    ['Thuế GTGT:', formatCurrencyNumber(vatTotal) + ' đồng'],
    ['Tổng cộng sau thuế:', formatCurrencyNumber(grandTotal) + ' đồng'],
  ]

  return new Table({
    rows: rows.map((row, i) =>
      new TableRow({
        children: [
          makeCell(row[0], { bold: i === 2, align: AlignmentType.RIGHT, shade: i === 2 ? 'FFF2CC' : undefined }),
          makeCell(row[1], { bold: i === 2, align: AlignmentType.RIGHT, shade: i === 2 ? 'FFF2CC' : undefined }),
        ],
      })
    ),
    width:  { size: 60, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      insideH: { style: BorderStyle.SINGLE, size: 1 },
      insideV: { style: BorderStyle.SINGLE, size: 1 },
      top:     { style: BorderStyle.SINGLE, size: 1 },
      bottom:  { style: BorderStyle.SINGLE, size: 2 },
      left:    { style: BorderStyle.NONE },
      right:   { style: BorderStyle.NONE },
    },
  })
}

// ── Trang chữ ký ─────────────────────────────────────────────────────────────

function signatureBlock(buyer: any, seller: any): Table {
  return new Table({
    rows: [
      new TableRow({
        children: [
          makeCell([txt('ĐẠI DIỆN BÊN MUA', { bold: true })], { align: AlignmentType.CENTER }),
          makeCell([txt('ĐẠI DIỆN BÊN BÁN', { bold: true })], { align: AlignmentType.CENTER }),
        ],
      }),
      new TableRow({
        children: [
          makeCell([txt('(Ký, ghi rõ họ tên, đóng dấu)', { italic: true })], { align: AlignmentType.CENTER }),
          makeCell([txt('(Ký, ghi rõ họ tên, đóng dấu)', { italic: true })], { align: AlignmentType.CENTER }),
        ],
      }),
      // Khoảng trống ký
      new TableRow({
        height: { value: 2000, rule: 'exact' },
        children: [makeCell('', {}), makeCell('', {})],
      }),
      new TableRow({
        children: [
          makeCell([txt(buyer.representative ?? '...', { bold: true })], { align: AlignmentType.CENTER }),
          makeCell([txt(seller.representative ?? '...', { bold: true })], { align: AlignmentType.CENTER }),
        ],
      }),
      new TableRow({
        children: [
          makeCell([txt(buyer.position ?? '', { italic: true })], { align: AlignmentType.CENTER }),
          makeCell([txt(seller.position ?? '', { italic: true })], { align: AlignmentType.CENTER }),
        ],
      }),
    ],
    width:  { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top:     { style: BorderStyle.NONE },
      bottom:  { style: BorderStyle.NONE },
      left:    { style: BorderStyle.NONE },
      right:   { style: BorderStyle.NONE },
      insideH: { style: BorderStyle.NONE },
      insideV: { style: BorderStyle.DOTTED, size: 1 },
    },
  })
}
