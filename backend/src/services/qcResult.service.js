import { openWorkbook, readSheet } from './xlsx.service.js'
import { isOldExcel, xlsToXlsx } from './xlsConvert.service.js'

// Reads the result file a marketplace gives back after QC, to mark each saree of a made file live or rejected.
// Both result files are the template itself with the marketplace's own columns filled in:
//   Flipkart: "Catalog QC Status", "QC Failed Reason (if any)", "Product Data Status", "Disapproval Reason (if any)",
//             and "Flipkart Serial Number" (the FSN) once the product exists.
//   Meesho:   "ERROR STATUS" and "ERROR MESSAGE" ("For system use").
// Headers are matched by name on their first line (Meesho writes the name, then a description, in one cell), so
// newer templates with moved columns still read. Row values are classified loosely, because the exact words
// differ between files: anything saying failed / rejected / disapproved / error (or giving a reason) is rejected;
// passed / approved / success / live is live; anything else (empty, "in progress") is left as it was.

const SKU_HEADERS = ['seller sku id', 'sku id', 'product id / style id', 'seller sku', 'sku', 'style code']
export const RESULT_HEADERS = {
  qcStatus: ['catalog qc status', 'qc status'],
  qcReason: ['qc failed reason (if any)', 'qc failed reason', 'qc reason'],
  dataStatus: ['product data status'],
  dataReason: ['disapproval reason (if any)', 'disapproval reason'],
  fsn: ['flipkart serial number', 'fsn'],
  errorStatus: ['error status'],
  errorMessage: ['error message'],
}

export const headerName = (v) => String(v ?? '').split(/\r?\n/).map((s) => s.trim()).find(Boolean)?.toLowerCase().replace(/\s+/g, ' ') || ''
const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
export const skuKeyOf = (s) => text(s).toUpperCase()

const FAIL = /fail|reject|disapprov|error|invalid|blocked/i
const PASS = /pass|approv|success|live|complete|done|^ok$|active/i

/** One result row → { result: 'live' | 'rejected' | null, reason, fsn }. */
export function classify(cells) {
  const qcStatus = text(cells.qcStatus)
  const dataStatus = text(cells.dataStatus)
  const errorStatus = text(cells.errorStatus)
  const reasons = [cells.qcReason, cells.dataReason, cells.errorMessage].map(text).filter(Boolean)
  const statuses = [qcStatus, dataStatus, errorStatus].filter(Boolean)
  const fsn = text(cells.fsn)
  // A status saying so, or a reason with no status saying it passed.
  const failed = statuses.some((s) => FAIL.test(s) && !/^no errors?$/i.test(s)) || (reasons.length > 0 && !statuses.some((s) => PASS.test(s) && !FAIL.test(s)))
  if (failed) return { result: 'rejected', reason: reasons.join(' · ') || statuses.join(' · '), fsn: fsn || null }
  if (statuses.some((s) => PASS.test(s) || /^no errors?$/i.test(s))) return { result: 'live', reason: '', fsn: fsn || null }
  return { result: null, reason: '', fsn: fsn || null }
}

/**
 * Finds the result columns in the file and returns one entry per SKU found:
 * Map(skuKey -> { sku, result, reason, fsn }). Throws a plain-language error when the file has no result columns.
 */
export async function readQcResult(buffer, { wantedKeys = [] } = {}) {
  let wb
  try {
    wb = await openWorkbook(isOldExcel(buffer) ? await xlsToXlsx(buffer) : buffer)
  } catch (err) {
    throw Object.assign(new Error(err.message || 'This is not an Excel file.'), { code: 'BAD_FILE' })
  }
  const wanted = new Set(wantedKeys)
  let best = null
  for (const sheet of wb.sheets.filter((s) => !s.hidden)) {
    const { rows } = (await readSheet(wb, sheet.name)) || { rows: new Map() }
    // The header row is one of the first rows, with a SKU column and at least one result column.
    for (const [r, cells] of [...rows].filter(([n]) => n <= 10)) {
      const cols = {}
      for (const [col, c] of cells) {
        const name = headerName(c.value)
        if (!cols.sku && SKU_HEADERS.includes(name)) cols.sku = col
        for (const [key, names] of Object.entries(RESULT_HEADERS)) if (!cols[key] && names.includes(name)) cols[key] = col
      }
      const resultCols = Object.keys(RESULT_HEADERS).filter((k) => k !== 'fsn' && cols[k])
      if (!cols.sku || !resultCols.length) continue
      const found = new Map()
      let unmatched = 0
      for (const [n, rowCells] of rows) {
        if (n <= r) continue
        const sku = text(rowCells.get(cols.sku)?.value)
        if (!sku) continue
        const cells = Object.fromEntries(Object.entries(cols).map(([k, col]) => [k, rowCells.get(col)?.value]))
        const key = skuKeyOf(sku)
        if (wanted.size && !wanted.has(key)) {
          // The rows right under the header explain the columns; count only rows that look like a saree.
          if (n > r + 3 && sku.length <= 64 && Object.keys(RESULT_HEADERS).some((k) => k !== 'fsn' && text(cells[k]))) unmatched += 1
          continue
        }
        found.set(key, { sku, ...classify(cells) })
      }
      const score = found.size * 10 + resultCols.length
      if (!best || score > best.score) best = { score, found, unmatched, sheet: sheet.name, marketplace: cols.errorStatus || cols.errorMessage ? 'Meesho' : 'Flipkart' }
    }
  }
  if (!best) {
    throw Object.assign(new Error('This file has no QC result columns. Upload the file the seller panel gives back after QC: Flipkart\'s has "Catalog QC Status" and "QC Failed Reason", Meesho\'s has "ERROR STATUS" and "ERROR MESSAGE".'), { code: 'NO_RESULT_COLUMNS' })
  }
  return best
}
