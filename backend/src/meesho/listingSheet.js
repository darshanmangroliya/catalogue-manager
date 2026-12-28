import ApiError from '../utils/ApiError.js'
import { colToIndex, openWorkbook, readSheet } from '../services/xlsx.service.js'
import { isOldExcel, xlsToXlsx } from '../services/xlsConvert.service.js'

// Reads an Excel sheet of existing listings downloaded from Meesho's Supplier Panel into plain rows of text.

const HEADER_ROWS = 10 // the column names are looked for in the first rows, because sheets can start with a title

// Meesho writes a column's name on the first line of its cell, with an explanation under it.
const firstLine = (v) => String(v ?? '').split(/\r?\n/).map((s) => s.trim()).find(Boolean) || ''
const cellText = (v) => String(v ?? '').trim()

const name = (header) => firstLine(header).toLowerCase().replace(/\s*\/\s*/g, ' / ').replace(/[\s_-]+/g, ' ')
const isStyleId = (header) => ['style id', 'product id / style id'].includes(name(header))

/**
 * Fits Meesho's own column names to our fields. columns: [{ header, field }], changed in place.
 * The Bulk Stock Update sheet has no SKU ID, but this app writes the SKU as the Style ID too, so that one is used.
 * The name of the product says more than the name of its catalogue. Stock is only used to tell what is out of stock.
 */
export function fitMeeshoColumns(columns) {
  if (!columns.some((c) => c.field === 'sellerSku')) {
    const style = columns.find((c) => isStyleId(c.header))
    if (style) style.field = 'sellerSku'
  }
  if (columns.some((c) => name(c.header) === 'product name')) {
    for (const c of columns) if (name(c.header) === 'catalog name') c.field = null
  }
  const stock = columns.find((c) => name(c.header) === 'system stock count')
  if (stock) stock.field = 'stock'
}

/** The row under the column names that explains them ("Row identifier", "Catalog id", ...). */
export const isMeeshoHelpRow = (r) => /^(catalog|product) id$/i.test(r.listingId || '') || /^product id$/i.test(r.marketplaceProductId || '')

/** One row per product: Meesho gives each size its own row, with the same Style ID and Product ID. Stock is added up. */
export function joinSizes(rows) {
  const byProduct = new Map()
  const out = []
  for (const r of rows) {
    const stock = /^\d+$/.test(r.stock || '') ? Number(r.stock) : null
    const key = r.sellerSku && r.marketplaceProductId ? `${r.sellerSku.toUpperCase()}\n${r.marketplaceProductId}` : null
    const first = key && byProduct.get(key)
    if (first) {
      if (stock !== null) first.stock = (first.stock ?? 0) + stock
      continue
    }
    const row = { ...r, stock }
    if (key) byProduct.set(key, row)
    out.push(row)
  }
  return out
}

const toLine = (cells) => {
  const line = []
  for (const [col, cell] of cells) line[colToIndex(col) - 1] = cell.value
  return Array.from(line, (v) => v ?? '')
}

/** The status as Meesho names it on its Inventory page; anything else is kept as written. */
export function meeshoStatus(value) {
  const text = cellText(value).replace(/[\s_-]+/g, ' ')
  if (!text) return null
  const known = ['Active', 'Inactive', 'In stock', 'Out of stock', 'Low stock', 'Activation pending', 'Blocked', 'Paused']
  return known.find((k) => k.toLowerCase() === text.toLowerCase()) || (text[0].toUpperCase() + text.slice(1)).slice(0, 60)
}

/**
 * { header: string[], rows: [{ rowNumber, cells }], sheet, otherSheets } of the first visible sheet whose first rows
 * have a column accepted by isSkuHeader, or a Style ID. otherSheets: names of further sheets that have one too and are not read.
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
    const at = lines.findIndex((l) => l.rowNumber <= HEADER_ROWS && l.cells.some((c) => isSkuHeader(firstLine(c)) || isStyleId(c)))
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
    throw ApiError.badRequest(`No "SKU ID" or "Style ID" column was found in this Excel file.${found}`)
  }
  return { ...matches[0], otherSheets: matches.slice(1).map((m) => m.sheet) }
}
