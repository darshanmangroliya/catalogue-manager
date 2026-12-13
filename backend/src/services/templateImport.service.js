import { indexToCol, colToIndex, openWorkbook, readSheet, readSheetMeta, readDefinedNames, readRangeValues, readStyleFills } from './xlsx.service.js'

// Where a column's value comes from when a catalogue file is made:
//   row      typed for each saree (SKU, name, images, prices, anything else switched to "per saree")
//   fixed    the same on every listing of this template (GST, HSN, net weight ...)
//   account  the seller account's details (manufacturer, packer, brand ...)
//   category the saree category's details (fabric, blouse, border ...)
//   formula  calculated by the template itself; left alone
//   system   for the marketplace only ("ERROR STATUS"); left empty
// Fields hidden from the forms and always filled with a fixed value, by field name.
// Fields that older uploads had as "calculated" and are now typed per saree (empty = calculated).
// Meesho's newer template calls it "Wrong/Defective Return Discount(₹)" (a discount off the Meesho price, 30% up to ₹28).
export const ROW_WITH_FORMULA = ['wrong/defective returns price', 'wrong/defective return discount(₹)', 'wrong/defective return discount']

export const HIDDEN_DEFAULTS = { 'included components': 'Saree with Blouse Piece' }

// The description is written once per saree design (it names the colour, so it is typed per saree, not per category).
export const DESCRIPTION_HEADERS = ['product description', 'description']
export const isDescriptionHeader = (header) => DESCRIPTION_HEADERS.includes(String(header || '').trim().toLowerCase())

// Flipkart's listing text (Search Keywords, Other Details, Key Features). Usually saved on the category, but the
// New Catalogue listing check can write them for each design; a value sent with the saree wins over the saved one.
export const isListingTextHeader = (header) => /^(search keywords?|other details|key features?)$/i.test(String(header || '').trim())

export const SOURCES = ['row', 'fixed', 'account', 'category', 'formula', 'system']

// The per-saree fields the New Catalogue screen always asks for.
export const ROW_FIELDS = ['sku', 'productName', 'price', 'mrp', 'image1', 'image2', 'image3', 'image4', 'image5', 'image6', 'image7', 'image8']

// What kind of value a column takes, when the template says so (Flipkart's row 2). null = work it out from the value.
export const KINDS = ['text', 'integer', 'decimal']

// Values written when a field is left empty, by marketplace and field name. (Flipkart Brand used to get
// "Generic" here, but Flipkart fails QC for any brand the seller isn't approved for, Generic included.)
export const EMPTY_VALUES = {}
export const emptyValueFor = (marketplace, header) => EMPTY_VALUES[marketplace]?.[String(header).toLowerCase()] || null

// Fields that must always be filled, even in templates uploaded when they were optional.
const ALWAYS_REQUIRED = { Flipkart: ['brand'] }
export const isRequired = (marketplace, c) =>
  Boolean(c.required) || Boolean(ALWAYS_REQUIRED[marketplace]?.includes(String(c.header).toLowerCase()))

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
  // Depend on the fabric, so set per saree category; the value here is only the default for categories without one.
  'hsn id': { source: 'category', fixedValue: '5407' },
  'net weight (gms)': { source: 'category', fixedValue: '495' },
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
  // Newer Meesho template: a discount; if left empty, its formula (30% of the Meesho price, at most ₹28) is used.
  'wrong/defective return discount(₹)': { source: 'row' },
  'wrong/defective return discount': { source: 'row' },
  // Not asked for: always filled with this value (can be shown again under All fields).
  'included components': { source: 'fixed', fixedValue: 'Saree with Blouse Piece', hidden: true },
  // Colour usually changes from saree to saree.
  color: { source: 'row' },
  'blouse color': { source: 'row' },
  // Written once per design; each colour gets it with its own colour name.
  'product description': { source: 'row' },
  brand: { source: 'account' },
  // The same for every saree: asked once on "Same for every listing".
  transparency: { source: 'fixed', fixedValue: '' },
  'blouse length size': { source: 'fixed', fixedValue: '' },
  'saree length size': { source: 'fixed', fixedValue: '' },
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
    if (col === 'A' || !header || !clean(status.get(col)?.value)) continue // column A is the row labels; columns past the sheet are markers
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

