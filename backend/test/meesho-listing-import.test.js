import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import request from 'supertest'
import mongoose from 'mongoose'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'
import { meeshoTemplate } from './fixtures/meeshoTemplate.js'
import { meeshoStatus } from '../src/meesho/listingSheet.js'
import AccountCatalogue from '../src/models/AccountCatalogue.js'

const XLSX = createRequire(import.meta.url)('xlsx')

// Made-up listings. A sheet with a SKU and a status column:
const HEADER = ['Catalog ID', 'Catalog Name', 'Product ID', 'SKU ID', 'Status', 'Stock']
const ROWS = [
  [900001, 'Dot Saree', 111, 'DOT - BLUE 001', 'Active', 50],
  [900001, 'Dot Saree', 112, 'DOT - RED 001', 'PAUSED', 0],
  [900001, 'Dot Saree', 113, 'DOT - PINK 001', 'Blocked', 5],
  [900002, 'Morlo Saree', 114, 'MORLO - BLUE 001', 'Activation Pending', 5],
]
// The columns of the real Bulk Stock Update sheet (December 2026).
const STOCK_SHEET = [
  ['SERIAL NO', 'CATALOG NAME', 'CATALOG ID', 'PRODUCT NAME', 'PRODUCT ID', 'STYLE ID', 'VARIATION ID', 'VARIATION', 'STOCK', 'SYSTEM STOCK COUNT', 'YOUR STOCK COUNT'],
  ['Row identifier', 'Catalog name', 'Catalog id', 'Product name', 'Product id', 'Product ID/Style ID', 'Variation id', 'Variation', 'Stock type (IN_STOCK / OUT_OF_STOCK / ALL)', 'Current system stock count', 'Edit this (keep empty if no change in stock)'],
  ['1', 'Asha Sarees', '900001', 'Blue Dot Saree', '111', 'DOT - BLUE 001', '167', 'Free Size', 'ALL', '500', ''],
  ['2', 'Asha Sarees', '900001', 'Red Dot Saree', '112', 'DOT - RED 001', '167', 'Free Size', 'ALL', '0', ''],
  ['3', 'Asha Blouses', '900002', 'Pink Blouse', '113', 'BLOUSE PINK', '51', '28', 'ALL', '0', ''],
  ['4', 'Asha Blouses', '900002', 'Pink Blouse', '113', 'BLOUSE PINK', '52', '30', 'ALL', '7', ''],
  ['5', 'Old Sarees', '900003', 'Blue Dot Saree old', '114', 'DOT - BLUE 001', '167', 'Free Size', 'ALL', '9', ''],
]
const excel = (sheets, bookType = 'xlsx') => {
  const wb = XLSX.utils.book_new()
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name)
  return XLSX.write(wb, { type: 'buffer', bookType })
}

let app
let agent
before(async () => {
  app = await startTestApp()
  await mongoose.connection.syncIndexes()
})
after(stopTestApp)
beforeEach(async () => {
  await clearDB()
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})

let n = 0
const addAccount = async (marketplace, storeName = 'Store') =>
  (await agent.post('/api/accounts').send({ marketplace, storeName, sellerId: `M-${++n}`, email: 'a@example.com' })).body.account
const importFile = (account, file, { dryRun = false, name = 'inventory.xlsx' } = {}) =>
  agent.post(`/api/listings/import${dryRun ? '?dryRun=true' : ''}`).field('accountId', account.id).attach('file', file, name)
const bySku = async (account) =>
  new Map((await agent.get('/api/listings').query({ account: account.id })).body.listings.map((l) => [l.sellerSku, l]))

