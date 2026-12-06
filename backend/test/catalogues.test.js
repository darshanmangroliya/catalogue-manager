import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import request from 'supertest'
import mongoose from 'mongoose'
import { startTestApp, stopTestApp, clearDB, owner, testImage, fullProduct } from './helpers.js'
import AccountCatalogue from '../src/models/AccountCatalogue.js'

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

const draft = (over = {}) => ({ product: { name: 'Banarasi Katan Silk Saree', sku: 'SR-BNR-001', ...over } })
const create = async (body = draft()) => {
  const res = await agent.post('/api/catalogues').send(body)
  assert.equal(res.status, 201, JSON.stringify(res.body))
  return res.body.catalogue
}
const addImages = async (id, n, start = 0) => {
  let req = agent.post(`/api/catalogues/${id}/images`)
  for (let i = 0; i < n; i++) {
    const colours = ['maroon', 'teal', 'purple', 'orange', 'navy', 'olive', 'crimson', 'pink', 'gray', 'brown']
    req = req.attach('images', await testImage({ colour: colours[(start + i) % colours.length], shape: start + i }), `photo-${start + i}.jpg`)
  }
  return req
}
const addAccount = async (sellerId = 'FK-1', marketplace = 'Flipkart') =>
  (await agent.post('/api/accounts').send({ marketplace, storeName: 'Store', sellerId, email: 'a@example.com' })).body.account

test('catalogues: need sign-in', async () => {
  assert.equal((await request(app).get('/api/catalogues')).status, 401)
  assert.equal((await request(app).get('/api/products')).status, 401)
})

test('catalogues: create a draft with readable codes; product and catalogue are linked', async () => {
  const c = await create()
  assert.equal(c.status, 'Draft')
  assert.match(c.catalogueCode, /^CAT-\d+$/)
  assert.match(c.product.productCode, /^PRD-\d+$/)
  assert.equal(c.product.sku, 'SR-BNR-001')
  assert.equal(c.readiness.ready, false)
  assert.ok(c.readiness.problems.images)

  const c2 = await create(draft({ sku: 'SR-BNR-002' }))
  assert.notEqual(c2.catalogueCode, c.catalogueCode)

  const p = (await agent.get('/api/products')).body
  assert.equal(p.total, 2)
  assert.equal(p.products[0].catalogue.status, 'Draft')
})

test('catalogues: SKU must be unique (any letter case)', async () => {
  await create()
  const res = await agent.post('/api/catalogues').send(draft({ sku: 'sr-bnr-001' }))
  assert.equal(res.status, 409)
  assert.match(res.body.error.fields.sku, /already used by PRD-/)
})

test('catalogues: cannot be Ready without full details and 3 images', async () => {
  let res = await agent.post('/api/catalogues').send({ ...draft(), status: 'Ready' })
  assert.equal(res.status, 400)

  const c = await create({ product: { ...fullProduct } })
  res = await agent.patch(`/api/catalogues/${c.id}`).send({ status: 'Ready' })
  assert.equal(res.status, 400)
  assert.ok(res.body.error.fields.images)

  res = await addImages(c.id, 3)
  assert.equal(res.status, 201, JSON.stringify(res.body))
  res = await agent.patch(`/api/catalogues/${c.id}`).send({ status: 'Ready' })
  assert.equal(res.status, 200)
  assert.equal(res.body.catalogue.status, 'Ready')
  assert.equal(res.body.catalogue.readiness.ready, true)

  // Clearing a required field moves it back to Draft.
  res = await agent.patch(`/api/catalogues/${c.id}`).send({ product: { hsn: null } })
  assert.equal(res.body.catalogue.status, 'Draft')
  assert.ok(res.body.note)
})

