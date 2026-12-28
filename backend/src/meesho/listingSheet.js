import ApiError from '../utils/ApiError.js'
import { colToIndex, openWorkbook, readSheet } from '../services/xlsx.service.js'
import { isOldExcel, xlsToXlsx } from '../services/xlsConvert.service.js'

// Reads an Excel sheet of existing listings downloaded from Meesho's Supplier Panel into plain rows of text.

const HEADER_ROWS = 10 // the column names are looked for in the first rows, because sheets can start with a title

// Meesho writes a column's name on the first line of its cell, with an explanation under it.
const firstLine = (v) => String(v ?? '').split(/\r?\n/).map((s) => s.trim()).find(Boolean) || ''
const cellText = (v) => String(v ?? '').trim()

const toLine = (cells) => {
  const line = []
  for (const [col, cell] of cells) line[colToIndex(col) - 1] = cell.value
  return Array.from(line, (v) => v ?? '')
}

/** The status as Meesho names it on its Inventory page; anything else is kept as written. */
export function meeshoStatus(value) {
  const text = cellText(value).replace(/[\s_-]+/g, ' ')
  if (!text) return null
  const known = ['Active', 'Inactive', 'Out of stock', 'Low stock', 'Activation pending', 'Blocked', 'Paused']
  return known.find((k) => k.toLowerCase() === text.toLowerCase()) || (text[0].toUpperCase() + text.slice(1)).slice(0, 60)
}

/**
 * { header: string[], rows: [{ rowNumber, cells }], sheet, otherSheets } of the first visible sheet whose first rows
 * have a column accepted by isSkuHeader. otherSheets: names of further sheets that have one too and are not read.
 */
export async function readMeeshoSheet(buffer, isSkuHeader) {
  let wb
  try {
    wb = await openWorkbook(isOldExcel(buffer) ? await xlsToXlsx(buffer) : buffer)
  } catch (err) {
    throw ApiError.badRequest(err.message || 'This is not an Excel file.')
  }
  const matches = []
  let columnsSeen = []
  for (const sheet of wb.sheets.filter((s) => !s.hidden)) {
    const { rows } = await readSheet(wb, sheet.name)
    const lines = [...rows].sort((a, b) => a[0] - b[0]).map(([rowNumber, cells]) => ({ rowNumber, cells: toLine(cells) }))
    const at = lines.findIndex((l) => l.rowNumber <= HEADER_ROWS && l.cells.some((c) => isSkuHeader(firstLine(c))))
    if (at === -1) {
      const names = (lines[0]?.cells || []).map(firstLine).filter(Boolean)
      if (names.length > columnsSeen.length) columnsSeen = names
      continue
    }
    const header = lines[at].cells.map(firstLine)
    // The bulk-upload template also has a SKU column, but its sarees may not be live, so it is not a list of listings.
    if (header.some((h) => /^error (status|message)$/i.test(h))) {
      throw ApiError.badRequest('This is the file for uploading new catalogues, not a list of existing listings. For its QC result, use Upload History or Failed QC.')
    }
    matches.push({ header, rows: lines.slice(at + 1).map((l) => ({ ...l, cells: l.cells.map(cellText) })), sheet: sheet.name })
  }
  if (!matches.length) {
    const found = columnsSeen.length ? ` Columns found: ${columnsSeen.slice(0, 30).join(', ')}.` : ''
    throw ApiError.badRequest(`No "SKU ID" column was found in this Excel file.${found}`)
  }
  return { ...matches[0], otherSheets: matches.slice(1).map((m) => m.sheet) }
}
