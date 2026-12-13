import JSZip from 'jszip'

// A small reader/writer for .xlsx files that changes only the cells we fill.
// Marketplace templates carry dropdowns, formulas, protection and hidden checks; re-saving the file with a
// spreadsheet library can quietly drop some of that, so we edit the sheet XML in place instead.

const decode = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
const encode = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    // Characters XML 1.0 does not allow at all.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')

export function colToIndex(col) {
  let n = 0
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n
}
export function indexToCol(n) {
  let s = ''
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

const textOf = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('')

export async function openWorkbook(buffer) {
  let zip
  // Old Excel 97-2003 (.xls) files start with this signature. Flipkart's templates are named .xls but are
  // usually .xlsx inside (fine); only a really old-format file, e.g. one re-saved as "Excel 97-2004", ends here.
  if (Buffer.isBuffer(buffer) && buffer.subarray(0, 4).toString('hex') === 'd0cf11e0') {
    const err = new Error('This file is saved in the old Excel 97-2003 format. Open it in Excel, choose File → Save As, pick “Excel Workbook (.xlsx)” as the format, keep the same name, and upload that copy.')
    err.code = 'NOT_XLSX'
    throw err
  }
  try {
    zip = await JSZip.loadAsync(buffer)
  } catch {
    const err = new Error('This is not an Excel (.xlsx) file.')
    err.code = 'NOT_XLSX'
    throw err
  }
  const wbXml = await zip.file('xl/workbook.xml')?.async('string')
  const relsXml = await zip.file('xl/_rels/workbook.xml.rels')?.async('string')
  if (!wbXml || !relsXml) {
    const err = new Error('This is not an Excel (.xlsx) file.')
    err.code = 'NOT_XLSX'
    throw err
  }
  const rels = new Map(
    [...relsXml.matchAll(/<Relationship\b[^>]*>/g)].map((m) => [
      /\bId="([^"]+)"/.exec(m[0])?.[1],
      /\bTarget="([^"]+)"/.exec(m[0])?.[1],
    ]),
  )
  const sheets = [...wbXml.matchAll(/<sheet\b[^>]*\/?>/g)].map((m) => {
    const name = decode(/\bname="([^"]*)"/.exec(m[0])[1])
    const rid = /\br:id="([^"]+)"/.exec(m[0])?.[1]
    let target = rels.get(rid) || ''
    target = target.startsWith('/') ? target.slice(1) : `xl/${target}`
    return { name, path: target, hidden: /\bstate="(hidden|veryHidden)"/.test(m[0]) }
  })
  const ssXml = (await zip.file('xl/sharedStrings.xml')?.async('string')) || ''
  const sharedStrings = [...ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]))
  return { zip, sheets, sharedStrings }
}

const ROW_RE = /<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g
const CELL_RE = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g

function parseCell(attrs, inner, sharedStrings) {
  const ref = /\br="([A-Z]+)(\d+)"/.exec(attrs)
  const type = /\bt="([^"]+)"/.exec(attrs)?.[1]
  const v = inner ? /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] : undefined
  const f = inner ? /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(inner)?.[1] : undefined
  const style = /\bs="(\d+)"/.exec(attrs)?.[1]
  let value = null
  if (type === 's' && v !== undefined) value = sharedStrings[Number(v)] ?? null
  else if (type === 'inlineStr' && inner) value = textOf(inner)
  else if (v !== undefined) value = decode(v)
  return { col: ref[1], row: Number(ref[2]), value, formula: f !== undefined ? decode(f) : null, style: style === undefined ? null : Number(style) }
}

/** Reads a sheet into rows: Map(rowNumber -> Map(columnLetters -> { value, formula, style })). Empty cells are left out unless withStyles. */
export async function readSheet(wb, sheetName, { maxRow = Infinity, withStyles = false } = {}) {
  const sheet = wb.sheets.find((s) => s.name === sheetName)
  if (!sheet) return null
  const xml = await wb.zip.file(sheet.path)?.async('string')
  const rows = new Map()
  if (!xml) return { rows, lastRow: 0 }
  let lastRow = 0
  for (const m of xml.matchAll(ROW_RE)) {
    const r = Number(/\br="(\d+)"/.exec(m[0])?.[1])
    if (r > lastRow) lastRow = r
    if (r > maxRow) continue
    const cells = new Map()
    for (const c of m[0].matchAll(CELL_RE)) {
      const cell = parseCell(c[1], c[2], wb.sharedStrings)
      if (cell.value !== null || cell.formula !== null || (withStyles && cell.style !== null)) cells.set(cell.col, cell)
    }
    rows.set(r, cells)
  }
  const dim = /<dimension ref="[A-Z]+\d+:[A-Z]+(\d+)"/.exec(xml)
  if (dim) lastRow = Math.max(lastRow, Number(dim[1]))
  return { rows, lastRow }
}