// What we know about Flipkart's saree columns. Anything not listed defaults to the saree category.
// required: true/false overrides the colour of the header cell (purple "conditionally mandatory" fields
// that every seller-fulfilled listing needs are made required here).
const FLIPKART_COLUMNS = {
  'flipkart product link': { source: 'fixed', fixedValue: '', hidden: true },
  'seller sku id': { source: 'row', rowField: 'sku' },
  'group id': { source: 'fixed', fixedValue: '', hidden: true },
  'parent variant fsn': { source: 'fixed', fixedValue: '', hidden: true },
  'listing status': { source: 'fixed', fixedValue: 'Active', required: true },
  'mrp (inr)': { source: 'row', rowField: 'mrp' },
  'your selling price (inr)': { source: 'row', rowField: 'price' },
  'fullfilment by': { source: 'fixed', fixedValue: 'Seller' },
  'procurement type': { source: 'fixed', fixedValue: 'instock', required: true },
  'procurement sla (day)': { source: 'fixed', fixedValue: '2', required: true },
  stock: { source: 'fixed', fixedValue: '', required: true },
  'shipping provider': { source: 'fixed', fixedValue: 'Flipkart', required: true },
  'local handling fee (inr)': { source: 'fixed', fixedValue: '0' },
  'zonal handling fee (inr)': { source: 'fixed', fixedValue: '0' },
  'national handling fee (inr)': { source: 'fixed', fixedValue: '0' },
  'length (cm)': { source: 'fixed', fixedValue: '', required: true },
  'breadth (cm)': { source: 'fixed', fixedValue: '', required: true },
  'height (cm)': { source: 'fixed', fixedValue: '', required: true },
  'weight (kg)': { source: 'fixed', fixedValue: '', required: true }, // the packed parcel
  // Depends on the fabric: set per saree category (5407 is only the default for categories without one).
  hsn: { source: 'category', fixedValue: '5407' },
  'luxury cess': { source: 'fixed', fixedValue: '', hidden: true },
  'country of origin': { source: 'fixed', fixedValue: 'India' },
  'manufacturer details': { source: 'account' },
  'packer details': { source: 'account' },
  'importer details': { source: 'account', required: false },
  'tax code': { source: 'fixed', fixedValue: 'GST_5' },
  'minimum order quantity (minoq)': { source: 'fixed', fixedValue: '1' },
  // Must be a brand Flipkart approved for this account in Sarees, spelled exactly; otherwise QC fails.
  brand: { source: 'account', required: true },
  'ideal for': { source: 'fixed', fixedValue: 'Women' },
  'pack of': { source: 'fixed', fixedValue: '1' },
  'brand size': { source: 'fixed', fixedValue: 'Free' },
  'brand size - measuring unit': { source: 'fixed', fixedValue: 'Regular' },
  'style code': { source: 'row', rowField: 'sku' },
  color: { source: 'row' },
  description: { source: 'row' },
  // Left empty, it is filled with the saree's Color.
  'brand color': { source: 'row', required: false },
  'main image url': { source: 'row', rowField: 'image1' },
  'other image url 1': { source: 'row', rowField: 'image2' },
  'other image url 2': { source: 'row', rowField: 'image3' },
  'other image url 3': { source: 'row', rowField: 'image4' },
  'other image url 4': { source: 'row', rowField: 'image5' },
  'other image url 5': { source: 'row', rowField: 'image6' },
  'other image url 6': { source: 'row', rowField: 'image7' },
  'other image url 7': { source: 'row', rowField: 'image8' },
  'main palette image url': { source: 'fixed', fixedValue: '', hidden: true },
  'video url': { source: 'fixed', fixedValue: '', hidden: true },
  'ean/upc': { source: 'fixed', fixedValue: '', hidden: true },
  'ean/upc - measuring unit': { source: 'fixed', fixedValue: '', hidden: true },
  // Flipkart has two "Weight" columns; the second is the saree alone. It depends on the fabric, so it is set per
  // saree category (0.495 kg is only the default for categories without one).
  'product weight (kg)': { source: 'category', fixedValue: '0.495' },
}

// Fields that are the same for every saree, so asked once on "Same for every listing" (not per category).
// Flipkart's are matched by start of name so any "- Measuring Unit" columns that go with them move too.
export const ONCE_FIELDS = {
  Meesho: [/^transparency$/i, /^blouse length size$/i, /^saree length size$/i],
  Flipkart: [/^(sari|saree) length\b/i, /^blouse (piece )?length\b/i, /^blouse piece type\b/i],
}
export const isOnceField = (marketplace, header) => (ONCE_FIELDS[marketplace] || []).some((re) => re.test(clean(header)))