test('catalogues: edit product details and marketplace attributes', async () => {
  const c = await create()
  const res = await agent.patch(`/api/catalogues/${c.id}`).send({
    product: { fabric: 'Silk', price: 3899, mrp: 7499, blouse: { piece: 'Stitched', length: 0.8 } },
    marketplaceAttributes: { flipkart: { Brand: 'Generic' } },
    notes: 'Festive collection',
  })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  const cat = res.body.catalogue
  assert.equal(cat.product.fabric, 'Silk')
  assert.equal(cat.product.name, 'Banarasi Katan Silk Saree') // untouched
  assert.equal(cat.product.blouse.piece, 'Stitched')
  assert.deepEqual(cat.marketplaceAttributes, { flipkart: { Brand: 'Generic' }, meesho: {} })
  assert.equal(cat.notes, 'Festive collection')

  const bad = await agent.patch(`/api/catalogues/${c.id}`).send({ product: { price: 9999 } })
  assert.equal(bad.status, 400) // above the saved MRP
  assert.equal((await agent.patch(`/api/catalogues/${c.id}`).send({ status: 'Uploaded' })).status, 400)
})

test('images: upload, validate, serve, reorder and delete', async () => {
  const c = await create()
  let res = await addImages(c.id, 2)
  assert.equal(res.status, 201)
  assert.equal(res.body.added, 2)
  const [first, second] = res.body.images
  assert.deepEqual(res.body.images.map((i) => i.position), [0, 1])
  assert.match(first.phash, /^[0-9a-f]{16}$/)

  // The same photo twice, a tiny photo and a text file are reported; nothing else is lost.
  res = await agent
    .post(`/api/catalogues/${c.id}/images`)
    .attach('images', await testImage({ colour: 'maroon', shape: 0 }), 'again.jpg')
    .attach('images', await testImage({ width: 300, height: 300 }), 'tiny.jpg')
  assert.equal(res.status, 400)
  assert.equal(res.body.errors.length, 2)
  assert.match(res.body.errors[0].message, /already in the catalogue/)
  assert.match(res.body.errors[1].message, /too small/)
  res = await agent.post(`/api/catalogues/${c.id}/images`).attach('images', Buffer.from('hello'), { filename: 'x.txt', contentType: 'text/plain' })
  assert.equal(res.status, 400)

  // Files are on disk and served only to signed-in users.
  assert.equal((await agent.get(first.url)).status, 200)
  assert.equal((await agent.get(first.thumbUrl)).headers['content-type'], 'image/webp')
  assert.equal((await request(app).get(first.url)).status, 401)

  res = await agent.put(`/api/catalogues/${c.id}/images/order`).send({ imageIds: [second.id, first.id] })
  assert.deepEqual(res.body.images.map((i) => i.id), [second.id, first.id])
  const detail = (await agent.get(`/api/catalogues/${c.id}`)).body.catalogue
  assert.equal(detail.coverImage.id, second.id)
  assert.equal(detail.imageCount, 2)
  assert.equal((await agent.put(`/api/catalogues/${c.id}/images/order`).send({ imageIds: [first.id] })).status, 400)

  res = await agent.delete(`/api/catalogues/${c.id}/images/${second.id}`)
  assert.equal(res.body.images.length, 1)
  assert.equal(res.body.images[0].position, 0)
  const file = path.join(process.env.UPLOADS_DIR, second.url.replace('/api/uploads/', ''))
  assert.ok(!fs.existsSync(file))
})

test('images: at most 8 per catalogue; deleting below 3 moves Ready back to Draft', async () => {
  const c = await create({ product: { ...fullProduct } })
  await addImages(c.id, 6)
  const res = await addImages(c.id, 4, 6)
  assert.equal(res.body.added, 2)
  assert.equal(res.body.errors.length, 2)
  assert.equal(res.body.images.length, 8)

  const ids = res.body.images.map((i) => i.id)
  for (const id of ids.slice(3)) await agent.delete(`/api/catalogues/${c.id}/images/${id}`)
  assert.equal((await agent.patch(`/api/catalogues/${c.id}`).send({ status: 'Ready' })).body.catalogue.status, 'Ready')
  const del = await agent.delete(`/api/catalogues/${c.id}/images/${ids[0]}`)
  assert.equal(del.body.status, 'Draft')
  assert.equal((await agent.get(`/api/catalogues/${c.id}`)).body.catalogue.status, 'Draft')
})

