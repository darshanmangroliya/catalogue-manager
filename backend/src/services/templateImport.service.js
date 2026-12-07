import { indexToCol, colToIndex, openWorkbook, readSheet } from './xlsx.service.js'

// Where a column's value comes from when a catalogue file is made:
//   row      typed for each saree (SKU, name, images, prices, anything else switched to "per saree")
//   fixed    the same on every listing of this template (GST, HSN, net weight ...)
//   account  the seller account's details (manufacturer, packer, brand ...)
//   category the saree category's details (fabric, blouse, border ...)
//   formula  calculated by the template itself; left alone
//   system   for the marketplace only ("ERROR STATUS"); left empty
// Fields hidden from the forms and always filled with a fixed value, by field name.
// Fields that older uploads had as "calculated" and are now typed per saree (empty = calculated).
export const ROW_WITH_FORMULA = ['wrong/defective returns price']

export const HIDDEN_DEFAULTS = { 'included components': 'Saree with Blouse Piece' }

export const SOURCES = ['row', 'fixed', 'account', 'category', 'formula', 'system']

// The per-saree fields the New Catalogue screen always asks for.
export const ROW_FIELDS = ['sku', 'productName', 'price', 'mrp', 'image1', 'image2', 'image3', 'image4']

// What we know about Meesho's columns. Anything not listed here defaults to the saree category.
const MEESHO_COLUMNS = {
  'product name': { source: 'row', rowField: 'productName' },
  'meesho price': { source: 'row', rowField: 'price' },
  mrp: { source: 'row', rowField: 'mrp' },
  'image 1 (front)': { source: 'row', rowField: 'image1' },
  'image 2': { source: 'row', rowField: 'image2' },
  'image 3': { source: 'row', rowField: 'image3' },
  'image 4': { source: 'row', rowField: 'image4' },
  'product id / style id': { source: 'row', rowField: 'sku' },
  'sku id': { source: 'row', rowField: 'sku' },
  'gst %': { source: 'fixed', fixedValue: '5' },
  'hsn id': { source: 'fixed', fixedValue: '5407' },
  'net weight (gms)': { source: 'fixed', fixedValue: '495' },
  'country of origin': { source: 'fixed', fixedValue: 'India' },
  variation: { source: 'fixed', fixedValue: 'Free Size' },
  inventory: { source: 'fixed', fixedValue: '' },
  'manufacturer name': { source: 'account' },
  'manufacturer address': { source: 'account' },
  'manufacturer pincode': { source: 'account' },
  'packer name': { source: 'account' },
  'packer address': { source: 'account' },
  'packer pincode': { source: 'account' },
  'importer name': { source: 'account' },
  'importer address': { source: 'account' },
  'importer pincode': { source: 'account' },
  'brand name': { source: 'account' },
  // Typed per saree; if left empty, the template's own formula (Meesho price - 28) is used.
  'wrong/defective returns price': { source: 'row' },
  // Not asked for: always filled with this value (can be shown again under All fields).
  'included components': { source: 'fixed', fixedValue: 'Saree with Blouse Piece', hidden: true },
  // Colour usually changes from saree to saree.
  color: { source: 'row' },
  'blouse color': { source: 'row' },
  brand: { source: 'account' },
}

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

function templateError(message) {
  const err = new Error(message)
  err.code = 'BAD_TEMPLATE'
  return err
}

/**
 * Reads a Meesho bulk-upload template: the "<Category>-Fill this" sheet holds the rows, and
 * "Validation Sheet" has the clean field names (row 1) and every dropdown's allowed values (row 3 down).
 */
async function parseMeesho(wb) {
  const fill = wb.sheets.find((s) => /-\s*fill this$/i.test(s.name))
  const valid = wb.sheets.find((s) => /^validation sheet$/i.test(s.name))
  if (!fill || !valid) return null

  const fillSheet = await readSheet(wb, fill.name, { maxRow: 6 })
  const validSheet = await readSheet(wb, valid.name)
  const names = validSheet.rows.get(1) || new Map()
  const status = fillSheet.rows.get(2) || new Map()
  const firstDataRow = 5
  const firstRow = fillSheet.rows.get(firstDataRow) || new Map()

  const columns = []
  for (const [col, cell] of [...names.entries()].sort((a, b) => colToIndex(a[0]) - colToIndex(b[0]))) {
    const header = clean(cell.value)
    if (col === 'A' || !header || !status.get(col)) continue // column A is the row labels; columns past the sheet are markers
    const statusText = clean(status.get(col)?.value)
    const options = []
    const seen = new Set()
    for (let r = 3; r <= validSheet.lastRow; r++) {
      const v = clean(validSheet.rows.get(r)?.get(col)?.value)
      if (v && !seen.has(v)) { seen.add(v); options.push(v) }
    }
    const known = MEESHO_COLUMNS[header.toLowerCase()] || {}
    let source = known.source || 'category'
    if (/do not fill/i.test(statusText) || /^error (status|message)$/i.test(header)) source = 'system'
    const formula = firstRow.get(col)?.formula || null
    if (formula && source !== 'row') source = 'formula'
    columns.push({
      col,
      colIndex: colToIndex(col),
      header,
      required: /compulsory/i.test(statusText),
      options,
      source,
      rowField: known.rowField || null,
      fixedValue: known.fixedValue ?? '',
      hidden: Boolean(known.hidden),
      formula,
    })
  }

  const title = clean(fillSheet.rows.get(1)?.get('A')?.value)
  return {
    marketplace: 'Meesho',
    name: title.replace(/\s*\(.*$/, '') || fill.name.replace(/-\s*fill this$/i, '').trim(),
    categoryPath: /\(([^)]*)\)/.exec(title)?.[1] || '',
    sheetName: fill.name,
    headerRow: 3,
    firstDataRow,
    lastDataRow: Math.max(fillSheet.lastRow, firstDataRow),
    columns,
  }
}

/** Reads a marketplace template file and works out its columns. Throws code BAD_TEMPLATE if it isn't one. */
export async function parseTemplate(buffer) {
  const wb = await openWorkbook(buffer)
  const meesho = await parseMeesho(wb)
  if (meesho) return meesho
  throw templateError(
    "This file doesn't look like a Meesho bulk-upload template (it needs a “…-Fill this” sheet and a “Validation Sheet”). Flipkart templates are coming next.",
  )
}

export { indexToCol }