test('Meesho import: an Excel sheet with a title row, a shared Catalog ID and real statuses', async () => {
  const ms = await addAccount('Meesho')
  const file = excel({ Inventory: [['Your inventory'], [], HEADER, ...ROWS] })

  const preview = await importFile(ms, file, { dryRun: true })
  assert.equal(preview.status, 200, JSON.stringify(preview.body))
  assert.deepEqual([preview.body.new, preview.body.errors, preview.body.sheet], [4, 0, 'Inventory'])
  assert.equal(preview.body.rows[0].row, 4) // the row number in Excel
  assert.deepEqual(preview.body.ignoredColumns, ['Stock'])
  assert.equal(await AccountCatalogue.countDocuments(), 0)

  assert.equal((await importFile(ms, file)).body.new, 4)
  const saved = await bySku(ms)
  assert.deepEqual(
    [...saved.values()].map((l) => [l.sellerSku, l.listingId, l.status, l.panelStatus]).sort(),
    [
      ['DOT - BLUE 001', '900001', 'Uploaded', 'Active'],
      ['DOT - PINK 001', '900001', 'Uploaded', 'Blocked'],
      ['DOT - RED 001', '900001', 'Uploaded', 'Paused'],
      ['MORLO - BLUE 001', '900002', 'Pending', 'Activation pending'],
    ],
  )
  assert.equal((await agent.get('/api/listings').query({ account: ms.id, q: '900001' })).body.total, 3)

  // The same file again changes nothing; a new status is an update.
  assert.equal((await importFile(ms, file)).body.unchanged, 4)
  const later = excel({ Inventory: [HEADER, [900001, 'Dot Saree', 112, 'DOT - RED 001', 'Active', 9]] })
  assert.equal((await importFile(ms, later)).body.updated, 1)
  assert.equal((await bySku(ms)).get('DOT - RED 001').panelStatus, 'Active')
})

test('Meesho import: the Bulk Stock Update sheet, by Style ID, one listing per product', async () => {
  const ms = await addAccount('Meesho')
  await AccountCatalogue.create({ account: ms.id, marketplace: 'Meesho', sellerSku: 'DOT - RED 001', status: 'Processing', source: 'app' })
  const file = excel({ 'Inventory-Update-Data-Fill This': STOCK_SHEET })
  const res = (await importFile(ms, file)).body
  assert.deepEqual([res.total, res.new, res.updated, res.errors, res.reconciled, res.joinedRows, res.statusFromStock], [4, 2, 1, 1, 1, 1, true])
  assert.match(res.rows[3].error, /Same SKU as row 3, but another listing on Meesho/)
  assert.deepEqual(
    [...(await bySku(ms)).values()].map((l) => [l.sellerSku, l.title, l.listingId, l.marketplaceProductId, l.status, l.panelStatus]).sort(),
    [
      ['BLOUSE PINK', 'Pink Blouse', '900002', '113', 'Uploaded', 'In stock'],
      ['DOT - BLUE 001', 'Blue Dot Saree', '900001', '111', 'Uploaded', 'In stock'],
      ['DOT - RED 001', 'Red Dot Saree', '900001', '112', 'Uploaded', 'Out of stock'],
    ],
  )
  // The same sheet saved as CSV gives the same result.
  const csv = await importFile(ms, Buffer.from(STOCK_SHEET.map((r) => r.join(',')).join('\n')), { name: 'stock.csv' })
  assert.deepEqual([csv.body.unchanged, csv.body.errors], [3, 1])
})

test('Meesho import: old .xls and CSV files work too', async () => {
  const ms = await addAccount('Meesho')
  assert.equal((await importFile(ms, excel({ Inventory: [HEADER, ...ROWS] }, 'biff8'), { name: 'inventory.xls' })).body.new, 4)
  const csv = Buffer.from([HEADER, ...ROWS].map((r) => r.join(',')).join('\n'))
  const again = await importFile(ms, csv, { name: 'inventory.csv' })
  assert.deepEqual([again.body.unchanged, again.body.errors], [4, 0])
})

test('Meesho import: records saved before Catalog IDs could be shared are updated, not refused', async () => {
  const ms = await addAccount('Meesho')
  await AccountCatalogue.create({ account: ms.id, marketplace: 'Meesho', sellerSku: 'DOT - BLUE 001', listingId: '900001', status: 'Uploaded', source: 'imported' })
  const res = await importFile(ms, excel({ Inventory: [HEADER, ...ROWS] }))
  assert.deepEqual([res.body.updated, res.body.new, res.body.errors], [1, 3, 0])
})

