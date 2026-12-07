import { parse } from 'csv-parse/sync'
import Product from '../models/Product.js'
import ApiError from '../utils/ApiError.js'
import { zodFields } from '../middleware/validate.js'
import { createProductSchema } from '../validators/catalogue.schemas.js'
import { createProductWithCatalogue } from './catalogue.service.js'

export const MAX_BULK_ROWS = 500

// Spreadsheet columns → product fields. Headers are matched ignoring case, spaces and symbols,
// so "Internal SKU", "internal_sku" and "SKU" all work.
export const COLUMNS = [
  { header: 'Product Name', field: 'name', aliases: ['name', 'title', 'product title'], example: 'Kanjivaram Pure Silk Saree with Zari Border' },
  { header: 'Internal SKU', field: 'sku', aliases: ['sku', 'seller sku'], example: 'SR-KNJ-SLK-101' },
  { header: 'Category', field: 'category', example: 'Sarees' },
  { header: 'Fabric', field: 'fabric', aliases: ['saree fabric'], example: 'Silk' },
  { header: 'Colour', field: 'colour', aliases: ['color', 'saree colour', 'saree color'], example: 'Maroon' },
  { header: 'Colour Code', field: 'colourHex', aliases: ['color code', 'hex'], example: '#7f1d1d' },
  { header: 'Pattern', field: 'pattern', aliases: ['saree pattern'], example: 'Woven Zari' },
  { header: 'Saree Length (m)', field: 'sareeLength', aliases: ['saree length', 'length'], example: '5.5' },
  { header: 'Blouse Piece', field: 'blouse.piece', aliases: ['blouse', 'blouse piece availability'], example: 'Unstitched' },
  { header: 'Blouse Length (m)', field: 'blouse.length', aliases: ['blouse length'], example: '0.8' },
  { header: 'Blouse Details', field: 'blouse.details', example: 'Contrast gold border' },
  { header: 'Description', field: 'description', aliases: ['product description'], example: 'Traditional Kanjivaram pure silk saree with rich gold zari border and pallu.' },
  { header: 'Selling Price', field: 'price', aliases: ['price', 'selling price (rs)', 'selling price inr'], example: '4499' },
  { header: 'MRP', field: 'mrp', example: '8999' },
  { header: 'HSN', field: 'hsn', aliases: ['hsn code'], example: '5007' },
  { header: 'GST %', field: 'gst', aliases: ['gst', 'gst percentage', 'gst rate'], example: '5' },
  { header: 'Weight (g)', field: 'weight', aliases: ['weight', 'product weight', 'packed weight'], example: '750' },
  { header: 'Package Length (cm)', field: 'dimensions.l', aliases: ['package length'], example: '35' },
  { header: 'Package Width (cm)', field: 'dimensions.w', aliases: ['package width'], example: '28' },
  { header: 'Package Height (cm)', field: 'dimensions.h', aliases: ['package height'], example: '5' },
]
// Any other column named "Flipkart: <attribute>" or "Meesho: <attribute>" is saved as a marketplace attribute.
const EXTRA_EXAMPLES = [
  ['Flipkart: Brand', 'Generic'],
  ['Flipkart: Occasion', 'Wedding'],
  ['Meesho: Occasion', 'Festive'],
]

export const norm = (s) => String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '')
const lookup = new Map()
for (const c of COLUMNS) for (const name of [c.header, ...(c.aliases || [])]) lookup.set(norm(name), c.field)

export function templateCsv() {
  const headers = [...COLUMNS.map((c) => c.header), ...EXTRA_EXAMPLES.map((e) => e[0])]
  const example = [...COLUMNS.map((c) => c.example), ...EXTRA_EXAMPLES.map((e) => e[1])]
  const esc = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  return '﻿' + [headers, example].map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n'
}

const NUMERIC = new Set(['sareeLength', 'blouse.length', 'price', 'mrp', 'gst', 'weight', 'dimensions.l', 'dimensions.w', 'dimensions.h'])

// Forgives the usual spreadsheet habits: "₹4,499", "5%", "unstitched", "No" for no blouse piece.
export function cleanCell(field, value) {
  const v = String(value).trim()
  if (NUMERIC.has(field)) return v.replace(/[₹,%\s]|rs\.?|inr/gi, '')
  if (field === 'blouse.piece') {
    const k = v.toLowerCase()
    if (['unstitched', 'yes', 'y', 'included', 'with blouse'].includes(k)) return 'Unstitched'
    if (k === 'stitched') return 'Stitched'
    if (['not included', 'no', 'n', 'none', 'without blouse', 'without blouse piece'].includes(k)) return 'Not included'
  }
  if (field === 'category' && /^sarees?$/i.test(v)) return 'Sarees'
  if (field === 'colourHex' && /^[0-9a-f]{6}$/i.test(v)) return `#${v}`
  return v
}

