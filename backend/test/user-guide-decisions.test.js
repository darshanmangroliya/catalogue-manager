// The four decisions from the user guide's gap list (chapter 13):
//   D1 a SKU in a ticked account blocks; one only in other accounts must be confirmed as the same saree (catalogue-builder.test.js covers the check itself),
//   D2 an account with no listings imported shows "No listings imported yet" (duplicates.test.js),
//   D3 every saree saved on New Catalogue becomes a Product, one per SKU, linked to its listings,
//   D4 one failed or refused saree can be released from a made catalogue on its own.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'
import { meeshoTemplate, meeshoOnceValues, accountValues, categoryValues, saree } from './fixtures/meeshoTemplate.js'

let app
let agent
before(async () => { app = await startTestApp() })
after(stopTestApp)
beforeEach(async () => {
  await clearDB()
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})

const ms = (n) => ({ marketplace: 'Meesho', storeName: `Meesho Store ${n}`, sellerId: `MS-${n}`, email: `ms${n}@example.com` })

async function setup() {
  const a1 = (await agent.post('/api/accounts').send(ms(1))).body.account
  const a2 = (await agent.post('/api/accounts').send(ms(2))).body.account
  const t = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees-10003-MeeshoTemplate.xlsx')).body.template
  await agent.patch(`/api/templates/${t.id}`).send({ columns: Object.entries(meeshoOnceValues).map(([header, fixedValue]) => ({ header, fixedValue })) })
  for (const a of [a1, a2]) await agent.put(`/api/templates/${t.id}/accounts/${a.id}`).send({ values: accountValues })
  const cat = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === 'Jamdani')
  await agent.put(`/api/templates/${t.id}/categories/${cat.id}`).send({ values: categoryValues })
  return { a1, a2, t, cat }
}

const models = async () => ({
  Product: (await import('../src/models/Product.js')).default,
  AccountCatalogue: (await import('../src/models/AccountCatalogue.js')).default,
  CatalogueBatch: (await import('../src/models/CatalogueBatch.js')).default,
})

test('D3: each saree saved on New Catalogue becomes a Product, linked to its listing in every saved account', async () => {
  const { a1, a2, t, cat } = await setup()
  const { Product, AccountCatalogue } = await models()
  const made = await agent.post('/api/catalogue-builder/generate-all').send({ templateId: t.id, categoryId: cat.id, accountIds: [a1.id, a2.id], rows: [saree(1), saree(2, { Color: 'Red' })] })
  assert.equal(made.status, 201, JSON.stringify(made.body))

  // One Product per saree, not one per account.
  const products = await Product.find().sort({ sku: 1 })
  assert.deepEqual(products.map((p) => p.sku), [saree(1).sku, saree(2).sku])
  const p1 = products[0]
  assert.equal(p1.name, 'Royal Peacock Saree 1')
  assert.equal(p1.price, 809)
  assert.equal(p1.mrp, 1999)
  assert.equal(p1.colour, 'Blue')
  assert.equal(products[1].colour, 'Red')
  assert.equal(p1.mainPhoto, saree(1).images[0])
  assert.equal(p1.origin, 'newCatalogue')
  assert.equal(String(p1.sareeCategory), cat.id)
  assert.match(p1.productCode, /^PRD-\d+$/)

  // Each listing record (one per account) points at the Product.
  const listings = await AccountCatalogue.find({ sellerSkuKey: saree(1).sku })
  assert.equal(listings.length, 2)
  assert.ok(listings.every((l) => String(l.product) === String(p1._id)))

  // The Products page shows them with their listings.
  const page = (await agent.get('/api/products')).body
  assert.equal(page.total, 2)
  const shown = page.products.find((p) => p.sku === saree(1).sku)
  assert.equal(shown.listings.length, 2)
  assert.equal(shown.mainPhoto, saree(1).images[0])

  // The saree category counts each saree once (its catalogue rows), not again for its Product.
  const listed = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.id === cat.id)
  assert.equal(listed.productCount, 4) // 2 sarees × 2 accounts' catalogues, as before
})