// Fields that depend on the saree's fabric (a cotton saree has another HSN, weight and purity than an art silk one),
// so they are set per saree category. A value saved on the template is used for categories that leave them empty.
export const FABRIC_FIELDS = {
  Meesho: [/^hsn id$/i, /^net weight \(gms\)$/i],
  Flipkart: [/^hsn$/i, /^product weight \(kg\)$/i, /^(sari|saree) purity\b/i],
}
export const isFabricField = (marketplace, header) => (FABRIC_FIELDS[marketplace] || []).some((re) => re.test(clean(header)))

// Optional fields that are still worth filling: buyers filter and search by them (Occasion, Pattern, Pallu,
// Blouse Fabric …), so an empty one can keep a saree out of results. Dropdown fields and the description count;
// codes, brand, importer and other fields that are rightly empty for most sellers don't.
const NOT_RECOMMENDED = new Set([
  'group id', 'brand', 'brand name', 'brand color', 'importer name', 'importer address', 'importer pincode', 'importer details',
  'ean/upc', 'ean/upc - measuring unit', 'video url', 'main palette image url', 'flipkart product link', 'parent variant fsn',
  'luxury cess', 'inventory', 'stock', 'wrong/defective returns price', 'wrong/defective return discount(₹)', 'wrong/defective return discount',
])
const RECOMMENDED_TEXT = /keyword|key feature/i
export function isRecommended(marketplace, c) {
  if (isRequired(marketplace, c) || c.hidden || c.rowField || ['formula', 'system'].includes(c.source)) return false
  const h = clean(c.header).toLowerCase()
  if (NOT_RECOMMENDED.has(h)) return false
  return Boolean(c.options?.length) || isDescriptionHeader(h) || RECOMMENDED_TEXT.test(h)
}

// Header cell colours Flipkart uses: blue = mandatory, purple = conditionally mandatory, grey = Flipkart fills it.
const isBlue = (rgb) => rgb === '0000FF' || rgb === '0066CC' || rgb === '3366FF'
const isGrey = (rgb) => rgb === 'C0C0C0' || rgb === '808080'

/** Allowed values listed on Flipkart's "Index" sheet: Map(lowercased field name -> values). */
async function flipkartIndexOptions(wb) {
  const index = wb.sheets.find((s) => /^index$/i.test(s.name))
  const out = new Map()
  if (!index) return out
  const sheet = await readSheet(wb, index.name)
  const names = sheet.rows.get(2) || new Map()
  const sub = sheet.rows.get(3) || new Map()
  // Only the first block of fields (the sub-category itself; later blocks repeat it for variants).
  for (const [col, cell] of [...names.entries()].sort((a, b) => colToIndex(a[0]) - colToIndex(b[0]))) {
    const name = clean(cell.value).toLowerCase()
    if (!name || out.has(name) || colToIndex(col) < 3) continue
    // Fields whose values depend on the sari type have three columns: Type | Qualifier | Allowed <field>.
    let valueCol = col
    let from = 3
    if (/^type$/i.test(clean(sub.get(col)?.value))) {
      valueCol = indexToCol(colToIndex(col) + 2)
      from = 4
    }
    const seen = new Set()
    const values = []
    for (let r = from; r <= sheet.lastRow; r++) {
      const v = clean(sheet.rows.get(r)?.get(valueCol)?.value)
      if (v && !seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); values.push(v) }
    }
    out.set(name, values)
  }
  return out
}

/**
 * Reads a Flipkart listing template (Seller Hub → Add listings in bulk): one sheet per sub-category ("sari")
 * with field names in row 1, value type in row 2, an example in row 3, help in row 4 and products from row 5.
 * Header colours mark mandatory fields; dropdowns come from the sheet's checks and the "Index" sheet.
 */
