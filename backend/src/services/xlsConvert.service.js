import JSZip from 'jszip'
import { createRequire } from 'node:module'
import { indexToCol } from './xlsx.service.js'

// The CommonJS build of SheetJS includes its file-container reader (CFB); the ESM build doesn't export it.
const XLSX = createRequire(import.meta.url)('xlsx')

// Flipkart sometimes hands out its listing template as a real Excel 97-2003 (.xls) file. The app fills .xlsx
// files, so such a file is turned into an .xlsx here, keeping what the template reader and Flipkart need:
// every sheet with its values and formulas, hidden sheets and columns, named ranges, merged cells, the header
// colours and the dropdowns/checks. SheetJS reads the cells; the dropdowns and the colour palette are read
// from the file's own records, because SheetJS doesn't keep them. Macros, fonts, borders and sheet protection
// are not carried over (Flipkart reads only the values).

export const isOldExcel = (buffer) => Buffer.isBuffer(buffer) && buffer.subarray(0, 4).toString('hex') === 'd0cf11e0'

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')

// ---- The raw .xls records (BIFF8) -----------------------------------------------------------------------

function* records(buf) {
  let pos = 0
  while (pos + 4 <= buf.length) {
    const type = buf.readUInt16LE(pos)
    const len = buf.readUInt16LE(pos + 2)
    yield { type, offset: pos, data: buf.subarray(pos + 4, pos + 4 + len) }
    pos += 4 + len
  }
}

// XLUnicodeString: 2-byte length, 1 flags byte, then 1- or 2-byte characters.
function unicodeString(data, pos, cchBytes = 2) {
  const cch = cchBytes === 2 ? data.readUInt16LE(pos) : data.readUInt8(pos)
  pos += cchBytes
  const wide = data.readUInt8(pos) & 1
  pos += 1
  const bytes = cch * (wide ? 2 : 1)
  const text = wide ? data.subarray(pos, pos + bytes).toString('utf16le') : data.subarray(pos, pos + bytes).toString('latin1')
  return { text, end: pos + bytes }
}

const quoteSheet = (name) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`)
const cellRef = (row, col, abs = true) => `${abs ? '$' : ''}${indexToCol((col & 0x3fff) + 1)}${abs ? '$' : ''}${row + 1}`

/** Turns a data-validation formula (parsed tokens) into the text an .xlsx file uses, or null. */
function formulaText(rgce, ctx) {
  const out = []
  let p = 0
  while (p < rgce.length) {
    const ptg = rgce[p++]
    switch (ptg) {
      case 0x17: { // ptgStr: an explicit list, items separated by NUL
        const s = unicodeString(rgce, p, 1)
        p = s.end
        out.push(`"${s.text.split('\u0000').join(',').replace(/"/g, '""')}"`)
        break
      }
      case 0x1e: out.push(String(rgce.readUInt16LE(p))); p += 2; break // ptgInt
      case 0x1f: out.push(String(rgce.readDoubleLE(p))); p += 8; break // ptgNum
      case 0x23: case 0x43: case 0x63: { // ptgName
        const name = ctx.names[rgce.readUInt32LE(p) - 1]
        p += 4
        if (!name) return null
        out.push(name)
        break
      }
      case 0x24: case 0x44: case 0x64: // ptgRef
        out.push(cellRef(rgce.readUInt16LE(p), rgce.readUInt16LE(p + 2)))
        p += 4
        break
      case 0x25: case 0x45: case 0x65: // ptgArea
        out.push(`${cellRef(rgce.readUInt16LE(p), rgce.readUInt16LE(p + 4))}:${cellRef(rgce.readUInt16LE(p + 2), rgce.readUInt16LE(p + 6))}`)
        p += 8
        break
      case 0x3a: case 0x5a: case 0x7a: { // ptgRef3d
        const sheet = ctx.sheetOfXti(rgce.readUInt16LE(p))
        if (!sheet) return null
        out.push(`${quoteSheet(sheet)}!${cellRef(rgce.readUInt16LE(p + 2), rgce.readUInt16LE(p + 4))}`)
        p += 6
        break
      }
      case 0x3b: case 0x5b: case 0x7b: { // ptgArea3d
        const sheet = ctx.sheetOfXti(rgce.readUInt16LE(p))
        if (!sheet) return null
        out.push(`${quoteSheet(sheet)}!${cellRef(rgce.readUInt16LE(p + 2), rgce.readUInt16LE(p + 6))}:${cellRef(rgce.readUInt16LE(p + 4), rgce.readUInt16LE(p + 8))}`)
        p += 10
        break
      }
      default:
        return null // anything else (a calculated rule) is left out
    }
  }
  return out.length === 1 ? out[0] : null
}