test('catalogues: duplicate makes a new draft with a -COPY SKU and its own image files', async () => {
  const c = await create({ product: { ...fullProduct }, marketplaceAttributes: { meesho: { Occasion: 'Festive' } } })
  await addImages(c.id, 3)
  let res = await agent.post(`/api/catalogues/${c.id}/duplicate`)
  assert.equal(res.status, 201)
  const copy = res.body.catalogue
  assert.equal(copy.status, 'Draft')
  assert.equal(copy.product.sku, 'SR-KNJ-SLK-001-COPY')
  assert.match(copy.product.name, /\(Copy\)$/)
  assert.equal(copy.images.length, 3)
  assert.equal(copy.duplicatedFrom, c.id)
  assert.deepEqual(copy.marketplaceAttributes.meesho, { Occasion: 'Festive' })
  assert.notEqual(copy.images[0].url, (await agent.get(`/api/catalogues/${c.id}`)).body.catalogue.images[0].url)
  assert.equal((await agent.get(copy.images[0].url)).status, 200)

  res = await agent.post(`/api/catalogues/${c.id}/duplicate`)
  assert.equal(res.body.catalogue.product.sku, 'SR-KNJ-SLK-001-COPY2')
})

test('catalogues: only drafts can be deleted; deleting removes product and images', async () => {
  const c = await create({ product: { ...fullProduct } })
  await addImages(c.id, 3)
  await agent.patch(`/api/catalogues/${c.id}`).send({ status: 'Ready' })
  assert.equal((await agent.delete(`/api/catalogues/${c.id}`)).status, 409)

  await agent.patch(`/api/catalogues/${c.id}`).send({ status: 'Draft' })
  assert.equal((await agent.delete(`/api/catalogues/${c.id}`)).status, 200)
  assert.equal((await agent.get(`/api/catalogues/${c.id}`)).status, 404)
  assert.equal((await agent.get('/api/products')).body.total, 0)
  assert.ok(!fs.existsSync(path.join(process.env.UPLOADS_DIR, 'catalogues', c.id)))
})

test('catalogues: search, filters, status counts and paging', async () => {
  const a = await create(draft({ name: 'Banarasi Katan Silk Saree', sku: 'SR-BNR-001', fabric: 'Silk' }))
  await create(draft({ name: 'Mulmul Cotton Floral Saree', sku: 'SR-MUL-002', fabric: 'Cotton', colour: 'Mustard' }))
  await create(draft({ name: 'Kota Doria Checks Saree', sku: 'SR-KTD-003', fabric: 'Cotton' }))

  let res = await agent.get('/api/catalogues?q=cotton')
  assert.equal(res.body.total, 1)
  res = await agent.get('/api/catalogues?q=mustard')
  assert.equal(res.body.total, 1)
  res = await agent.get(`/api/catalogues?q=${a.catalogueCode}`)
  assert.equal(res.body.catalogues[0].id, a.id)
  res = await agent.get('/api/catalogues?fabric=Cotton')
  assert.equal(res.body.total, 2)
  res = await agent.get('/api/catalogues?status=Ready')
  assert.equal(res.body.total, 0)
  assert.equal(res.body.counts.Draft, 3)
  assert.equal(res.body.counts.All, 3)
  res = await agent.get('/api/catalogues?limit=2&page=2&sort=name')
  assert.equal(res.body.catalogues.length, 1)
  assert.equal(res.body.catalogues[0].product.name, 'Mulmul Cotton Floral Saree')

  res = await agent.get('/api/products?q=sr-ktd')
  assert.equal(res.body.total, 1)
  assert.deepEqual(res.body.fabrics, ['Cotton', 'Silk'])
  assert.equal((await agent.get('/api/products?fabric=Silk&listed=no')).body.total, 1)
  assert.equal((await agent.get('/api/products?listed=yes')).body.total, 0)
})