/**
 * Extra facts about a sheet that templates use to mark their fields:
 *   hiddenCols   column letters hidden in the sheet
 *   validations  [{ type, cols: Set(letters), firstRow, formula1 }] (dropdowns and other checks)
 */
export async function readSheetMeta(wb, sheetName) {
  const sheet = wb.sheets.find((s) => s.name === sheetName)
  const xml = (sheet && (await wb.zip.file(sheet.path)?.async('string'))) || ''
  const hiddenCols = new Set()
  for (const m of xml.matchAll(/<col\b[^>]*\/?>/g)) {
    if (!/\bhidden="(1|true)"/.test(m[0])) continue
    const min = Number(/\bmin="(\d+)"/.exec(m[0])?.[1])
    const max = Number(/\bmax="(\d+)"/.exec(m[0])?.[1])
    for (let i = min; i <= max && i - min < 1000; i++) hiddenCols.add(indexToCol(i))
  }
  const validations = []
  for (const m of xml.matchAll(/<dataValidation\b([^>]*)>([\s\S]*?)<\/dataValidation>/g)) {
    const type = /\btype="([^"]+)"/.exec(m[1])?.[1] || ''
    const sqref = /\bsqref="([^"]+)"/.exec(m[1])?.[1] || ''
    const f1 = /<formula1>([\s\S]*?)<\/formula1>/.exec(m[2])?.[1]
    const cols = new Set()
    let firstRow = Infinity
    for (const part of sqref.split(/\s+/)) {
      const r = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(part)
      if (!r) continue
      const a = colToIndex(r[1])
      const b = colToIndex(r[3] || r[1])
      for (let i = a; i <= b && i - a < 1000; i++) cols.add(indexToCol(i))
      firstRow = Math.min(firstRow, Number(r[2]))
    }
    validations.push({ type, cols, firstRow, formula1: f1 === undefined ? null : decode(f1) })
  }
  return { hiddenCols, validations }
}

/** Named ranges of the workbook: Map(name -> reference), e.g. "DropDownValuesForColumn27" -> "Sheet!$A$1:$A$247". */
export async function readDefinedNames(wb) {
  const xml = (await wb.zip.file('xl/workbook.xml')?.async('string')) || ''
  const names = new Map()
  for (const m of xml.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)) {
    if (/\blocalSheetId=/.test(m[1])) continue
    const name = /\bname="([^"]+)"/.exec(m[1])?.[1]
    if (name) names.set(decode(name), decode(m[2]))
  }
  return names
}

/** The values in a range like "'Sheet name'!$A$1:$A$40" (one column), or [] if it can't be read. */
export async function readRangeValues(wb, ref) {
  const m = /^'?(.+?)'?!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(String(ref).trim())
  if (!m) return []
  const sheetName = m[1].replace(/''/g, "'")
  const col = m[2]
  const from = Number(m[3])
  const to = Number(m[5] || m[3])
  const sheet = await readSheet(wb, sheetName, { maxRow: to })
  if (!sheet) return []
  const out = []
  for (let r = from; r <= to; r++) {
    const v = sheet.rows.get(r)?.get(col)?.value
    if (v !== null && v !== undefined && String(v).trim() !== '') out.push(String(v).trim())
  }
  return out
}

// Excel's built-in palette (the colours an "indexed" fill refers to), only the ones templates use to mark fields.
const INDEXED = { 12: '0000FF', 22: 'C0C0C0', 17: '008000', 43: 'FFFF99', 46: 'CC99FF', 44: '99CCFF', 30: '0066CC', 40: '00CCFF', 13: 'FFFF00', 11: '00FF00' }

/** The background colour (6 hex digits) of each cell style: Map(styleIndex -> 'RRGGBB' | null). */
export async function readStyleFills(wb) {
  const xml = (await wb.zip.file('xl/styles.xml')?.async('string')) || ''
  const fillsXml = /<fills\b[^>]*>([\s\S]*?)<\/fills>/.exec(xml)?.[1] || ''
  const fills = [...fillsXml.matchAll(/<fill\b[^>]*?(?:\/>|>([\s\S]*?)<\/fill>)/g)].map((m) => {
    const fg = /<fgColor\b([^>]*)\/?>/.exec(m[1] || '')?.[1] || ''
    const rgb = /\brgb="([0-9A-Fa-f]{6,8})"/.exec(fg)?.[1]
    if (rgb) return rgb.slice(-6).toUpperCase()
    const idx = /\bindexed="(\d+)"/.exec(fg)?.[1]
    return idx !== undefined ? INDEXED[idx] || null : null
  })
  const xfsXml = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] || ''
  const styles = new Map()
  ;[...xfsXml.matchAll(/<xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g)].forEach((m, i) => {
    const fillId = Number(/\bfillId="(\d+)"/.exec(m[1])?.[1] ?? 0)
    styles.set(i, fills[fillId] ?? null)
  })
  return styles
}