const DV_TYPES = ['none', 'whole', 'decimal', 'list', 'date', 'time', 'textLength', 'custom']
const DV_OPERATORS = ['between', 'notBetween', 'equal', 'notEqual', 'greaterThan', 'lessThan', 'greaterThanOrEqual', 'lessThanOrEqual']

/** Reads the palette, the named ranges and every sheet's data validations straight from the .xls records. */
export function readBiffExtras(stream) {
  const sheetsAt = new Map() // stream offset of a sheet's BOF -> sheet name
  const sheetNames = []
  const names = []
  const xti = []
  let palette = null
  const validations = new Map() // sheet name -> [{ type, operator, allowBlank, sqref, formula1Rgce, formula2Rgce }]
  let current = null
  let inGlobals = true
  for (const r of records(stream)) {
    if (r.type === 0x0809) { // BOF
      if (sheetsAt.has(r.offset)) { current = sheetsAt.get(r.offset); inGlobals = false }
      continue
    }
    if (inGlobals) {
      if (r.type === 0x0085) { // BOUNDSHEET
        const name = unicodeString(r.data, 6, 1).text
        sheetsAt.set(r.data.readUInt32LE(0), name)
        sheetNames.push(name)
      } else if (r.type === 0x0092) { // PALETTE: colours 8.. of the indexed palette
        const n = r.data.readUInt16LE(0)
        palette = []
        for (let i = 0; i < n; i++) palette.push(r.data.subarray(2 + i * 4, 5 + i * 4).toString('hex').toUpperCase())
      } else if (r.type === 0x0018) { // NAME
        const flags = r.data.readUInt16LE(0)
        const cch = r.data.readUInt8(3)
        const wide = r.data.readUInt8(14) & 1
        const raw = wide ? r.data.subarray(15, 15 + cch * 2).toString('utf16le') : r.data.subarray(15, 15 + cch).toString('latin1')
        names.push(flags & 0x20 ? `_builtin${raw.charCodeAt(0)}` : raw)
      } else if (r.type === 0x0017) { // EXTERNSHEET
        const n = r.data.readUInt16LE(0)
        for (let i = 0; i < n; i++) xti.push(r.data.readUInt16LE(2 + i * 6 + 2))
      }
      continue
    }
    if (r.type === 0x01be && current) { // DV
      try {
        const d = r.data
        const flags = d.readUInt32LE(0)
        let p = 4
        for (let i = 0; i < 4; i++) p = unicodeString(d, p).end // prompt title, error title, prompt, error
        const cce1 = d.readUInt16LE(p); p += 4
        const f1 = d.subarray(p, p + cce1); p += cce1
        const cce2 = d.readUInt16LE(p); p += 4
        const f2 = d.subarray(p, p + cce2); p += cce2
        const cref = d.readUInt16LE(p); p += 2
        const refs = []
        for (let i = 0; i < cref; i++, p += 8) {
          const [r1, r2, c1, c2] = [d.readUInt16LE(p), d.readUInt16LE(p + 2), d.readUInt16LE(p + 4), d.readUInt16LE(p + 6)]
          refs.push(r1 === r2 && c1 === c2 ? cellRef(r1, c1, false) : `${cellRef(r1, c1, false)}:${cellRef(r2, c2, false)}`)
        }
        if (!validations.has(current)) validations.set(current, [])
        validations.get(current).push({
          type: DV_TYPES[flags & 0x0f] || 'none',
          operator: DV_OPERATORS[(flags >> 20) & 0x0f] || 'between',
          allowBlank: Boolean(flags & 0x100),
          sqref: refs.join(' '),
          f1,
          f2,
        })
      } catch {
        // A record we can't read is skipped; the template reader copes with a missing dropdown.
      }
    }
  }
  const ctx = { names, sheetOfXti: (i) => sheetNames[xti[i]] }
  for (const list of validations.values()) {
    for (const v of list) {
      v.formula1 = v.f1.length ? formulaText(v.f1, ctx) : null
      v.formula2 = v.f2.length ? formulaText(v.f2, ctx) : null
    }
  }
  return { palette, validations }
}