test('catalogues: bulk actions handle each catalogue on its own', async () => {
  const ready = await create({ product: { ...fullProduct } })
  await addImages(ready.id, 3)
  const d1 = await create(draft({ sku: 'SR-D-001' }))
  const d2 = await create(draft({ sku: 'SR-D-002' }))

  let res = await agent.post('/api/catalogues/bulk').send({ action: 'mark-ready', ids: [ready.id, d1.id] })
  assert.equal(res.body.done, 1)
  assert.equal(res.body.failed, 1)
  assert.match(res.body.results[1].message, /not ready yet/)

  res = await agent.post('/api/catalogues/bulk').send({ action: 'duplicate', ids: [d1.id, d2.id] })
  assert.equal(res.body.done, 2)

  res = await agent.post('/api/catalogues/bulk').send({ action: 'delete', ids: [ready.id, d1.id, d2.id] })
  assert.equal(res.body.done, 2) // the Ready one is kept
  assert.match(res.body.results[0].message, /Only drafts/)

  res = await agent.post('/api/catalogues/bulk').send({ action: 'mark-draft', ids: [ready.id] })
  assert.equal(res.body.done, 1)
  assert.equal((await agent.post('/api/catalogues/bulk').send({ action: 'explode', ids: [ready.id] })).status, 400)
})

test('account listings: one record per catalogue per account; SKU and listing ID unique per account', async () => {
  const c = await create()
  const fk1 = await addAccount('FK-1')
  const fk2 = await addAccount('FK-2')
  const base = { catalogue: c.id, product: c.product.id, marketplace: 'Flipkart', sellerSku: 'SR-BNR-001', status: 'Uploaded' }

  await AccountCatalogue.create({ ...base, account: fk1.id, listingId: 'LST1' })
  // Same catalogue in another account is fine (account-wise isolation).
  await AccountCatalogue.create({ ...base, account: fk2.id, listingId: 'LST1' })
  // Same catalogue twice in one account: refused.
  await assert.rejects(AccountCatalogue.create({ ...base, account: fk1.id, sellerSku: 'OTHER' }), { code: 11000 })
  // Same seller SKU (any case) twice in one account: refused.
  await assert.rejects(AccountCatalogue.create({ ...base, catalogue: null, account: fk1.id, sellerSku: 'sr-bnr-001' }), { code: 11000 })
  // Same listing ID twice in one account: refused.
  await assert.rejects(AccountCatalogue.create({ ...base, catalogue: null, account: fk1.id, sellerSku: 'X-2', listingId: 'LST1' }), { code: 11000 })
  // Imported listings without a catalogue or listing ID can coexist.
  await AccountCatalogue.create({ ...base, catalogue: null, product: null, account: fk1.id, sellerSku: 'OLD-1', listingId: null, source: 'imported' })
  await AccountCatalogue.create({ ...base, catalogue: null, product: null, account: fk1.id, sellerSku: 'OLD-2', listingId: null, source: 'imported' })

  // Listed products keep their SKU and can't be deleted; listings show up in the API.
  const detail = (await agent.get(`/api/catalogues/${c.id}`)).body.catalogue
  assert.equal(detail.listings.length, 2)
  assert.equal((await agent.patch(`/api/catalogues/${c.id}`).send({ product: { sku: 'SR-NEW-1' } })).status, 409)
  assert.equal((await agent.delete(`/api/catalogues/${c.id}`)).status, 409)
  assert.equal((await agent.delete(`/api/products/${c.product.id}`)).status, 409)
  assert.equal((await agent.get('/api/products?listed=yes')).body.total, 1)
  assert.equal((await agent.get(`/api/catalogues?account=${fk1.id}`)).body.total, 1)
})

