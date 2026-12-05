// Xuất bảng chấm công GP ra Excel theo bố cục bảng mẫu (cột C..AG = ngày 1..31, AH..AX tổng hợp có công thức,
// AU..AX phép, AY ghi chú, AZ tình trạng), tô màu họp nhóm / chưa vào làm. Ghi kèm giá trị đã tính để
// file mở ở đâu cũng thấy số, và tháng sau tải lại làm "bảng tháng trước" được.
import PizZip from 'pizzip'
import * as XLSX from 'xlsx'
import type { GridRow } from './service'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export function colName(i: number): string {
  let s = ''
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s
  return s
}
const serial = (y: number, m: number, d: number) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000

// Style index (xem STYLES bên dưới)
const S = { def: 0, bold: 1, title: 2, head: 3, name: 4, day: 5, FFF2CC: 6, FBE5D6: 7, DEEBF7: 8, '808080': 9, sun: 10, total: 11, date: 12, italic: 13, sign: 14, sunHead: 15, note: 16 } as const

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd"/></numFmts>
<fonts count="5">
<font><sz val="11"/><name val="Times New Roman"/><family val="1"/></font>
<font><b/><sz val="11"/><name val="Times New Roman"/><family val="1"/></font>
<font><b/><sz val="16"/><name val="Times New Roman"/><family val="1"/></font>
<font><i/><sz val="11"/><name val="Times New Roman"/><family val="1"/></font>
<font><sz val="10"/><name val="Times New Roman"/><family val="1"/></font>
</fonts>
<fills count="8">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFBE5D6"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFDEEBF7"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF808080"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="17">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="2" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="164" fontId="1" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="164" fontId="1" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

// Công thức tổng hợp — giống bảng mẫu ({r} = số dòng)
const FORMULAS: Record<string, string> = {
  AH: 'AI{r}+AJ{r}+AP{r}+AQ{r}+AO{r}+AK{r}+AR{r}',
  AI: 'AM{r}',
  AJ: 'COUNTIF(C{r}:AG{r},"P")+(COUNTIF(C{r}:AG{r},"P/2")/2)+(COUNTIFS(C{r}:AG{r},"P/x")/2)+(COUNTIFS(C{r}:AG{r},"x/P")/2)+(COUNTIFS(C{r}:AG{r},"P/Ro")/2)+(COUNTIFS(C{r}:AG{r},"P/B")/2)+(COUNTIFS(C{r}:AG{r},"B/P")/2)+(COUNTIFS(C{r}:AG{r},"Ro/P")/2)',
  AK: 'COUNTIFS(B{r}:AG{r},"ONL")+(COUNTIFS(B{r}:AG{r},"ONL/2")/2)+(COUNTIFS(B{r}:AG{r},"x/ONL")/2)+(COUNTIFS(B{r}:AG{r},"ONL/x")/2)+(COUNTIFS(B{r}:AG{r},"ONL/Ro")/2)+(COUNTIFS(B{r}:AG{r},"Ro/ONL")/2)',
  AL: 'COUNTIFS(C{r}:AG{r},"CL")+COUNTIFS(C{r}:AG{r},"CL/2")/2',
  AM: 'COUNTIFS(C{r}:AG{r},"x")+(COUNTIFS(C{r}:AG{r},"x/2")/2)+(COUNTIFS(C{r}:AG{r},"x/Ro")/2)+(COUNTIFS(C{r}:AG{r},"Ro/x")/2)+(COUNTIFS(C{r}:AG{r},"x/P")/2)+(COUNTIFS(C{r}:AG{r},"P/x")/2)+COUNTIFS(C{r}:AG{r},"B")+(COUNTIFS(C{r}:AG{r},"B/2")/2)+(COUNTIFS(C{r}:AG{r},"B/Ro")/2)+(COUNTIFS(C{r}:AG{r},"Ro/B")/2)+(COUNTIFS(C{r}:AG{r},"B/P")/2)+(COUNTIFS(C{r}:AG{r},"P/B")/2)+(COUNTIF(C{r}:AG{r},"x/ONL")/2)+(COUNTIFS(C{r}:AG{r},"ONL/x")/2)+(COUNTIFS(C{r}:AG{r},"x/R")/2)',
  AN: 'COUNTIFS(C{r}:AG{r},"Ro")+(COUNTIFS(C{r}:AG{r},"Ro/x")/2)+(COUNTIFS(C{r}:AG{r},"x/Ro")/2)+(COUNTIFS(C{r}:AG{r},"Ro/2")/2)+(COUNTIFS(C{r}:AG{r},"P/Ro")/2)+(COUNTIFS(C{r}:AG{r},"Ro/P")/2)',
  AO: 'COUNTIFS(C{r}:AG{r},"R")+(COUNTIFS(C{r}:AG{r},"R/2")/2)+(COUNTIFS(C{r}:AG{r},"x/R")/2)',
  AP: 'COUNTIFS(C{r}:AG{r},"L")+(COUNTIFS(C{r}:AG{r},"L/2")/2)',
  AQ: 'COUNTIFS(C{r}:AG{r},"T")+(COUNTIFS(C{r}:AG{r},"T/2")/2)',
  AR: 'COUNTIFS(C{r}:AG{r},"CT")+(COUNTIFS(C{r}:AG{r},"CT/2")/2)',
  AS: 'COUNTIFS(C{r}:AG{r},"TS")+(COUNTIFS(C{r}:AG{r},"TS/2")/2)',
  AT: 'COUNTIFS(C{r}:AG{r},"Ô")+(COUNTIFS(C{r}:AG{r},"Ô/2")/2)',
  AW: 'AU{r}+AV{r}',
  AX: 'AW{r}-AJ{r}',
}
const SUM_COLS = ['AH', 'AI', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AO', 'AP', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AV', 'AW', 'AX']

