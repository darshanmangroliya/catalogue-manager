import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createCatalogueSchema,
  createProductSchema,
  updateCatalogueSchema,
  readinessProblems,
} from '../src/validators/catalogue.schemas.js'
import { cleanCell, parseCsv, templateCsv } from '../src/services/bulkCreate.service.js'
import { zodFields } from '../src/middleware/validate.js'
import { fullProduct } from './helpers.js'


test('catalogue validators: a draft needs only a name and SKU; SKU is upper-cased', () => {
  const r = createProductSchema.safeParse({ name: 'Silk saree', sku: 'sr-001' })
  assert.ok(r.success)
  assert.equal(r.data.sku, 'SR-001')

  const bad = createProductSchema.safeParse({ name: '', sku: 'bad sku!' })
  const f = zodFields(bad.error)
  assert.ok(f.name)
  assert.ok(f.sku)
})

test('catalogue validators: formats are checked whenever a field is filled in', () => {
  const r = createProductSchema.safeParse({ ...fullProduct, hsn: '12', gst: 7, price: 9000, colourHex: 'red', weight: -1 })
  const f = zodFields(r.error)
  for (const k of ['hsn', 'gst', 'colourHex', 'weight']) assert.ok(f[k], `expected error for ${k}`)

  const pricey = createProductSchema.safeParse({ ...fullProduct, price: 9000 })
  assert.equal(zodFields(pricey.error).price, 'Selling price cannot be more than MRP')
})

test('catalogue validators: blank strings become null and numbers from text are accepted', () => {
  const r = createProductSchema.safeParse({ name: 'Silk saree', sku: 'SR-1A', fabric: '  ', price: '1299', dimensions: { l: '', w: '28', h: null } })
  assert.ok(r.success, JSON.stringify(r.error?.issues))
  assert.equal(r.data.fabric, null)
  assert.equal(r.data.price, 1299)
  assert.deepEqual(r.data.dimensions, { l: null, w: 28, h: null })
})

test('catalogue validators: unknown fields and upload statuses are refused', () => {
  assert.ok(!createProductSchema.safeParse({ ...fullProduct, hacker: 1 }).success)
  assert.ok(!createCatalogueSchema.safeParse({ product: fullProduct, status: 'Uploaded' }).success)
  assert.ok(!updateCatalogueSchema.safeParse({ status: 'Pending' }).success)
  assert.ok(updateCatalogueSchema.safeParse({ status: 'Ready' }).success)
})

test('catalogue validators: marketplace attributes are a flexible flat object', () => {
  const ok = createCatalogueSchema.safeParse({ product: fullProduct, marketplaceAttributes: { flipkart: { Brand: 'Generic', 'Pack of': 1 }, meesho: { COD: true } } })
  assert.ok(ok.success)
  assert.ok(!createCatalogueSchema.safeParse({ product: fullProduct, marketplaceAttributes: { amazon: {} } }).success)
  assert.ok(!createCatalogueSchema.safeParse({ product: fullProduct, marketplaceAttributes: { flipkart: { nested: { a: 1 } } } }).success)
})

test('catalogue validators: Ready needs every upload field and 3 images', () => {
  assert.deepEqual(readinessProblems(fullProduct, 3), {})
  const missing = readinessProblems({ name: 'x', sku: 'SR-1' }, 1)
  for (const k of ['fabric', 'colour', 'pattern', 'sareeLength', 'description', 'price', 'mrp', 'hsn', 'gst', 'weight', 'dimensions', 'images']) {
    assert.ok(missing[k], `expected ${k}`)
  }
  assert.ok(readinessProblems({ ...fullProduct, sareeLength: 12 }, 3).sareeLength)
})

test('bulk create CSV: template parses back with the example row', () => {
  const { rows, ignoredColumns } = parseCsv(Buffer.from(templateCsv()))
  assert.equal(rows.length, 1)
  assert.deepEqual(ignoredColumns, [])
  const [r] = rows
  assert.equal(r.rowNumber, 2)
  assert.equal(r.product.sku, 'SR-KNJ-SLK-101')
  assert.equal(r.product.blouse.piece, 'Unstitched')
  assert.equal(r.product.dimensions.h, '5')
  assert.deepEqual(r.marketplaceAttributes, { flipkart: { Brand: 'Generic', Occasion: 'Wedding' }, meesho: { Occasion: 'Festive' } })
  assert.ok(createProductSchema.safeParse(r.product).success)
})

test('bulk create CSV: header aliases, spreadsheet habits, blank lines and unknown columns', () => {
  const csv = 'name,SKU,Color,Selling Price (Rs),GST,Blouse,Notes\r\n"Silk, Saree",sr-1a,Red,"₹1,299",5%,no,hello\r\n,,,,,,\r\n'
  const { rows, ignoredColumns } = parseCsv(Buffer.from(csv))
  assert.equal(rows.length, 1)
  assert.deepEqual(ignoredColumns, ['Notes'])
  assert.deepEqual(rows[0].product, { name: 'Silk, Saree', sku: 'sr-1a', colour: 'Red', price: '1299', gst: '5', blouse: { piece: 'Not included' } })
  assert.equal(cleanCell('colourHex', 'ff0000'), '#ff0000')
  assert.equal(cleanCell('category', 'saree'), 'Sarees')
})

test('bulk create CSV: refuses files without the key columns or rows', () => {
  assert.throws(() => parseCsv(Buffer.from('Fabric,Colour\r\nSilk,Red\r\n')), /Product Name.*Internal SKU/)
  assert.throws(() => parseCsv(Buffer.from('Product Name,Internal SKU\r\n')), /no product rows/)
})
