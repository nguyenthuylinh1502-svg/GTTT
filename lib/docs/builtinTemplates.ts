// Mẫu gốc 08A và BBNT (dựng theo mẫu thực tế), chứa thẻ {…} để docxtemplater điền dữ liệu.
// Người dùng có thể tải mẫu này về, sửa câu chữ trong Word rồi tải lên làm "mẫu riêng" cho từng viện.
//
// TRANG KÝ: dùng ngắt trang cứng (pageBreakBefore) để phần trên có sai thì chỉ in lại các trang đầu,
// trang có chữ ký không bị xô lệch:
//   • 08A : trang ký bắt đầu từ Mục 8 (số đề nghị thanh toán) + khối chữ ký
//   • BBNT: trang ký bắt đầu từ dòng "Tổng" + bằng chữ + "Hàng hóa đảm bảo…" + "lập thành 04 bản" + chữ ký
import {
  AlignmentType, BorderStyle, Document, Packer, Paragraph, Table, TableCell, TableRow,
  TextRun, VerticalAlign, WidthType, type IBorderOptions,
} from 'docx'

// Lề: trái 1.18" (3 cm), trên/phải/dưới 0.79" (2 cm). Đơn vị twip (1/1440 inch).
export const MARGIN = { left: 1701, top: 1134, right: 1134, bottom: 1134 }
const PAGE_W = 11906 // A4
const CONTENT_W = PAGE_W - MARGIN.left - MARGIN.right // 9071

const FONT = 'Times New Roman'
const BODY = 26 // 13pt
const SMALL = 25 // 12.5pt (tối thiểu theo yêu cầu)

type RunOpt = { b?: boolean; i?: boolean; size?: number }
const r = (text: string, o: RunOpt = {}) => new TextRun({ text, bold: o.b, italics: o.i, size: o.size ?? BODY, font: FONT })

/** Đoạn văn từ chuỗi có đánh dấu **đậm**: "Giá trị: **{x} VNĐ**" */
function p(
  md: string,
  o: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; i?: boolean; size?: number; after?: number; indent?: number; breakBefore?: boolean; b?: boolean } = {},
) {
  const parts = md.split(/(\*\*[^*]+\*\*)/).filter(Boolean)
  return new Paragraph({
    alignment: o.align ?? AlignmentType.JUSTIFIED,
    spacing: { after: o.after ?? 60, line: 300 },
    indent: o.indent ? { firstLine: o.indent } : undefined,
    pageBreakBefore: o.breakBefore,
    children: parts.map(s =>
      s.startsWith('**') ? r(s.slice(2, -2), { b: true, i: o.i, size: o.size }) : r(s, { b: o.b, i: o.i, size: o.size }),
    ),
  })
}

const line: IBorderOptions = { style: BorderStyle.SINGLE, size: 4, color: '000000' }
const dash: IBorderOptions = { style: BorderStyle.DASHED, size: 4, color: '808080' }
const none: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const allBorders = (b: IBorderOptions) => ({ top: b, bottom: b, left: b, right: b, insideHorizontal: b, insideVertical: b })

function cell(content: Paragraph[] | string, width: number, o: { b?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; span?: number; size?: number } = {}) {
  const children =
    typeof content === 'string'
      ? [new Paragraph({ alignment: o.align ?? AlignmentType.CENTER, spacing: { before: 40, after: 40 }, children: [r(content, { b: o.b, size: o.size ?? SMALL })] })]
      : content
  return new TableCell({
    children,
    width: { size: width, type: WidthType.DXA },
    columnSpan: o.span,
    verticalAlign: VerticalAlign.CENTER,
    margins: { left: 80, right: 80 },
  })
}

/** Đoạn lặp / điều kiện: thẻ mở & đóng nằm ở đoạn riêng → docxtemplater lặp cả đoạn và tự xóa đoạn chứa thẻ. */
const block = (tag: string, inner: Paragraph[]) => [p(`{#${tag}}`, { after: 0 }), ...inner, p(`{/${tag}}`, { after: 0 })]

