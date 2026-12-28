import { parse } from 'csv-parse/sync'
import ApiError from '../utils/ApiError.js'
import { colToIndex, openWorkbook, readSheet } from './xlsx.service.js'

// Reads a report downloaded from a seller panel (Meesho's returns or orders report, as .csv or .xlsx) into plain rows
// of text, so the browser can analyse it. Nothing is saved.
export const MAX_REPORT_ROWS = 50000

const cell = (v) => (v === null || v === undefined ? '' : String(v).trim())

/** { rows: string[][], sheet } from a CSV or XLSX buffer: the first visible sheet of a workbook. */
export async function readReportTable(buffer, fileName = '') {
  const isZip = buffer.subarray(0, 2).toString('latin1') === 'PK'
  if (isZip || /\.xlsx$/i.test(fileName)) {
    let wb
    try {
      wb = await openWorkbook(buffer)
    } catch (err) {
      throw ApiError.badRequest(err.message || 'This is not an Excel (.xlsx) file.')
    }
    const sheet = wb.sheets.find((s) => !s.hidden) || wb.sheets[0]
    if (!sheet) throw ApiError.badRequest('The workbook has no sheets.')
    const { rows } = (await readSheet(wb, sheet.name)) || { rows: new Map() }
    const out = []
    for (const r of [...rows.keys()].sort((a, b) => a - b)) {
      const line = []
      for (const [col, c] of rows.get(r)) line[colToIndex(col) - 1] = cell(c.value)
      out.push(Array.from(line, (v) => v ?? ''))
      if (out.length > MAX_REPORT_ROWS) break
    }
    return { rows: out, sheet: sheet.name }
  }
  if (buffer.subarray(0, 4).toString('hex') === 'd0cf11e0') throw ApiError.badRequest('This file is in the old Excel 97-2003 format. Download the report as CSV, or save it in Excel as “Excel Workbook (.xlsx)”.')
  let rows
  try {
    rows = parse(buffer, { bom: true, skip_empty_lines: true, relax_column_count: true, relax_quotes: true, trim: true, to: MAX_REPORT_ROWS + 1 })
  } catch (err) {
    throw ApiError.badRequest(`Could not read the CSV file: ${err.message}`)
  }
  return { rows: rows.map((r) => r.map(cell)), sheet: '' }
}
