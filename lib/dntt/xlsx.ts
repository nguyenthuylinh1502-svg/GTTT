// Dựng file Excel từ chính file Word đã điền (nên mẫu nào — mặc định hay mẫu riêng của khách — Excel cũng theo đúng mẫu đó).
// Đoạn văn → 1 dòng gộp ô; bảng → giữ cột, viền, gộp ô; số tiền là số thật (#,##0), ngày là ngày thật,
// dòng "Tổng cộng" là công thức SUM; hàng tiêu đề bảng lặp lại khi in sang trang.
import PizZip from 'pizzip'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const dec = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
const colName = (i: number) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s }
const serial = (y: number, m: number, d: number) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000

// ─── Đọc Word ───────────────────────────────────────────────────────────────

interface Para { text: string; align: string; bold: boolean; italic: boolean; size: number; indLeft: number; firstLine: number }
interface Cell { paras: Para[]; span: number; border: boolean; vCont: boolean }
interface Table { grid: number[]; rows: { cells: Cell[]; header: boolean }[] }
type Block = { kind: 'p'; p: Para } | { kind: 't'; t: Table }

const attr = (xml: string, tag: string, a: string) => xml.match(new RegExp(`<w:${tag}\\b[^>]*\\bw:${a}="([^"]*)"`))?.[1]
const onOff = (rPr: string, tag: string) => {
  const m = rPr.match(new RegExp(`<w:${tag}(?:\\s+w:val="([^"]*)")?\\s*/>`))
  return !!m && !/^(false|0|off|none)$/i.test(m[1] ?? '')
}

/** Tách các phần tử con cấp 1 (w:p / w:tbl) — đếm lồng nhau để không cắt nhầm. */
function children(xml: string, names: string[]): string[] {
  const out: string[] = []
  const open = new RegExp(`<w:(${names.join('|')})(?=[\\s>/])`, 'g')
  let m: RegExpExecArray | null
  while ((m = open.exec(xml))) {
    const name = m[1]
    const start = m.index
    const selfClose = xml.slice(start, xml.indexOf('>', start) + 1)
    if (selfClose.endsWith('/>')) { out.push(selfClose); open.lastIndex = start + selfClose.length; continue }
    const re = new RegExp(`<w:${name}(?=[\\s>/])|</w:${name}>`, 'g')
    re.lastIndex = start
    let depth = 0, end = -1, t: RegExpExecArray | null
    while ((t = re.exec(xml))) {
      if (t[0].startsWith('</')) { if (--depth === 0) { end = t.index + t[0].length; break } }
      else {
        const gt = xml.indexOf('>', t.index)
        if (xml[gt - 1] !== '/') depth++
      }
    }
    if (end < 0) break
    out.push(xml.slice(start, end))
    open.lastIndex = end
  }
  return out
}

function readPara(p: string, defSize: number): Para {
  const pPr = p.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/)?.[1] ?? ''
  const pPrNoRun = pPr.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, '')
  let text = '', boldChars = 0, italicChars = 0, size = 0
  for (const r of p.match(/<w:r(?=[\s>])[\s\S]*?<\/w:r>/g) ?? []) {
    const rPr = r.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/)?.[1] ?? ''
    let t = ''
    for (const s of r.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\b[^>]*\/>|<w:cr\/>/g)) {
      if (s[0].startsWith('<w:t') && !s[0].startsWith('<w:tab')) t += dec(s[1] ?? '')
      else if (s[0].startsWith('<w:tab')) t += ' '
      else t += '\n'
    }
    if (!t) continue
    text += t
    const n = t.replace(/\s/g, '').length
    if (onOff(rPr, 'b')) boldChars += n
    if (onOff(rPr, 'i')) italicChars += n
    if (!size) size = Number(attr(rPr, 'sz', 'val') ?? 0) / 2
  }
  const total = text.replace(/\s/g, '').length || 1
  const jc = attr(pPrNoRun, 'jc', 'val') ?? 'left'
  return {
    text,
    align: jc === 'both' || jc === 'distribute' ? 'justify' : jc === 'start' ? 'left' : jc === 'end' ? 'right' : jc,
    bold: boldChars / total > 0.5,
    italic: italicChars / total > 0.5,
    size: size || defSize,
    indLeft: Number(attr(pPrNoRun, 'ind', 'left') ?? attr(pPrNoRun, 'ind', 'start') ?? 0),
    firstLine: Number(attr(pPrNoRun, 'ind', 'firstLine') ?? 0),
  }
}