test('Meesho import: warns when the Catalog IDs belong to the other store, not when only SKUs match', async () => {
  const [one, two] = [await addAccount('Meesho', 'Trendsphere'), await addAccount('Meesho', 'Luxaro')]
  await importFile(one, excel({ Inventory: [HEADER, ...ROWS] }))
  const wrong = await importFile(two, excel({ Inventory: [HEADER, ...ROWS] }), { dryRun: true })
  assert.deepEqual(wrong.body.otherStore, { label: 'Trendsphere', count: 2 })
  const own = ROWS.map(([id, ...rest]) => [id + 500, ...rest])
  assert.equal((await importFile(two, excel({ Inventory: [HEADER, ...own] }), { dryRun: true })).body.otherStore, null)
})

test('Meesho import: files that are not a listings sheet are refused with a clear reason', async () => {
  const ms = await addAccount('Meesho')
  const noSku = await importFile(ms, excel({ Inventory: [['Catalog ID', 'Price'], [1, 5]] }))
  assert.equal(noSku.status, 400)
  assert.match(noSku.body.error.message, /No "SKU ID" or "Style ID" column.*Catalog ID, Price/)
  const template = await importFile(ms, await meeshoTemplate())
  assert.equal(template.status, 400)
  assert.match(template.body.error.message, /uploading new catalogues/)
  assert.equal((await importFile(ms, Buffer.from('PK nonsense'))).status, 400)
  assert.equal(await AccountCatalogue.countDocuments(), 0)

  const two = await importFile(ms, excel({ Active: [HEADER, ROWS[0]], Paused: [HEADER, ROWS[1]] }), { dryRun: true })
  assert.deepEqual([two.body.sheet, two.body.otherSheets, two.body.total], ['Active', ['Paused'], 1])
})

test('Flipkart import: still CSV only, one listing ID per listing, and no panel status', async () => {
  const fk = await addAccount('Flipkart')
  const xlsx = await importFile(fk, excel({ Listings: [['SKU', 'Listing ID'], ['A-1', 'LST-1']] }))
  assert.equal(xlsx.status, 400)
  assert.match(xlsx.body.error.message, /Choose a \.csv file/)
  const csv = await importFile(fk, Buffer.from('SKU,Listing ID,Status\nA-1,LST-1,Inactive\nA-2,LST-1,Active\n'), { name: 'l.csv' })
  assert.deepEqual([csv.body.new, csv.body.errors], [1, 1])
  const l = (await bySku(fk)).get('A-1')
  assert.deepEqual([l.listingId, l.status, l.panelStatus], ['LST-1', 'Uploaded', null])
})

test('Meesho listings added by hand can share a Catalog ID; a changed status hides the old panel status', async () => {
  const ms = await addAccount('Meesho')
  const add = (sellerSku) => agent.post('/api/listings').send({ accountId: ms.id, sellerSku, listingId: '900001' })
  assert.equal((await add('A-1')).status, 201)
  const second = await add('A-2')
  assert.equal(second.status, 201, JSON.stringify(second.body))
  assert.equal(second.body.listing.listingId, '900001')

  await importFile(ms, excel({ Inventory: [HEADER, ROWS[2]] }))
  const blocked = (await bySku(ms)).get('DOT - PINK 001')
  assert.equal(blocked.panelStatus, 'Blocked')
  const edited = await agent.patch(`/api/listings/${blocked.id}`).send({ status: 'Processing' })
  assert.equal(edited.body.listing.panelStatus, null)
})

test('Meesho status words', () => {
  assert.deepEqual(['ACTIVE', 'out_of_stock', 'Low Stock', 'something new', '', null].map(meeshoStatus), ['Active', 'Out of stock', 'Low stock', 'Something new', null, null])
})