function cellXml(ref, value, styleAttr, formula) {
  const s = styleAttr ? ` s="${styleAttr}"` : ''
  if (formula != null) {
    if (value === undefined || value === null || value === '') return `<c r="${ref}"${s}><f>${encode(formula)}</f></c>`
    if (typeof value === 'number') return `<c r="${ref}"${s}><f>${encode(formula)}</f><v>${value}</v></c>`
    return `<c r="${ref}"${s} t="str"><f>${encode(formula)}</f><v>${encode(value)}</v></c>`
  }
  if (typeof value === 'number') return `<c r="${ref}"${s}><v>${value}</v></c>`
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${encode(value)}</t></is></c>`
}

/**
 * Writes values into a sheet of the workbook and returns the new file.
 * rows: Map(rowNumber -> Map(columnLetters -> value | { value, formula } | { clear: true })), value is a string or number.
 * { clear: true } empties the cell (keeping its style), e.g. to take out a formula the template carries.
 * Cells not mentioned stay exactly as they were.
 */
export async function writeCells(buffer, sheetName, rows) {
  const wb = await openWorkbook(buffer)
  const sheet = wb.sheets.find((s) => s.name === sheetName)
  if (!sheet) throw new Error(`Sheet "${sheetName}" not found in the template.`)
  let xml = await wb.zip.file(sheet.path).async('string')
  const pending = new Map(rows)

  const buildRow = (rowAttrs, existingInner, r) => {
    const updates = pending.get(r)
    pending.delete(r)
    const cells = new Map()
    for (const c of (existingInner || '').matchAll(CELL_RE)) {
      const col = /\br="([A-Z]+)\d+"/.exec(c[1])[1]
      cells.set(col, { xml: c[0], style: /\bs="(\d+)"/.exec(c[1])?.[1] })
    }
    for (const [col, raw] of updates) {
      if (raw?.clear) {
        const style = cells.get(col)?.style
        if (cells.has(col)) cells.set(col, { xml: `<c r="${col}${r}"${style ? ` s="${style}"` : ''}/>`, style })
        continue
      }
      const { value, formula } = raw !== null && typeof raw === 'object' ? raw : { value: raw, formula: null }
      if ((value === null || value === undefined || value === '') && formula == null) continue
      cells.set(col, { xml: cellXml(`${col}${r}`, value, cells.get(col)?.style, formula) })
    }
    const inner = [...cells.entries()].sort((a, b) => colToIndex(a[0]) - colToIndex(b[0])).map(([, c]) => c.xml).join('')
    // Drop the "spans" hint: it may no longer match the cells.
    return `<row${rowAttrs.replace(/\sspans="[^"]*"/, '')}>${inner}</row>`
  }

  xml = xml.replace(ROW_RE, (rowXml) => {
    const r = Number(/\br="(\d+)"/.exec(rowXml)?.[1])
    if (!pending.has(r)) return rowXml
    const m = /^<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)$/.exec(rowXml)
    return buildRow(m[1], m[2], r)
  })
  // Rows that didn't exist yet are added in order.
  if (pending.size) {
    const extra = [...pending.keys()].sort((a, b) => a - b).map((r) => buildRow(` r="${r}"`, '', r)).join('')
    xml = xml.includes('<sheetData/>')
      ? xml.replace('<sheetData/>', `<sheetData>${extra}</sheetData>`)
      : xml.replace('</sheetData>', `${extra}</sheetData>`)
  }
  wb.zip.file(sheet.path, xml)

  // Ask Excel to recalculate formulas when the file is opened.
  const wbPath = 'xl/workbook.xml'
  let wbXml = await wb.zip.file(wbPath).async('string')
  if (/<calcPr\b[^>]*\bfullCalcOnLoad=/.test(wbXml)) wbXml = wbXml.replace(/fullCalcOnLoad="[^"]*"/, 'fullCalcOnLoad="1"')
  else if (/<calcPr\b/.test(wbXml)) wbXml = wbXml.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"')
  else if (wbXml.includes('</definedNames>')) wbXml = wbXml.replace('</definedNames>', '</definedNames><calcPr fullCalcOnLoad="1"/>')
  else wbXml = wbXml.replace('</sheets>', '</sheets><calcPr fullCalcOnLoad="1"/>')
  wb.zip.file(wbPath, wbXml)

  return wb.zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}
