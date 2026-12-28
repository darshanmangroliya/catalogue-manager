import { openWorkbook, readSheet, writeCells } from './xlsx.service.js'
import { isOldExcel, xlsToXlsx } from './xlsConvert.service.js'
import { parseTemplate } from './templateImport.service.js'
import { RESULT_HEADERS, classify, headerName, skuKeyOf } from './qcResult.service.js'

const str = (v) => (v === null || v === undefined ? '' : String(v).trim())
const bad = (message) => Object.assign(new Error(message), { code: 'BAD_FILE' })

/**
 * Reads a whole QC result file (it is the marketplace's template with the sarees and the result columns filled in),
 * without needing the file this app made.
 * → { marketplace, sheetName, rows: [{ row, sku, skuKey, result, reason, fsn, values: { header: value } }] }
 */
export async function readFailedFile(buffer) {
  let file
  let parsed
  let wb
  try {
    file = isOldExcel(buffer) ? await xlsToXlsx(buffer) : buffer
    parsed = await parseTemplate(file)
    wb = await openWorkbook(file)
  } catch (err) {
    if (['BAD_TEMPLATE', 'NOT_XLSX'].includes(err.code)) {
      throw bad('This is not a QC result file. Download it from the seller panel after QC: it is the Excel file you uploaded, with the marketplace\'s result columns filled in.')
    }
    throw bad('This Excel file could not be read. Download it from the seller panel again.')
  }
  const { rows } = await readSheet(wb, parsed.sheetName)
  // The result columns, by the name on the header row.
  const resultCols = {}
  for (const [col, cell] of rows.get(parsed.headerRow) || []) {
    const name = headerName(cell.value)
    for (const [key, names] of Object.entries(RESULT_HEADERS)) if (!resultCols[key] && names.includes(name)) resultCols[key] = col
  }
  const skuCols = parsed.columns.filter((c) => c.rowField === 'sku').sort((a, b) => Number(/sku/i.test(b.header)) - Number(/sku/i.test(a.header)))
  const out = []
  for (const [n, cells] of [...rows].sort((a, b) => a[0] - b[0])) {
    if (n < parsed.firstDataRow) continue
    const sku = skuCols.map((c) => str(cells.get(c.col)?.value)).find(Boolean)
    if (!sku) continue
    const raw = Object.fromEntries(Object.entries(resultCols).map(([k, col]) => [k, cells.get(col)?.value]))
    const { result, fsn } = classify(raw)
    const values = {}
    for (const c of parsed.columns) {
      // Calculated cells are kept too: another version of the template may ask for them (Meesho's importer details).
      if (c.source === 'system') continue
      const v = str(cells.get(c.col)?.value)
      if (v) values[c.header] = v
    }
    out.push({ row: n, sku, skuKey: skuKeyOf(sku), result, reason: [raw.qcReason, raw.dataReason, raw.errorMessage].map(str).filter(Boolean).join('\n1. '), fsn, values })
  }
  if (!out.length) throw bad('There are no sarees in this file. Choose the result file the seller panel gives back after QC, not an empty template.')
  if (!out.some((r) => r.result)) throw bad('This file has no QC result yet. Download it again from the seller panel once QC is done.')
  return { marketplace: parsed.marketplace, sheetName: parsed.sheetName, rows: out }
}

/**
 * The template without any sarees left in it. A file added as a template may be one that was filled before, and a
 * leftover photo or value must never end up on another saree. Formulas stay.
 */
export async function withoutSarees(buffer, { sheetName, firstDataRow }) {
  const { rows } = await readSheet(await openWorkbook(buffer), sheetName)
  const wipe = new Map()
  for (const [r, cells] of rows) {
    if (r < firstDataRow) continue
    const filled = [...cells].filter(([, c]) => c.formula === null && str(c.value))
    if (filled.length) wipe.set(r, new Map(filled.map(([col]) => [col, { clear: true }])))
  }
  return wipe.size ? writeCells(buffer, sheetName, wipe) : buffer
}