test('D3: a SKU that already has a Product is linked to it, never copied', async () => {
  const { a1, a2, t, cat } = await setup()
  const { Product, AccountCatalogue } = await models()
  const body = { templateId: t.id, categoryId: cat.id, accountId: a1.id, rows: [saree(1)] }
  assert.equal((await agent.post('/api/catalogue-builder/generate').send(body)).status, 201)
  const first = await Product.findOne({ sku: saree(1).sku })

  // The same saree saved later for another account (allowed once confirmed as the same saree).
  const second = await agent.post('/api/catalogue-builder/generate').send({ ...body, accountId: a2.id, sameSaree: [saree(1).sku] })
  assert.equal(second.status, 201, JSON.stringify(second.body))
  assert.deepEqual(second.body.products, { created: 0, linked: 1 })
  assert.equal(await Product.countDocuments(), 1)
  const l2 = await AccountCatalogue.findOne({ account: a2.id, sellerSkuKey: saree(1).sku })
  assert.equal(String(l2.product), String(first._id))

  // A Product made on the older form with the same SKU is linked too, and keeps its own details.
  const older = await Product.create({ productCode: 'PRD-9001', name: 'Older form saree', sku: 'SR-OLD-001', price: 999 })
  const third = await agent.post('/api/catalogue-builder/generate').send({ ...body, rows: [{ ...saree(3), sku: 'sr-old-001' }] })
  assert.equal(third.status, 201, JSON.stringify(third.body))
  assert.equal(await Product.countDocuments({ sku: 'SR-OLD-001' }), 1)
  assert.equal((await Product.findById(older._id)).name, 'Older form saree')
  assert.equal(String((await AccountCatalogue.findOne({ account: a1.id, sellerSkuKey: 'SR-OLD-001' })).product), String(older._id))
})

test('D3: sarees saved by an older version get their Products when the server starts', async () => {
  const { a1, t, cat } = await setup()
  const { Product, AccountCatalogue } = await models()
  assert.equal((await agent.post('/api/catalogue-builder/generate').send({ templateId: t.id, categoryId: cat.id, accountId: a1.id, rows: [saree(1), saree(2)] })).status, 201)
  // As an older version left them: no Products, listings not linked.
  await Product.deleteMany({})
  await AccountCatalogue.updateMany({}, { $set: { product: null } })

  const { linkEarlierCatalogues } = await import('../src/services/productLink.service.js')
  assert.equal(await linkEarlierCatalogues(), 2)
  assert.equal(await Product.countDocuments(), 2)
  assert.equal(await AccountCatalogue.countDocuments({ product: null }), 0)
  // Running again does nothing.
  assert.equal(await linkEarlierCatalogues(), 0)
  assert.equal(await Product.countDocuments(), 2)
})

test('D4: one refused saree is released from its catalogue on its own; the rest stays', async () => {
  const { a1, t, cat } = await setup()
  const { Product, AccountCatalogue, CatalogueBatch } = await models()
  const body = { templateId: t.id, categoryId: cat.id, accountId: a1.id, rows: [saree(1), saree(2, { Color: 'Red' }), saree(3)] }
  const b = (await agent.post('/api/catalogue-builder/generate').send(body)).body.batch
  assert.equal((await agent.post(`/api/catalogue-builder/batches/${b.id}/uploaded`).send({ requestId: 'REQ1' })).status, 200)
  // QC: saree 1 went live, saree 2 was refused.
  assert.equal((await agent.post(`/api/catalogue-builder/batches/${b.id}/live`).send({ skus: [saree(1).sku] })).status, 200)
  await CatalogueBatch.updateOne({ _id: b.id }, { $push: { rejected: { skuKey: saree(2).sku, reason: 'Image has watermark', at: new Date() } } })
  await AccountCatalogue.updateOne({ account: a1.id, sellerSkuKey: saree(2).sku }, { $set: { status: 'Rejected' } })

  // A live saree, or one not in the catalogue, can't be released.
  const release = (sku) => agent.post(`/api/catalogue-builder/batches/${b.id}/release`).send({ sku })
  assert.equal((await release(saree(1).sku)).status, 400)
  assert.equal((await release('NOT-HERE-001')).status, 400)

  const res = await release(saree(2).sku.toLowerCase())
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.deepEqual(res.body.batch.rows.map((r) => r.sku), [saree(1).sku, saree(3).sku])
  // The live saree stays live; the released one leaves a history line.
  assert.equal(res.body.batch.rows.find((r) => r.sku === saree(1).sku).live, true)
  assert.ok(res.body.batch.events.some((e) => e.type === 'released' && e.text === saree(2).sku))

  // Its SKU is free again on the account, so it can be fixed and saved in a new catalogue; the live one is not.
  assert.equal(await AccountCatalogue.countDocuments({ account: a1.id, sellerSkuKey: saree(2).sku }), 0)
  assert.equal((await AccountCatalogue.findOne({ account: a1.id, sellerSkuKey: saree(1).sku })).status, 'Uploaded')
  const again = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [saree(2, { Color: 'Red' })] })
  assert.equal(again.body.ok, true, JSON.stringify(again.body))
  // Its Product stays, so nothing has to be typed again.
  assert.equal(await Product.countDocuments({ sku: saree(2).sku }), 1)

  // The last saree left can't be released: the catalogue is deleted instead.
  const oneRes = await agent.post('/api/catalogue-builder/generate').send({ ...body, rows: [saree(5)] })
  assert.equal(oneRes.status, 201, JSON.stringify(oneRes.body))
  const one = oneRes.body.batch
  assert.equal((await agent.post(`/api/catalogue-builder/batches/${one.id}/release`).send({ sku: saree(5).sku })).status, 400)
})