test('products: create, edit, delete and bulk delete', async () => {
  let res = await agent.post('/api/products').send({ name: 'Linen Saree with Tassels', sku: 'sr-lin-006', fabric: 'Linen' })
  assert.equal(res.status, 201)
  const p = res.body.product
  assert.equal(p.catalogue.status, 'Draft')

  res = await agent.patch(`/api/products/${p.id}`).send({ colour: 'Beige', sku: 'SR-LIN-007' })
  assert.equal(res.body.product.colour, 'Beige')
  assert.equal(res.body.product.sku, 'SR-LIN-007')
  assert.equal(res.body.product.fabric, 'Linen')

  const other = (await agent.post('/api/products').send({ name: 'Organza Saree', sku: 'SR-ORG-1' })).body.product
  assert.equal((await agent.patch(`/api/products/${other.id}`).send({ sku: 'sr-lin-007' })).status, 409)

  res = await agent.post('/api/products/bulk').send({ action: 'delete', ids: [p.id, other.id, new mongoose.Types.ObjectId().toString()] })
  assert.equal(res.body.done, 2)
  assert.equal(res.body.failed, 1)
  assert.equal((await agent.get('/api/catalogues')).body.total, 0)
})

test('bulk create: dry run checks rows, then valid rows become draft catalogues', async () => {
  await create(draft({ sku: 'SR-TAKEN-1' }))
  const csv = [
    'Product Name,Internal SKU,Fabric,Selling Price,MRP,GST %,Flipkart: Brand',
    'Chanderi Cotton Silk Saree,SR-CHN-003,Cotton Silk,1299,2499,5,Generic',
    'Bandhani Georgette Saree,SR-BDH-004,Georgette,"₹999",1999,5%,',
    'Too pricey,SR-BAD-005,Silk,5000,100,5,',
    'Clash with database,sr-taken-1,,,,,',
    'Clash in file,SR-CHN-003,,,,,',
  ].join('\r\n')

  let res = await agent.post('/api/catalogues/bulk-create?dryRun=true').attach('file', Buffer.from(csv), 'sarees.csv')
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.total, 5)
  assert.equal(res.body.valid, 2)
  assert.equal(res.body.created, 0)
  assert.equal(res.body.rows[2].errors.price, 'Selling price cannot be more than MRP')
  assert.match(res.body.rows[3].errors.sku, /already used by PRD-/)
  assert.match(res.body.rows[4].errors.sku, /Same SKU as row 2/)
  assert.equal((await agent.get('/api/catalogues')).body.total, 1)

  res = await agent.post('/api/catalogues/bulk-create').attach('file', Buffer.from(csv), 'sarees.csv')
  assert.equal(res.status, 201)
  assert.equal(res.body.created, 2)
  const made = (await agent.get(`/api/catalogues/${res.body.rows[0].catalogueId}`)).body.catalogue
  assert.equal(made.status, 'Draft')
  assert.equal(made.product.price, 1299)
  assert.deepEqual(made.marketplaceAttributes.flipkart, { Brand: 'Generic' })
  assert.equal((await agent.get('/api/catalogues')).body.total, 3)

  const tpl = await agent.get('/api/catalogues/bulk-create/template')
  assert.match(tpl.headers['content-type'], /text\/csv/)
  assert.match(tpl.text, /Product Name,Internal SKU/)
  assert.equal((await agent.post('/api/catalogues/bulk-create').attach('file', Buffer.from('x'), 'photo.png')).status, 400)
})

test('catalogues: malformed or unknown IDs return 404', async () => {
  assert.equal((await agent.get('/api/catalogues/nope')).status, 404)
  assert.equal((await agent.get(`/api/catalogues/${new mongoose.Types.ObjectId()}`)).status, 404)
  assert.equal((await agent.delete(`/api/products/${new mongoose.Types.ObjectId()}`)).status, 404)
})