// ---- Writing the .xlsx ----------------------------------------------------------------------------------

// Excel's default palette, for colours a file doesn't redefine (index 8 onwards).
const DEFAULT_PALETTE = [
  '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '800000', '008000', '000080', '808000',
  '800080', '008080', 'C0C0C0', '808080', '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF',
  '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF', '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99',
  '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99', '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696',
  '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333',
]

/** Converts a real .xls file into an .xlsx file (Buffer). */
export async function xlsToXlsx(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellStyles: true, cellFormula: true, cellNF: true, bookVBA: false })
  const cfb = XLSX.CFB.read(buffer, { type: 'buffer' })
  const entry = XLSX.CFB.find(cfb, 'Workbook') || XLSX.CFB.find(cfb, 'Book')
  const extras = entry ? readBiffExtras(Buffer.from(entry.content)) : { palette: null, validations: new Map() }
  const palette = extras.palette || DEFAULT_PALETTE
  // A fill colour is written as the palette slot it came from, as Excel does, so the template reader sees
  // the same colours whether a file was converted here or re-saved in Excel.
  const slotOf = (rgb) => {
    const i = palette.indexOf(String(rgb).toUpperCase())
    return i >= 0 ? i + 8 : null
  }

  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>']
  const fillIds = new Map()
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']
  const xfIds = new Map()
  const styleOf = (cell) => {
    const rgb = cell.s?.patternType === 'solid' ? cell.s.fgColor?.rgb : null
    const text = cell.z === '@'
    let fillId = 0
    if (rgb && rgb !== 'FFFFFF') {
      if (!fillIds.has(rgb)) {
        const slot = slotOf(rgb)
        fills.push(`<fill><patternFill patternType="solid"><fgColor ${slot !== null ? `indexed="${slot}"` : `rgb="FF${rgb}"`}/><bgColor indexed="64"/></patternFill></fill>`)
        fillIds.set(rgb, fills.length - 1)
      }
      fillId = fillIds.get(rgb)
    }
    if (!fillId && !text) return 0
    const key = `${fillId}|${text}`
    if (!xfIds.has(key)) {
      xfs.push(`<xf numFmtId="${text ? 49 : 0}" fontId="0" fillId="${fillId}" borderId="0" xfId="0"${fillId ? ' applyFill="1"' : ''}${text ? ' applyNumberFormat="1"' : ''}/>`)
      xfIds.set(key, xfs.length - 1)
    }
    return xfIds.get(key)
  }

  const zip = new JSZip()
  const sheetEntries = []
  wb.SheetNames.forEach((name, i) => {
    const ws = wb.Sheets[name]
    const rows = new Map()
    for (const [ref, cell] of Object.entries(ws)) {
      if (ref[0] === '!') continue
      const { r, c } = XLSX.utils.decode_cell(ref)
      if (!rows.has(r)) rows.set(r, [])
      rows.get(r).push([c, ref, cell])
    }
    const rowXml = [...rows.keys()].sort((a, b) => a - b).map((r) => {
      const cells = rows.get(r).sort((a, b) => a[0] - b[0]).map(([, ref, cell]) => {
        const s = styleOf(cell)
        const sAttr = s ? ` s="${s}"` : ''
        const f = cell.f ? `<f>${esc(cell.f)}</f>` : ''
        if (cell.t === 'n') return `<c r="${ref}"${sAttr}>${f}<v>${cell.v}</v></c>`
        if (cell.t === 'b') return `<c r="${ref}"${sAttr} t="b">${f}<v>${cell.v ? 1 : 0}</v></c>`
        if (cell.t === 'e' || cell.t === 'z' || cell.v === undefined || cell.v === null) return f ? `<c r="${ref}"${sAttr}>${f}</c>` : (s ? `<c r="${ref}"${sAttr}/>` : '')
        const v = cell.v instanceof Date ? cell.w || cell.v.toISOString() : String(cell.v)
        if (f) return `<c r="${ref}"${sAttr} t="str">${f}<v>${esc(v)}</v></c>`
        return `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
      }).join('')
      return `<row r="${r + 1}">${cells}</row>`
    }).join('')
    const cols = (ws['!cols'] || []).map((c, ci) => (c ? `<col min="${ci + 1}" max="${ci + 1}"${c.width ? ` width="${c.width}" customWidth="1"` : ''}${c.hidden ? ' hidden="1"' : ''}/>` : '')).join('')
    const merges = (ws['!merges'] || []).map((m) => `<mergeCell ref="${XLSX.utils.encode_range(m)}"/>`).join('')
    const dvs = (extras.validations.get(name) || []).filter((v) => v.type !== 'none' && v.sqref && v.formula1 !== null).map((v) =>
      `<dataValidation type="${v.type}"${v.type !== 'list' && v.type !== 'custom' ? ` operator="${v.operator}"` : ''}${v.allowBlank ? ' allowBlank="1"' : ''} showErrorMessage="1" sqref="${v.sqref}">` +
      `<formula1>${esc(v.formula1)}</formula1>${v.formula2 ? `<formula2>${esc(v.formula2)}</formula2>` : ''}</dataValidation>`).join('')
    const dim = ws['!ref'] ? `<dimension ref="${ws['!ref']}"/>` : ''
    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      `${dim}${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rowXml}</sheetData>` +
      `${merges ? `<mergeCells count="${ws['!merges'].length}">${merges}</mergeCells>` : ''}` +
      `${dvs ? `<dataValidations>${dvs}</dataValidations>` : ''}</worksheet>`
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, xml)
    const hidden = wb.Workbook?.Sheets?.[i]?.Hidden
    sheetEntries.push(`<sheet name="${esc(name)}" sheetId="${i + 1}"${hidden === 1 ? ' state="hidden"' : hidden === 2 ? ' state="veryHidden"' : ''} r:id="rId${i + 1}"/>`)
  })

  const definedNames = (wb.Workbook?.Names || [])
    .filter((n) => n.Name && n.Ref && !/^_xlfn\./.test(n.Name) && !/#(REF|NAME)[!?]/.test(n.Ref))
    .map((n) => `<definedName name="${esc(n.Name)}"${n.Sheet !== undefined ? ` localSheetId="${n.Sheet}"` : ''}${n.Hidden ? ' hidden="1"' : ''}>${esc(n.Ref)}</definedName>`).join('')
  // At least one sheet must be visible.
  const firstVisible = Math.max(0, (wb.Workbook?.Sheets || []).findIndex((s) => !s?.Hidden))

  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    wb.SheetNames.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
    '</Types>')
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
  zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    wb.SheetNames.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
    `<Relationship Id="rId${wb.SheetNames.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<bookViews><workbookView activeTab="${firstVisible}"/></bookViews>` +
    `<sheets>${sheetEntries.join('')}</sheets>${definedNames ? `<definedNames>${definedNames}</definedNames>` : ''}<calcPr calcId="0"/></workbook>`)
  zip.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<colors><indexedColors>${[...DEFAULT_PALETTE.slice(0, 8), ...palette].map((c) => `<rgbColor rgb="00${c}"/>`).join('')}</indexedColors></colors>` +
    '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
    `<fills count="${fills.length}">${fills.join('')}</fills>` +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}