const center = (md: string, o: RunOpt & { after?: number } = {}) =>
  p(md, { align: AlignmentType.CENTER, b: o.b, i: o.i, size: o.size, after: o.after ?? 0 })

/** Khối chữ ký 2 cột, viền nét đứt như mẫu. */
function signatureTable(left: Paragraph[], right: Paragraph[]) {
  const w = Math.floor(CONTENT_W / 2)
  return new Table({
    width: { size: w * 2, type: WidthType.DXA },
    columnWidths: [w, w],
    borders: allBorders(dash),
    rows: [new TableRow({ cantSplit: true, children: [cell(left, w), cell(right, w)] })],
  })
}

const signer = (title: string, subtitle: string, position: string, name: string) => [
  center(title, { b: true }),
  center(subtitle, { i: true }),
  center(position, { b: true }),
  ...Array.from({ length: 5 }, () => center('')),
  center(name, { b: true, after: 120 }),
]

function buildDoc(children: (Paragraph | Table)[]) {
  return new Document({
    styles: { default: { document: { run: { font: FONT, size: BODY } } } },
    sections: [{ properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: MARGIN } }, children }],
  })
}

// ═══════════════════════════════ MẪU 08A ═══════════════════════════════
export async function builtin08A(): Promise<Buffer> {
  // Khung "Mẫu số 08a" góc phải trên
  const hw = [1300, 3900, CONTENT_W - 5200]
  const header = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: hw,
    borders: allBorders(none),
    rows: [
      new TableRow({
        children: [
          cell('', hw[0]),
          cell('', hw[1]),
          cell([center('Mẫu số 08a', { b: true }), center('Mã hiệu: ………..', { size: SMALL }), center('Số: ………', { size: SMALL, after: 80 })], hw[2]),
        ],
      }),
    ],
  })

  // Bảng Mục 5: STT | Nội dung công việc | ĐVT | SL | Đơn giá | Thành tiền
  const w = [800, 3071, 1100, 1100, 1300, 1700]
  const goods = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: w,
    borders: allBorders(line),
    rows: [
      new TableRow({ tableHeader: true, children: ['STT', 'Nội dung công việc', 'Đơn vị tính', 'Số lượng', 'Đơn giá', 'Thành tiền'].map((h, i) => cell(h, w[i], { b: true })) }),
      new TableRow({ children: ['(1)', '(2)', '(3)', '(4)', '(5)', '(6)'].map((h, i) => cell(h, w[i], { b: true })) }),
      new TableRow({
        cantSplit: true,
        children: [
          cell('{#hoa_don}{stt}', w[0]),
          cell('{noi_dung}', w[1]),
          cell('{dvt}', w[2]),
          cell('{so_luong}', w[3]),
          cell('{don_gia}', w[4]),
          cell('{thanh_tien}{/hoa_don}', w[5], { align: AlignmentType.RIGHT }),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [cell('Tổng số', w[0] + w[1] + w[2] + w[3] + w[4], { b: true, span: 5 }), cell('{tong_so}', w[5], { b: true, align: AlignmentType.RIGHT })],
      }),
    ],
  })

  const children: (Paragraph | Table)[] = [
    header,
    center('BẢNG XÁC ĐỊNH GIÁ TRỊ KHỐI LƯỢNG CÔNG VIỆC HOÀN THÀNH', { b: true, after: 40 }),
    center(
      '(áp dụng đối với các khoản chi thường xuyên, chi sự nghiệp có tính chất thường xuyên, chi chương trình mục tiêu quốc gia, chương trình mục tiêu sử dụng kinh phí sự nghiệp)',
      { i: true, size: SMALL },
    ),
    center('---------------------------------------------------', { after: 200 }),
    p('1. Đơn vị sử dụng ngân sách: {ten_benh_vien}'),
    p('2. Mã đơn vị: {ma_don_vi}          Mã nguồn: {ma_nguon}'),
    p('3. Mã CTMTQG, Dự án ODA: {ma_ctmtqg}'),
    p('4. Căn cứ {loai_hop_dong} số **{so_hop_dong}** {ngay_hop_dong_chu} ký giữa {ben_mua_ten} và {ben_ban_ten}.'),
    ...block('phu_luc', [p('Căn cứ Phụ lục hợp đồng số **{so}** {ngay_chu} ký giữa {ben_mua_ten} và {ben_ban_ten}.')]),
    p('Giá trị hợp đồng đã ký: **{gia_tri_hop_dong} VNĐ**'),
    ...block('co_dieu_chinh', [p('Giá trị hợp đồng sau điều chỉnh theo phụ lục: **{gia_tri_hien_hanh} VNĐ**')]),
    p('5. Căn cứ Biên bản bàn giao và nghiệm thu hàng hóa {can_cu_bbnt} giữa {ben_mua_ten} và {ben_ban_ten}:'),
    p('Đơn vị: Đồng', { align: AlignmentType.RIGHT, i: true }),
    goods,
    p('', { after: 120 }),
    p('6. Lũy kế thanh toán khối lượng hoàn thành đến cuối kỳ trước: **{luy_ke_truoc} VNĐ**'),
    p('- Thanh toán tạm ứng: **{luy_ke_tam_ung} VNĐ**'),
    p('- Thanh toán trực tiếp: **{luy_ke_truc_tiep} VNĐ**'),
    p('7. Số dư tạm ứng đến cuối kỳ trước: **{du_tam_ung} Đồng**'),
    // ── TRANG KÝ ──
    p('8. Số đề nghị thanh toán kỳ này: **{de_nghi} VNĐ**', { breakBefore: true }),
    p('- Thanh toán tạm ứng: **{de_nghi_tam_ung} Đồng**'),
    p('- Thanh toán trực tiếp: **{de_nghi_truc_tiep} VNĐ**'),
    p('(Bằng chữ: {bang_chu}./.)', { i: true, after: 120 }),
    p('Ngày       tháng       năm        ', { align: AlignmentType.RIGHT, i: true, after: 60 }),
    signatureTable(
      signer('ĐẠI DIỆN NHÀ CUNG CẤP HÀNG HÓA, DỊCH VỤ', '(Ký, ghi rõ họ tên và đóng dấu)', '{ben_ban_chuc_vu_ky}', '{ben_ban_dai_dien}'),
      signer('ĐẠI DIỆN ĐƠN VỊ SỬ DỤNG NGÂN SÁCH', '(Ký, ghi rõ họ tên và đóng dấu)', '', ''),
    ),
  ]
  return Packer.toBuffer(buildDoc(children))
}