function readTable(t: string, defSize: number): Table {
  const grid = [...t.matchAll(/<w:gridCol\b[^>]*w:w="(\d+)"/g)].map(m => Number(m[1]))
  const tblBorders = t.match(/<w:tblBorders>([\s\S]*?)<\/w:tblBorders>/)?.[1] ?? ''
  const tableHasBorder = /w:val="(single|thick|double)"/.test(tblBorders) || /<w:tblStyle w:val="(TableGrid|LiBang|a\d*)"/.test(t)
  const body = t.replace(/^<w:tbl(?:\s[^>]*)?>/, '').replace(/<\/w:tbl>$/, '')
  const rows = children(body, ['tr']).map(tr => {
    const trPr = tr.match(/<w:trPr>([\s\S]*?)<\/w:trPr>/)?.[1] ?? ''
    const cells = children(tr.replace(/^<w:tr(?:\s[^>]*)?>/, '').replace(/<\/w:tr>$/, ''), ['tc']).map(tc => {
      const tcPr = tc.match(/<w:tcPr>([\s\S]*?)<\/w:tcPr>/)?.[1] ?? ''
      const tcB = tcPr.match(/<w:tcBorders>([\s\S]*?)<\/w:tcBorders>/)?.[1]
      const border = tcB != null ? /w:val="(single|thick|double)"/.test(tcB) : tableHasBorder
      const vm = tcPr.match(/<w:vMerge(?:\s+w:val="(\w+)")?\s*\/>/)
      const inner = tc.replace(/^<w:tc(?:\s[^>]*)?>/, '').replace(/<\/w:tc>$/, '')
      return {
        paras: children(inner, ['p']).map(p => readPara(p, defSize)),
        span: Number(attr(tcPr, 'gridSpan', 'val') ?? 1),
        border,
        vCont: !!vm && vm[1] !== 'restart',
      }
    })
    return { cells, header: /<w:tblHeader(?:\s+w:val="(true|1|on)")?\s*\/>/.test(trPr) }
  })
  return { grid: grid.length ? grid : [9000], rows }
}

// ─── Ghi Excel ──────────────────────────────────────────────────────────────

interface Style { b: boolean; i: boolean; sz: number; h: string; border: boolean; fmt: 0 | 164 | 165 }