async function parseFlipkart(wb) {
  let sheetName = null
  let head = null
  for (const s of wb.sheets) {
    if (s.hidden) continue
    const sh = await readSheet(wb, s.name, { maxRow: 4, withStyles: true })
    const row1 = sh?.rows.get(1)
    if (row1 && [...row1.values()].some((c) => /^seller sku id$/i.test(clean(c.value)))) {
      sheetName = s.name
      head = sh
      break
    }
  }
  if (!sheetName) return null

  const [meta, names, fills, indexOptions] = await Promise.all([readSheetMeta(wb, sheetName), readDefinedNames(wb), readStyleFills(wb), flipkartIndexOptions(wb)])
  const full = await readSheet(wb, sheetName)
  const firstDataRow = 5
  const types = head.rows.get(2) || new Map()
  const help = head.rows.get(4) || new Map()

  const listOptions = async (col) => {
    const v = meta.validations.find((x) => x.type === 'list' && x.cols.has(col) && x.firstRow <= firstDataRow && x.formula1)
    if (!v) return null
    const f = v.formula1.trim()
    if (f.startsWith('"')) return f.replace(/^"|"$/g, '').split(',').map(clean).filter(Boolean)
    const ref = names.get(f) || f
    return readRangeValues(wb, ref)
  }

  const seen = new Map()
  const columns = []
  for (const [col, cell] of [...head.rows.get(1).entries()].sort((a, b) => colToIndex(a[0]) - colToIndex(b[0]))) {
    let header = clean(cell.value)
    if (!header) continue
    // Two columns with the same name (Flipkart's parcel "Weight (KG)" and the saree's "Weight (kg)").
    const n = (seen.get(header.toLowerCase()) || 0) + 1
    seen.set(header.toLowerCase(), n)
    if (n > 1) header = /^weight \(kg\)$/i.test(header) ? 'Product Weight (kg)' : `${header} (${n})`

    const known = FLIPKART_COLUMNS[header.toLowerCase()] ||
      (isOnceField('Flipkart', header) ? { source: 'fixed', fixedValue: '' } : isFabricField('Flipkart', header) ? { source: 'category' } : {})
    const fill = fills.get(cell.style) ?? null
    const typeText = clean(types.get(col)?.value)
    const helpText = clean(help.get(col)?.value)
    let source = known.source || 'category'
    if (isGrey(fill) || /^to be filled (by flipkart|later)/i.test(helpText) || (meta.hiddenCols.has(col) && !known.source)) source = 'system'

    let options = []
    // Group ID takes a code we make up for the colours of one design, so any list Flipkart attaches to it is ignored.
    if (source !== 'system' && !known.rowField && header.toLowerCase() !== 'group id') {
      options = (await listOptions(col)) || indexOptions.get(header.toLowerCase()) || []
    }
    const lengthCheck = meta.validations.find((x) => x.type === 'textLength' && x.cols.has(col) && Number(x.formula1) > 0)
    const kind = /integer|number/i.test(typeText) ? 'integer' : /decimal/i.test(typeText) ? 'decimal' : /text|url/i.test(typeText) ? 'text' : null
    columns.push({
      col,
      colIndex: colToIndex(col),
      header,
      required: source === 'system' ? false : known.required ?? isBlue(fill),
      options,
      multi: /^multi/i.test(typeText),
      kind,
      maxLength: lengthCheck ? Number(lengthCheck.formula1) : null,
      maxValues: Number(/only (\d+) values allowed/i.exec(typeText)?.[1]) || null,
      source,
      rowField: known.rowField || null,
      fixedValue: known.fixedValue ?? '',
      hidden: Boolean(known.hidden),
      formula: null,
    })
  }

  const title = sheetName.charAt(0).toUpperCase() + sheetName.slice(1)
  return {
    marketplace: 'Flipkart',
    name: `${title} Template`,
    categoryPath: title,
    sheetName,
    headerRow: 1,
    firstDataRow,
    lastDataRow: Math.max(full.lastRow, firstDataRow),
    columns,
  }
}

/** Reads a marketplace template file and works out its columns. Throws code BAD_TEMPLATE if it isn't one. */
export async function parseTemplate(buffer) {
  const wb = await openWorkbook(buffer)
  const meesho = await parseMeesho(wb)
  if (meesho) return meesho
  const flipkart = await parseFlipkart(wb)
  if (flipkart) return flipkart
  throw templateError(
    "This file doesn't look like a Meesho or Flipkart bulk-listing template. Meesho's has a “…-Fill this” sheet and a “Validation Sheet”; Flipkart's has a product sheet whose first row includes “Seller SKU ID”.",
  )
}

export { indexToCol }