// ═══════════════════════════════ MẪU BBNT ══════════════════════════════
export async function builtinBBNT(): Promise<Buffer> {
  // 7 cột; tổng = CONTENT_W (9071). Hàng tiêu đề lặp lại ở đầu mỗi trang khi bảng dài.
  const w = [700, 2371, 1700, 900, 1000, 1100, 1300]
  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: ['STT', 'Tên sản phẩm', 'Quy cách', 'Đơn vị tính', 'Số lượng', 'Đơn giá', 'Thành tiền'].map((h, i) => cell(h, w[i], { b: true })),
  })
  const goods = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: w,
    borders: allBorders(line),
    rows: [
      headerRow,
      new TableRow({
        cantSplit: true,
        children: [
          cell('{#hang}{stt}', w[0]),
          cell('{ten}', w[1], { align: AlignmentType.LEFT }),
          cell('{quy_cach}', w[2], { align: AlignmentType.LEFT }),
          cell('{dvt}', w[3]),
          cell('{so_luong}', w[4], { align: AlignmentType.RIGHT }),
          cell('{don_gia}', w[5], { align: AlignmentType.RIGHT }),
          cell('{thanh_tien}{/hang}', w[6], { align: AlignmentType.RIGHT }),
        ],
      }),
    ],
  })
  // Dòng "Tổng" tách thành bảng riêng ở đầu trang ký (cùng độ rộng cột) — như mẫu thực tế
  const total = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: w,
    borders: allBorders(line),
    rows: [
      new TableRow({
        cantSplit: true,
        children: [cell('', w[0]), cell('Tổng', w[1], { b: true }), cell('', w[2]), cell('', w[3]), cell('', w[4]), cell('', w[5]), cell('{tong}', w[6], { b: true, align: AlignmentType.RIGHT })],
      }),
    ],
  })

  const IND = 567 // thụt đầu dòng 1 cm
  const it = (s: string) => p(s, { i: true, indent: IND, after: 20 })
  const children: (Paragraph | Table)[] = [
    center('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { b: true }),
    center('Độc lập – Tự do – Hạnh phúc', { b: true, after: 240 }),
    center('BIÊN BẢN BÀN GIAO VÀ NGHIỆM THU HÀNG HÓA', { b: true, size: 28, after: 60 }),
    it('Căn cứ vào {loai_hop_dong} số **{so_hop_dong}** ngày {ngay_hop_dong} giữa {ben_mua_ten} và {ben_ban_ten};'),
    ...block('phu_luc', [it('Căn cứ vào Phụ lục hợp đồng số **{so}** ngày {ngay};')]),
    it('Căn cứ vào Hóa đơn GTGT : {hoa_don_can_cu};'),
    it('Căn cứ vào thực tế giao nhận hàng hóa.'),
    p('Chúng tôi gồm :', { indent: IND }),
    p('**Bên mua (sau đây gọi là Bên A)**'),
    p('Tên : **{ben_mua_ten_hoa}**'),
    p('Mã số thuế  : {ben_mua_mst}'),
    p('Địa chỉ        : {ben_mua_dia_chi}'),
    p('Tài khoản số: {ben_mua_tai_khoan}'),
    p('Đại diện hợp pháp: {ben_mua_xung_ho} **{ben_mua_dai_dien}**'),
    p('Chức vụ: **{ben_mua_chuc_vu}**'),
    p('**Nhà thầu (sau đây gọi là Bên B)**'),
    p('Tên nhà thầu: **{ben_ban_ten_hoa}**'),
    p('Địa chỉ        : {ben_ban_dia_chi}'),
    p('Điện thoại  : {ben_ban_dien_thoai}'),
    p('E-mail        : {ben_ban_email}'),
    p('Tài khoản    : **{ben_ban_tai_khoan}**'),
    p('Mã số thuế  : {ben_ban_mst}'),
    p('Đại diện hợp pháp: {ben_ban_xung_ho} **{ben_ban_dai_dien}**'),
    p('Chức vụ: **{ben_ban_chuc_vu}**'),
    p('Hôm nay, {ngay_bbnt_chu}, bên B tiến hành bàn giao và nghiệm thu hàng hóa theo đúng số lượng, chủng loại, đảm bảo chất lượng đúng theo hợp đồng đã ký, chi tiết như sau :'),
    goods,
    // ── TRANG KÝ ──
    new Paragraph({ pageBreakBefore: true, spacing: { after: 0 }, children: [r('', { size: 2 })] }),
    total,
    p('Bằng chữ : {bang_chu}./.', { i: true, indent: IND, after: 20 }),
    p('Hàng hóa đảm bảo mới 100% được bảo hành theo tiêu chuẩn nhà sản xuất.', { indent: IND, after: 20 }),
    p('Hai bên cùng ký biên bản bàn giao và nghiệm thu hàng hóa này. Biên bản được lập thành {so_ban} bản, mỗi bên giữ {moi_ben_giu} bản có giá trị pháp lý như nhau.', { indent: IND, after: 240 }),
    signatureTable(
      signer('ĐẠI DIỆN BÊN A', '', '', ''),
      signer('ĐẠI DIỆN BÊN B', '', '{ben_ban_chuc_vu_ky}', '{ben_ban_dai_dien}'),
    ),
  ]
  return Packer.toBuffer(buildDoc(children))
}

export async function builtinTemplate(docType: 'MAU_08A' | 'BBNT'): Promise<Buffer> {
  return docType === 'MAU_08A' ? builtin08A() : builtinBBNT()
}