function setPath(obj, path, value) {
  const [a, b] = path.split('.')
  if (b) obj[a] = { ...(obj[a] || {}), [b]: value }
  else obj[a] = value
}

/** Parses the uploaded CSV into rows of { rowNumber, product, marketplaceAttributes }. */
export function parseCsv(buffer) {
  let records
  try {
    records = parse(buffer, { bom: true, skip_empty_lines: true, relax_column_count: true, trim: true })
  } catch (err) {
    throw ApiError.badRequest(`Could not read the CSV file: ${err.message}`)
  }
  if (records.length < 2) throw ApiError.badRequest('The CSV file has no product rows under the header row.')
  if (records.length - 1 > MAX_BULK_ROWS) {
    throw ApiError.badRequest(`Too many rows (${records.length - 1}). Upload at most ${MAX_BULK_ROWS} products per file.`)
  }

  const [header, ...rows] = records
  const columns = header.map((h) => {
    const mp = /^\s*(flipkart|meesho)\s*[:\-]\s*(.+)$/i.exec(h)
    if (mp) return { attr: mp[1].toLowerCase(), key: mp[2].trim().slice(0, 60) }
    return { field: lookup.get(norm(h)) || null, header: h }
  })
  if (!columns.some((c) => c.field === 'sku') || !columns.some((c) => c.field === 'name')) {
    throw ApiError.badRequest('The header row needs at least "Product Name" and "Internal SKU" columns. Download the template to see all columns.')
  }
  const ignored = columns.filter((c) => !c.field && !c.attr && c.header).map((c) => c.header)

  const parsed = rows
    .map((cells, i) => {
      const product = {}
      const marketplaceAttributes = {}
      columns.forEach((col, j) => {
        const value = cells[j] ?? ''
        if (col.field) {
          if (value !== '') setPath(product, col.field, cleanCell(col.field, value))
        } else if (col.attr && value !== '') {
          marketplaceAttributes[col.attr] = { ...(marketplaceAttributes[col.attr] || {}), [col.key]: value.slice(0, 500) }
        }
      })
      return { rowNumber: i + 2, product, marketplaceAttributes, empty: cells.every((c) => c === '') }
    })
    .filter((r) => !r.empty)

  return { rows: parsed, ignoredColumns: ignored }
}

/**
 * Validates every row (same rules as the form) and checks SKUs against the database and the rest of the file.
 * With dryRun nothing is saved. Otherwise each valid row becomes a product + Draft catalogue; invalid rows are skipped.
 */
export async function bulkCreate(buffer, { dryRun, user }) {
  const { rows, ignoredColumns } = parseCsv(buffer)

  const checked = rows.map((r) => {
    const result = createProductSchema.safeParse(r.product)
    return {
      rowNumber: r.rowNumber,
      name: r.product.name || '',
      sku: (r.product.sku || '').toUpperCase(),
      data: result.success ? result.data : null,
      errors: result.success ? {} : zodFields(result.error),
      marketplaceAttributes: r.marketplaceAttributes,
    }
  })

  const seen = new Map()
  for (const r of checked) {
    if (!r.sku) continue
    if (seen.has(r.sku)) r.errors.sku = `Same SKU as row ${seen.get(r.sku)} in this file`
    else seen.set(r.sku, r.rowNumber)
  }
  const existing = await Product.find({ sku: { $in: [...seen.keys()] } }, { sku: 1, productCode: 1 })
  const taken = new Map(existing.map((p) => [p.sku, p.productCode]))
  for (const r of checked) {
    if (taken.has(r.sku) && !r.errors.sku) r.errors.sku = `SKU already used by ${taken.get(r.sku)}`
  }

  const results = []
  for (const r of checked) {
    const ok = Object.keys(r.errors).length === 0
    const out = { row: r.rowNumber, name: r.name, sku: r.sku, ok, errors: r.errors }
    if (ok && !dryRun) {
      try {
        const cat = await createProductWithCatalogue({ product: r.data, marketplaceAttributes: r.marketplaceAttributes }, user)
        out.catalogueId = cat._id.toString()
        out.catalogueCode = cat.catalogueCode
      } catch (err) {
        if (!(err instanceof ApiError) && err?.code !== 11000) throw err
        out.ok = false
        out.errors = err.fields || { sku: err.message }
      }
    }
    results.push(out)
  }

  const valid = results.filter((r) => r.ok).length
  return {
    dryRun: Boolean(dryRun),
    total: results.length,
    valid,
    invalid: results.length - valid,
    created: dryRun ? 0 : valid,
    ignoredColumns,
    rows: results,
  }
}