export function docxToXlsx(docx: Buffer, sheetName = 'Đề nghị thanh toán'): Buffer {
  const dz = new PizZip(docx)
  const docXml = dz.file('word/document.xml')?.asText() ?? ''
  const styles = dz.file('word/styles.xml')?.asText() ?? ''
  const defSize = Number(styles.match(/<w:rPrDefault>[\s\S]*?<w:sz w:val="(\d+)"/)?.[1] ?? 22) / 2
  let body = docXml.slice(docXml.indexOf('<w:body>') + 8, docXml.lastIndexOf('</w:body>'))
  body = body.replace(/<w:sdtPr>[\s\S]*?<\/w:sdtPr>|<w:sdtEndPr>[\s\S]*?<\/w:sdtEndPr>|<\/?w:sdt>|<\/?w:sdtContent>/g, '')
  const sect = body.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>\s*$/)?.[0] ?? ''
  const blocks: Block[] = children(body, ['p', 'tbl']).map(x => (x.startsWith('<w:tbl') ? { kind: 't', t: readTable(x, defSize) } : { kind: 'p', p: readPara(x, defSize) }))

  // Cột Excel = lưới của bảng nhiều cột nhất (thường là bảng hóa đơn)
  const tables = blocks.filter((b): b is { kind: 't'; t: Table } => b.kind === 't').map(b => b.t)
  const main = tables.reduce<Table | null>((a, t) => (!a || t.grid.length > a.grid.length ? t : a), null)
  const pgW = Number(attr(sect, 'pgSz', 'w') ?? 11906)
  const mL = Number(attr(sect, 'pgMar', 'left') ?? 1701), mR = Number(attr(sect, 'pgMar', 'right') ?? 1134)
  const textW = pgW - mL - mR
  const cols = main && main.grid.length >= 2 ? main.grid : [textW / 3, textW / 3, textW / 3]
  const NC = cols.length
  const bounds = cols.reduce<number[]>((a, w) => [...a, a[a.length - 1] + w], [0])
  const totalW = bounds[NC]
  const nearest = (x: number) => bounds.reduce((best, b, i) => (Math.abs(b - x) < Math.abs(bounds[best] - x) ? i : best), 0)
  const mapGrid = (grid: number[]) => {
    const scale = totalW / (grid.reduce((a, b) => a + b, 0) || 1)
    const out = [0]
    let acc = 0
    for (let k = 0; k < grid.length; k++) {
      acc += grid[k] * scale
      const prev = out[out.length - 1]
      out.push(k === grid.length - 1 ? NC : Math.min(NC - (grid.length - 1 - k), Math.max(prev + 1, nearest(acc))))
    }
    return out
  }

  // Kiểu ô
  const styleKeys: string[] = []
  const styleList: Style[] = []
  const fontKeys: string[] = ['0|0|11']
  const xf = (s: Style) => {
    const k = JSON.stringify(s)
    let i = styleKeys.indexOf(k)
    if (i < 0) { styleKeys.push(k); styleList.push(s); i = styleKeys.length - 1; const fk = `${+s.b}|${+s.i}|${s.sz}`; if (!fontKeys.includes(fk)) fontKeys.push(fk) }
    return i + 1 // 0 = mặc định
  }

  const rowsXml: string[] = []
  const merges: string[] = []
  let r = 0
  let printTitles: [number, number] | null = null
  const lineCount = (text: string, widthTw: number, size: number) => {
    const cpl = Math.max(4, (widthTw / 20 - 6) / (size * 0.5))
    return text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / cpl)), 0)
  }

  for (const b of blocks) {
    if (b.kind === 'p') {
      r++
      const p = b.p
      const start = p.indLeft > totalW * 0.15 ? Math.min(NC - 1, Math.max(1, nearest(p.indLeft))) : 0
      const widthTw = bounds[NC] - bounds[start]
      const text = (p.firstLine > 200 && p.align !== 'center' ? '      ' : '') + p.text
      const s = xf({ b: p.bold, i: p.italic, sz: p.size, h: p.align, border: false, fmt: 0 })
      const lines = p.text ? lineCount(text, widthTw, p.size) : 1
      const ht = p.text ? lines * p.size * 1.3 + 5 : p.size * 1.2
      const ref = `${colName(start)}${r}`
      rowsXml.push(`<row r="${r}" ht="${ht.toFixed(1)}" customHeight="1">${p.text ? `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>` : ''}</row>`)
      if (p.text && NC - start > 1) merges.push(`${ref}:${colName(NC - 1)}${r}`)
      continue
    }
    // Bảng
    const t = b.t
    const map = mapGrid(t.grid)
    const headerCols: Record<number, string> = {}
    let dataStart = 0
    const firstR = r + 1
    t.rows.forEach((row, ri) => {
      r++
      const cells: string[] = []
      let g = 0, maxLines = 1, size = defSize
      const isTotal = /^(tổng|cộng)/iu.test(row.cells.map(c => c.paras.map(p => p.text).join(' ').trim()).find(x => x) ?? '')
      for (const c of row.cells) {
        const c0 = map[Math.min(g, t.grid.length)], c1 = map[Math.min(g + c.span, t.grid.length)]
        g += c.span
        const text = c.vCont ? '' : c.paras.map(p => p.text).join('\n').trim()
        const p0 = c.paras.find(p => p.text) ?? c.paras[0]
        size = Math.max(size, p0?.size ?? defSize)
        const base: Style = { b: !!p0 && c.paras.filter(p => p.text).every(p => p.bold), i: !!p0?.italic, sz: p0?.size ?? defSize, h: p0?.align ?? 'left', border: c.border, fmt: 0 }
        const ref = `${colName(c0)}${r}`
        if (ri === 0 || row.header) headerCols[c0] = text.toLowerCase()
        const hdr = headerCols[c0] ?? ''
        const moneyCol = /tiền|giá\s*trị|đơn\s*giá|số\s*lượng|^\s*stt\s*$|^\s*tt\s*$/u.test(hdr)
        const dm = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
        if (isTotal && moneyCol && /^-?\d{1,3}(\.\d{3})*$/.test(text) && dataStart) {
          const v = Number(text.replace(/\./g, ''))
          cells.push(`<c r="${ref}" s="${xf({ ...base, fmt: 164 })}"><f>SUM(${colName(c0)}${dataStart}:${colName(c0)}${r - 1})</f><v>${v}</v></c>`)
        } else if (moneyCol && /^-?\d{1,3}(\.\d{3})*$/.test(text) && !(ri === 0 || row.header)) {
          if (!dataStart) dataStart = r
          cells.push(`<c r="${ref}" s="${xf({ ...base, fmt: 164 })}"><v>${Number(text.replace(/\./g, ''))}</v></c>`)
        } else if (dm && +dm[2] <= 12 && +dm[1] <= 31) {
          if (!dataStart && !(ri === 0 || row.header)) dataStart = r
          cells.push(`<c r="${ref}" s="${xf({ ...base, fmt: 165 })}"><v>${serial(+dm[3], +dm[2], +dm[1])}</v></c>`)
        } else {
          cells.push(text ? `<c r="${ref}" s="${xf(base)}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>` : `<c r="${ref}" s="${xf(base)}"/>`)
        }
        // ô gộp: các ô phía sau vẫn cần viền
        for (let k = c0 + 1; k < c1; k++) cells.push(`<c r="${colName(k)}${r}" s="${xf(base)}"/>`)
        if (c1 - c0 > 1) merges.push(`${ref}:${colName(c1 - 1)}${r}`)
        if (text) maxLines = Math.max(maxLines, lineCount(text, bounds[c1] - bounds[c0], base.sz))
      }
      if (row.header && t === main) printTitles = printTitles ? [printTitles[0], r] : [r, r]
      const ht = maxLines * size * 1.3 + 8
      rowsXml.push(`<row r="${r}" ht="${ht.toFixed(1)}" customHeight="1">${cells.join('')}</row>`)
    })
    if (!printTitles && t === main && t.rows.length > 1) printTitles = [firstR, firstR]
  }

  // styles.xml
  const fonts = fontKeys.map(k => { const [b, i, sz] = k.split('|'); return `<font>${b === '1' ? '<b/>' : ''}${i === '1' ? '<i/>' : ''}<sz val="${sz}"/><name val="Times New Roman"/><family val="1"/></font>` })
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>', ...styleList.map(s => {
    const fid = fontKeys.indexOf(`${+s.b}|${+s.i}|${s.sz}`)
    const h = ['left', 'center', 'right', 'justify'].includes(s.h) ? s.h : 'left'
    return `<xf numFmtId="${s.fmt}" fontId="${fid}" fillId="0" borderId="${s.border ? 1 : 0}" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"${s.fmt ? ' applyNumberFormat="1"' : ''}><alignment horizontal="${h}" vertical="center" wrapText="1"/></xf>`
  })]
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="${fonts.length}">${fonts.join('')}</fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

  const inch = (tw: string | undefined, d: number) => (tw ? Number(tw) / 1440 : d).toFixed(3)
  const colsXml = cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${(w / 105).toFixed(2)}" customWidth="1"/>`).join('')
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${colName(NC - 1)}${Math.max(1, r)}"/>
<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>${colsXml}</cols>
<sheetData>${rowsXml.join('')}</sheetData>
${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}
<printOptions horizontalCentered="1"/>
<pageMargins left="${inch(attr(sect, 'pgMar', 'left'), 1.18)}" right="${inch(attr(sect, 'pgMar', 'right'), 0.79)}" top="${inch(attr(sect, 'pgMar', 'top'), 0.79)}" bottom="${inch(attr(sect, 'pgMar', 'bottom'), 0.79)}" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>
</worksheet>`

  const sn = sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)
  const zip = new PizZip()
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`)
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
  const pt = printTitles as [number, number] | null
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="${esc(sn)}" sheetId="1" r:id="rId1"/></sheets>${pt ? `<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${esc(sn)}'!$${pt[0]}:$${pt[1]}</definedName></definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`)
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  zip.file('xl/styles.xml', stylesXml)
  zip.file('xl/worksheets/sheet1.xml', sheetXml)
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer
}