/** Đọc vài dòng chữ đầu trang từ bảng mẫu (tên công ty, mã biểu mẫu) — không có mẫu thì để trống */
function templateTexts(tpl: Buffer | null): Record<string, string> {
  const out: Record<string, string> = {}
  if (!tpl) return out
  try {
    const wb = XLSX.read(tpl, { type: 'buffer', sheetRows: 4 })
    const ws = wb.Sheets[wb.SheetNames[0]]
    for (const a of ['A1', 'A2', 'AJ1', 'AJ2']) { const v = ws[a]?.v; if (v != null && String(v).trim()) out[a] = String(v).trim() }
  } catch {}
  return out
}

export function buildAttendanceXlsx(grid: GridRow[], month: number, year: number, template: Buffer | null, place = ''): Buffer {
  const N = new Date(year, month, 0).getDate()
  const rowsXml: string[] = []
  const merges: string[] = []
  let cells: string[] = []
  const cur = { r: 0 }
  const startRow = (r: number) => { cur.r = r; cells = [] }
  const endRow = (attrs = '') => { if (cells.length || attrs) rowsXml.push(`<row r="${cur.r}"${attrs}>${cells.join('')}</row>`) }
  const ref = (c: string) => `${c}${cur.r}`
  const str = (c: string, v: string, s: number = S.def) => cells.push(`<c r="${ref(c)}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`)
  const num = (c: string, v: number, s: number = S.def) => cells.push(`<c r="${ref(c)}" s="${s}"><v>${v}</v></c>`)
  const blank = (c: string, s: number) => cells.push(`<c r="${ref(c)}" s="${s}"/>`)
  const fnum = (c: string, f: string, v: number, s: number) => cells.push(`<c r="${ref(c)}" s="${s}"><f>${esc(f)}</f><v>${Math.round(v * 1000) / 1000}</v></c>`)
  const fstr = (c: string, f: string, v: string, s: number) => cells.push(`<c r="${ref(c)}" s="${s}" t="str"><f>${esc(f)}</f><v>${esc(v)}</v></c>`)
  const dayCol = (d: number) => colName(1 + d) // ngày 1 = C
  const isSun = (d: number) => d <= N && new Date(year, month - 1, d).getDay() === 0
  const tx = templateTexts(template)

  // Dòng 1–3: đầu trang + chú thích màu
  startRow(1); if (tx.A1) str('A', tx.A1, S.bold); if (tx.AJ1) str('AJ', tx.AJ1, S.bold); str('AQ', 'Họp nhóm/đt nội bộ'); str('AR', 'Sáng', S.FBE5D6); str('AS', 'màu cam'); endRow()
  startRow(2); if (tx.A2) str('A', tx.A2, S.bold); if (tx.AJ2) str('AJ', tx.AJ2); str('AR', 'Chiều', S.DEEBF7); str('AS', 'màu xanh'); endRow()
  startRow(3); str('AR', 'Cả ngày', S.FFF2CC); str('AS', 'màu vàng'); endRow()
  // Dòng 4: tiêu đề
  startRow(4); fstr('A', '"BẢNG CHẤM CÔNG THÁNG "&B5&" NĂM "&B6', `BẢNG CHẤM CÔNG THÁNG ${month} NĂM ${year}`, S.title); endRow(' ht="27" customHeight="1"'); merges.push('A4:AY4')
  // Dòng 5–8: tiêu đề bảng
  startRow(5)
  str('A', 'Tháng', S.head); num('B', month, S.head); str('C', 'Ngày trong tháng', S.head)
  for (let d = 2; d <= 31; d++) blank(dayCol(d), S.head)
  blank('AH', S.head); str('AI', 'Tổng cộng', S.head); for (const c of SUM_COLS.slice(2, 13)) blank(c, S.head)
  str('AU', 'Phép (P)', S.head); for (const c of ['AV', 'AW', 'AX']) blank(c, S.head)
  str('AY', 'Ghi chú', S.head); str('AZ', 'Tình trạng', S.head)
  endRow(); merges.push('C5:AG5', 'AI5:AT5', 'AU5:AX5', 'AY5:AY8', 'AZ5:AZ8')
  startRow(6)
  str('A', 'Năm', S.head); num('B', year, S.head)
  for (let d = 1; d <= 31; d++) {
    const c = dayCol(d)
    if (d > N) { blank(c, S.head); continue }
    const wd = new Date(year, month - 1, d).getDay()
    const f = `IF(WEEKDAY(${c}7)=1,"CN",WEEKDAY(${c}7))`
    if (wd === 0) fstr(c, f, 'CN', S.sunHead)
    else fnum(c, f, wd + 1, S.head)
  }
  const heads: [string, string][] = [['AH', 'Tổng'], ['AI', 'TG'], ['AJ', 'P'], ['AK', 'ONL'], ['AL', 'CL'], ['AM', 'X'], ['AN', 'Ro'], ['AO', 'R'], ['AP', 'L'], ['AQ', 'T'], ['AR', 'CT'], ['AS', 'TS'], ['AT', 'Ô'], ['AU', 'Phép tháng (P)'], ['AV', `Phép tồn trước T${month}`], ['AW', `Phép T${month}`], ['AX', `Phép tồn sau T${month}`]]
  for (const [c, t] of heads) { str(c, t, S.head); merges.push(`${c}6:${c}8`) }
  blank('AY', S.head); blank('AZ', S.head)
  endRow(' ht="33" customHeight="1"')
  startRow(7)
  blank('A', S.head); blank('B', S.head)
  for (let d = 1; d <= 31; d++) { const c = dayCol(d); if (d > N) blank(c, S.head); else num(c, serial(year, month, d), isSun(d) ? S.sunHead : S.date) }
  for (const [c] of heads) blank(c, S.head)
  blank('AY', S.head); blank('AZ', S.head)
  endRow()
  startRow(8)
  str('A', 'Mã NV', S.head); str('B', 'Tên NV', S.head)
  for (let d = 1; d <= 31; d++) blank(dayCol(d), isSun(d) ? S.sunHead : S.head)
  for (const [c] of heads) blank(c, S.head)
  blank('AY', S.head); blank('AZ', S.head)
  endRow()

  // Nhân viên
  const list = grid.filter(g => !g.hidden)
  let r = 9
  for (const g of list) {
    startRow(r)
    str('A', g.code, S.name); str('B', g.name, S.name)
    for (let d = 1; d <= 31; d++) {
      const c = dayCol(d)
      const cell = d <= N ? g.days[d - 1] : null
      const color = cell?.color && (S as any)[cell.color] != null ? (S as any)[cell.color] as number : null
      const s = color ?? (isSun(d) ? S.sun : S.day)
      if (cell?.v) str(c, cell.v, s)
      else blank(c, s)
    }
    const v: Record<string, number> = {
      AH: g.sum.Tong, AI: g.sum.TG, AJ: g.sum.P, AK: g.sum.ONL, AL: g.sum.CL, AM: g.sum.X, AN: g.sum.Ro, AO: g.sum.R, AP: g.sum.L, AQ: g.sum.T, AR: g.sum.CT, AS: g.sum.TS, AT: g.sum.O,
      AW: g.phepTong, AX: g.phepTonSau,
    }
    for (const c of SUM_COLS) {
      if (c === 'AU') num(c, g.phepThang, S.day)
      else if (c === 'AV') num(c, g.phepTonTruoc, S.day)
      else fnum(c, FORMULAS[c].replace(/\{r\}/g, String(r)), v[c], S.day)
    }
    str('AY', g.note, S.note); str('AZ', g.status, S.day)
    endRow()
    r++
  }
  const last = r - 1
  // Dòng tổng
  startRow(r)
  blank('A', S.total); str('B', 'Tổng cộng', S.total)
  for (let d = 1; d <= 31; d++) blank(dayCol(d), S.total)
  const totals: Record<string, number> = {}
  for (const g of list) {
    const add = (k: string, n: number) => { totals[k] = (totals[k] ?? 0) + n }
    add('AH', g.sum.Tong); add('AI', g.sum.TG); add('AJ', g.sum.P); add('AK', g.sum.ONL); add('AL', g.sum.CL); add('AM', g.sum.X); add('AN', g.sum.Ro); add('AO', g.sum.R)
    add('AP', g.sum.L); add('AQ', g.sum.T); add('AR', g.sum.CT); add('AS', g.sum.TS); add('AT', g.sum.O); add('AU', g.phepThang); add('AV', g.phepTonTruoc); add('AW', g.phepTong); add('AX', g.phepTonSau)
  }
  for (const c of SUM_COLS) fnum(c, `SUM(${c}9:${c}${Math.max(9, last)})`, totals[c] ?? 0, S.total)
  blank('AY', S.total); blank('AZ', S.total)
  endRow()
  r += 2
  // Ghi chú ký hiệu
  const notes: [string, string, string][] = [
    ['Ghi chú:', '- P/B: Phép/Bù,', 'L/T: Lễ/Tết,'],
    ['- Tổng: Tổng thời gian được tính lương (bao gồm: P, B, L, T, R, H)', '- Ro: Nghỉ không lương', 'R: nghỉ việc riêng có hưởng lương'],
    ['- TG: Ngày công thời gian bao gồm ngày làm việc (x),', '- H: Đi học', 'x/2, Ro/2, P/2: thứ 7 nửa ngày'],
    ['- TS: Nghỉ thai sản', '- ONL: làm online', 'CT: công tác'],
    ['- Ô, Cô: Nghỉ ốm, con ốm', '', ''],
  ]
  for (const [a, b, c] of notes) { startRow(r); str('B', a, S.italic); if (b) str('J', b, S.italic); if (c) str('Q', c, S.italic); endRow(); r++ }
  r++
  startRow(r); str('AH', `${place ? place + ', ' : ''}Ngày ..... tháng ..... năm ${year}`, S.italic); endRow(); r++
  startRow(r); str('B', 'Trưởng đơn vị', S.sign); str('I', 'Phòng TCHC', S.sign); str('U', 'Giám đốc chi nhánh', S.sign); str('AI', 'Người lập', S.sign); endRow()
  merges.push(`B${r}:C${r}`, `I${r}:L${r}`, `U${r}:Y${r}`, `AI${r}:AM${r}`)

  const colsXml = [
    `<col min="1" max="1" width="11" customWidth="1"/>`,
    `<col min="2" max="2" width="28" customWidth="1"/>`,
    `<col min="3" max="33" width="6.3" customWidth="1"/>`,
    `<col min="34" max="50" width="7.6" customWidth="1"/>`,
    `<col min="51" max="51" width="34" customWidth="1"/>`,
    `<col min="52" max="52" width="14" customWidth="1"/>`,
  ].join('')
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:AZ${r}"/>
<sheetViews><sheetView workbookViewId="0" zoomScale="80" zoomScaleNormal="80"><pane xSplit="2" ySplit="8" topLeftCell="C9" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="C9" sqref="C9"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>${colsXml}</cols>
<sheetData>${rowsXml.join('')}</sheetData>
<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
<pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`

  const zip = new PizZip()
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`)
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="T${month}.${String(year).slice(2)}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'T${month}.${String(year).slice(2)}'!$A$1:$AZ$${r}</definedName></definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`)
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  zip.file('xl/styles.xml', STYLES)
  zip.file('xl/worksheets/sheet1.xml', sheet)
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer
}
