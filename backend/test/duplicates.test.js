import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import mongoose from 'mongoose'
import { startTestApp, stopTestApp, clearDB, owner, testImage, fullProduct } from './helpers.js'
import AccountCatalogue from '../src/models/AccountCatalogue.js'
import DuplicateCheck from '../src/models/DuplicateCheck.js'
import { reserveForUpload } from '../src/services/duplicate.service.js'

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

let sellerN = 0
const addAccount = async (marketplace = 'Flipkart') => {
  const res = await agent.post('/api/accounts').send({ marketplace, storeName: 'Store', sellerId: `S-${++sellerN}`, email: 'a@example.com' })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  return res.body.account
}
const createCat = async (sku, name = 'Banarasi Katan Silk Saree') => {
  const res = await agent.post('/api/catalogues').send({ product: { name, sku } })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  return res.body.catalogue
}
const addImages = async (id, n, start = 0) => {
  const colours = ['maroon', 'teal', 'purple', 'orange', 'navy']
  let req = agent.post(`/api/catalogues/${id}/images`)
  for (let i = 0; i < n; i++) req = req.attach('images', await testImage({ colour: colours[(start + i) % 5], shape: start + i }), `p${i}.jpg`)
  const res = await req
  assert.equal(res.status, 201, JSON.stringify(res.body))
}
const readyCat = async (sku) => {
  const c = (await agent.post('/api/catalogues').send({ product: { ...fullProduct, sku } })).body.catalogue
  await addImages(c.id, 3)
  const res = await agent.patch(`/api/catalogues/${c.id}`).send({ status: 'Ready' })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return c
}
const importCsv = (accountId, csv, dryRun = false) =>
  agent
    .post(`/api/listings/import${dryRun ? '?dryRun=true' : ''}`)
    .field('accountId', accountId)
    .attach('file', Buffer.from(csv), 'listings.csv')
const check = (catalogueIds, accountIds, key) => {
  const req = agent.post('/api/duplicates/check')
  if (key) req.set('Idempotency-Key', key)
  return req.send({ catalogueIds, accountIds })
}
const row = (res, catId, accId) => res.body.check.results.find((r) => r.catalogueId === catId && r.accountId === accId)

test('duplicates: need sign-in', async () => {
  assert.equal((await request(app).post('/api/duplicates/check').send({})).status, 401)
  assert.equal((await request(app).get('/api/listings')).status, 401)
})

test('listings import: preview, import, auto-link by SKU, file errors', async () => {
  const fk1 = await addAccount()
  const cat = await createCat('SR-BNR-001')
  const csv = [
    'Seller SKU Id,Listing ID,FSN,Product Title,Listing Status,Extra',
    'sr-bnr-001,LST-001,FSN1,Banarasi Katan Silk Saree,Active,x',
    'OTHER-1,LST-002,,Cotton Saree,Inactive,',
    'OTHER-1,LST-003,,Same SKU again,Active,',
    ',LST-004,,No SKU,Active,',
    'OTHER-2,LST-005,,QC pending one,QC Pending,',
  ].join('\n')

  const preview = await importCsv(fk1.id, csv, true)
  assert.equal(preview.status, 200, JSON.stringify(preview.body))
  assert.equal(preview.body.dryRun, true)
  assert.equal(preview.body.new, 3)
  assert.equal(preview.body.errors, 2)
  assert.equal(preview.body.linked, 1)
  assert.deepEqual(preview.body.ignoredColumns, ['Extra'])
  assert.equal(await AccountCatalogue.countDocuments(), 0, 'dry run saves nothing')

  const res = await importCsv(fk1.id, csv)
  assert.equal(res.status, 200)
  assert.equal(res.body.new, 3)
  const linked = await AccountCatalogue.findOne({ sellerSkuKey: 'SR-BNR-001' })
  assert.equal(String(linked.catalogue), cat.id)
  assert.equal(linked.linkSource, 'sku')
  assert.equal(linked.source, 'imported')
  assert.equal((await AccountCatalogue.findOne({ sellerSkuKey: 'OTHER-2' })).status, 'Pending')

  // Importing again changes nothing and creates no duplicates.
  const again = await importCsv(fk1.id, csv)
  assert.equal(again.body.new, 0)
  assert.equal(again.body.unchanged, 3)
  assert.equal(await AccountCatalogue.countDocuments(), 3)

  // Missing seller SKU column.
  const bad = await importCsv(fk1.id, 'Title\nSomething\n')
  assert.equal(bad.status, 400)
  assert.match(bad.body.error.message, /Seller SKU/)
})

test('listings import: a listing ID already used by another SKU in the account is refused; listings missing from the file are reported', async () => {
  const fk1 = await addAccount()
  await importCsv(fk1.id, 'SKU,Listing ID\nA-1,LST-1\nB-1,LST-2\n')
  const res = await importCsv(fk1.id, 'SKU,Listing ID\nC-1,LST-1\n')
  assert.equal(res.body.errors, 1)
  assert.match(res.body.rows[0].error, /already belongs to seller SKU A-1/)
  assert.equal(res.body.notInFile.count, 2)
})

test('listings import: reconciles an uncertain upload created by the app', async () => {
  const fk1 = await addAccount()
  const cat = await readyCat('SR-REC-001')
  const reserved = await reserveForUpload({ catalogueId: cat.id, accountId: fk1.id })
  assert.equal(reserved.status, 'Pending')
  const res = await importCsv(fk1.id, 'Seller SKU,Listing ID,Status\nSR-REC-001,LST-777,Active\n')
  assert.equal(res.body.reconciled, 1)
  const l = await AccountCatalogue.findById(reserved._id)
  assert.equal(l.status, 'Uploaded')
  assert.equal(l.listingId, 'LST-777')
})

test('duplicates: account-wise results (the brief example) and inactive accounts are skipped', async () => {
  const [fk1, fk2, fk3] = [await addAccount(), await addAccount(), await addAccount()]
  const [ms1, ms2] = [await addAccount('Meesho'), await addAccount('Meesho')]
  const off = await addAccount()
  await agent.patch(`/api/accounts/${off.id}/status`).send({ status: 'inactive' })
  const cat = await createCat('SR-BNR-001')

  await importCsv(fk1.id, 'SKU,Listing ID\nSR-BNR-001,LST-F1\n')
  await importCsv(fk3.id, 'SKU,Listing ID\nSR-BNR-001,LST-F3\n')
  await importCsv(ms2.id, 'SKU,Catalog ID\nsr-bnr-001,MS-9\n')

  const res = await check([cat.id], [fk1.id, fk2.id, fk3.id, ms1.id, ms2.id, off.id])
  assert.equal(res.status, 201, JSON.stringify(res.body))
  const statusOf = (a) => row(res, cat.id, a.id).status
  assert.equal(statusOf(fk1), 'Already Exists')
  assert.equal(statusOf(fk2), 'New Catalogue')
  assert.equal(statusOf(fk3), 'Already Exists')
  assert.equal(statusOf(ms1), 'New Catalogue')
  assert.equal(statusOf(ms2), 'Already Exists')
  assert.equal(row(res, cat.id, fk1.id).action, 'Block')
  assert.equal(row(res, cat.id, fk2.id).action, 'Allow')
  assert.deepEqual(res.body.check.summary, { exists: 3, new: 2, possible: 0 })
  assert.equal(res.body.check.skipped.length, 1)
  assert.equal(res.body.check.skipped[0].accountId, off.id)

  const saved = await agent.get(`/api/duplicates/checks/${res.body.check.id}`)
  assert.equal(saved.status, 200)
  assert.equal(saved.body.check.results.length, 5)
})

test('duplicates: the same Idempotency-Key returns the same run, even when sent twice at once', async () => {
  const fk1 = await addAccount()
  const cat = await createCat('SR-BNR-001')
  const [a, b] = await Promise.all([check([cat.id], [fk1.id], 'key-12345678'), check([cat.id], [fk1.id], 'key-12345678')])
  assert.equal(a.body.check.id, b.body.check.id)
  const c = await check([cat.id], [fk1.id], 'key-12345678')
  assert.equal(c.status, 200)
  assert.equal(c.body.repeated, true)
  assert.equal(c.body.check.id, a.body.check.id)
  assert.equal(await DuplicateCheck.countDocuments(), 1)

  const bad = await check([cat.id], [fk1.id], 'bad key!')
  assert.equal(bad.status, 400)
})

test('duplicates: manual verification of a possible duplicate (same → links + blocks, undo, different → allows)', async () => {
  const fk1 = await addAccount()
  const cat = await createCat('SR-BNR-001')
  await importCsv(fk1.id, 'SKU,Listing ID,Title\nSR_BNR_001,LST-1,Some saree\n')

  let res = await check([cat.id], [fk1.id])
  let r = row(res, cat.id, fk1.id)
  assert.equal(r.status, 'Possible Duplicate')
  assert.equal(r.action, 'Review')
  const matchKey = r.matches[0].key
  const listingId = r.matches[0].listing.id

  // Same product → the listing is linked to the catalogue, and the pair is blocked.
  let d = await agent.post('/api/duplicates/decisions').send({ catalogueId: cat.id, accountId: fk1.id, matchKey, decision: 'same' })
  assert.equal(d.status, 200, JSON.stringify(d.body))
  assert.equal(d.body.result.status, 'Already Exists')
  assert.equal(String((await AccountCatalogue.findById(listingId)).catalogue), cat.id)

  // Double click: still one decision.
  d = await agent.post('/api/duplicates/decisions').send({ catalogueId: cat.id, accountId: fk1.id, matchKey, decision: 'same' })
  assert.equal(d.status, 409, 'the match is now hard evidence, so it is no longer a possible match')

  // Undo → unlinked again and back to Possible Duplicate.
  const { default: DuplicateDecision } = await import('../src/models/DuplicateDecision.js')
  const decision = await DuplicateDecision.findOne({ matchKey })
  const undo = await agent.delete(`/api/duplicates/decisions/${decision.id}`)
  assert.equal(undo.status, 200)
  assert.equal(undo.body.result.status, 'Possible Duplicate')
  assert.equal((await AccountCatalogue.findById(listingId)).catalogue, null)

  // Different product → allowed, marked as manual.
  d = await agent.post('/api/duplicates/decisions').send({ catalogueId: cat.id, accountId: fk1.id, matchKey, decision: 'different', note: 'Different border' })
  assert.equal(d.body.result.status, 'New Catalogue')
  assert.equal(d.body.result.manual, true)
  res = await check([cat.id], [fk1.id])
  assert.equal(row(res, cat.id, fk1.id).status, 'New Catalogue')

  // A match that doesn't exist.
  const stale = await agent
    .post('/api/duplicates/decisions')
    .send({ catalogueId: cat.id, accountId: fk1.id, matchKey: `listing:${new mongoose.Types.ObjectId()}`, decision: 'same' })
  assert.equal(stale.status, 409)
})

test('duplicates: image similarity flags a copied catalogue only in the account where the original is listed', async () => {
  const [fk1, fk2] = [await addAccount(), await addAccount()]
  const original = await createCat('SR-IMG-001', 'Kanjivaram Silk Saree')
  await addImages(original.id, 3)
  await agent.post('/api/listings').send({ accountId: fk1.id, sellerSku: 'SR-IMG-001', listingId: 'LST-IMG', catalogueId: original.id })

  const copy = (await agent.post(`/api/catalogues/${original.id}/duplicate`)).body.catalogue
  const res = await check([copy.id], [fk1.id, fk2.id])
  const r1 = row(res, copy.id, fk1.id)
  assert.equal(r1.status, 'Possible Duplicate')
  assert.equal(r1.matches[0].kind, 'catalogue')
  assert.equal(r1.matches[0].catalogue.catalogueCode, original.catalogueCode)
  assert.match(r1.matches[0].reasons[0], /Exact same photo/)
  assert.equal(row(res, copy.id, fk2.id).status, 'New Catalogue')

  // An unrelated catalogue with different photos is not flagged.
  const other = await createCat('SR-IMG-900', 'Cotton Saree')
  await addImages(other.id, 2, 3)
  const res2 = await check([other.id], [fk1.id])
  assert.equal(row(res2, other.id, fk1.id).status, 'New Catalogue')
})

test('upload prevention: of 5 simultaneous reservations for one catalogue and account, exactly one succeeds', async () => {
  const fk1 = await addAccount()
  const cat = await readyCat('SR-RSV-001')
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => reserveForUpload({ catalogueId: cat.id, accountId: fk1.id })))
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  for (const r of results.filter((x) => x.status === 'rejected')) assert.equal(r.reason.status, 409)
  assert.equal(await AccountCatalogue.countDocuments({ account: fk1.id }), 1)

  // Once reserved, the check blocks it, and a later attempt is refused.
  const res = await check([cat.id], [fk1.id])
  assert.equal(row(res, cat.id, fk1.id).status, 'Already Exists')
  await assert.rejects(reserveForUpload({ catalogueId: cat.id, accountId: fk1.id }), { status: 409 })

  // A failed attempt is reused for the retry, never duplicated.
  await AccountCatalogue.updateOne({ account: fk1.id }, { status: 'Failed' })
  const retry = await reserveForUpload({ catalogueId: cat.id, accountId: fk1.id })
  assert.equal(retry.status, 'Pending')
  assert.equal(await AccountCatalogue.countDocuments({ account: fk1.id }), 1)
})

test('upload prevention: drafts and possible duplicates cannot be reserved', async () => {
  const fk1 = await addAccount()
  const draft = await createCat('SR-DRF-001')
  await assert.rejects(reserveForUpload({ catalogueId: draft.id, accountId: fk1.id }), /Only Ready catalogues/)

  const cat = await readyCat('SR-POS-001')
  await importCsv(fk1.id, 'SKU\nSR_POS_001\n')
  await assert.rejects(reserveForUpload({ catalogueId: cat.id, accountId: fk1.id }), /Possible Duplicate/)
})

test('listings: add, edit, link, unlink and delete; app listings are protected', async () => {
  const fk1 = await addAccount()
  const cat = await createCat('SR-BNR-001')
  let res = await agent.post('/api/listings').send({ accountId: fk1.id, sellerSku: 'OLD-1', listingId: 'LST-1', title: 'Old listing' })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  const l = res.body.listing
  assert.equal(l.status, 'Uploaded')
  assert.equal(l.source, 'manual')

  res = await agent.post('/api/listings').send({ accountId: fk1.id, sellerSku: 'old-1' })
  assert.equal(res.status, 409)
  assert.ok(res.body.error.fields.sellerSku)
  res = await agent.post('/api/listings').send({ accountId: fk1.id, sellerSku: 'NEW-2', listingId: 'LST-1' })
  assert.equal(res.status, 409)
  assert.ok(res.body.error.fields.listingId)

  res = await agent.patch(`/api/listings/${l.id}`).send({ title: 'Renamed', status: 'Rejected' })
  assert.equal(res.body.listing.title, 'Renamed')

  res = await agent.post(`/api/listings/${l.id}/link`).send({ catalogueId: cat.id })
  assert.equal(res.status, 200)
  assert.equal(res.body.listing.catalogue.catalogueCode, cat.catalogueCode)
  // A second listing can't be linked to the same catalogue in the same account.
  const l2 = (await agent.post('/api/listings').send({ accountId: fk1.id, sellerSku: 'OLD-2' })).body.listing
  res = await agent.post(`/api/listings/${l2.id}/link`).send({ catalogueId: cat.id })
  assert.equal(res.status, 409)

  res = await agent.get('/api/listings').query({ account: fk1.id, linked: 'yes' })
  assert.equal(res.body.total, 1)
  res = await agent.get('/api/listings').query({ account: fk1.id, q: 'old-2' })
  assert.equal(res.body.total, 1)
  res = await agent.get('/api/listings/summary')
  assert.deepEqual(res.body.summary.sort((a, b) => a.status.localeCompare(b.status)), [
    { accountId: fk1.id, status: 'Rejected', count: 1 },
    { accountId: fk1.id, status: 'Uploaded', count: 1 },
  ])

  // A linked listing keeps its catalogue from being deleted.
  assert.equal((await agent.delete(`/api/catalogues/${cat.id}`)).status, 409)

  res = await agent.post(`/api/listings/${l.id}/unlink`)
  assert.equal(res.body.listing.catalogue, null)
  assert.equal((await agent.delete(`/api/listings/${l.id}`)).status, 200)
  assert.equal((await agent.delete(`/api/catalogues/${cat.id}`)).status, 200)

  // Listings created by uploads can't be edited here.
  const ready = await readyCat('SR-APP-001')
  const reserved = await reserveForUpload({ catalogueId: ready.id, accountId: fk1.id })
  assert.equal((await agent.patch(`/api/listings/${reserved.id}`).send({ title: 'x' })).status, 409)
  assert.equal((await agent.delete(`/api/listings/${reserved.id}`)).status, 409)
})

test('listings import: two imports at once never create duplicate records', async () => {
  const fk1 = await addAccount()
  const csv = ['SKU,Listing ID', ...Array.from({ length: 50 }, (_, i) => `SKU-${i},LST-${i}`)].join('\n')
  const results = await Promise.all([importCsv(fk1.id, csv), importCsv(fk1.id, csv)])
  for (const r of results) assert.ok([200, 409].includes(r.status), JSON.stringify(r.body))
  assert.equal(await AccountCatalogue.countDocuments({ account: fk1.id }), 50)
})

test('duplicates: validation', async () => {
  const fk1 = await addAccount()
  assert.equal((await check([], [fk1.id])).status, 400)
  const missing = await check([new mongoose.Types.ObjectId().toString()], [fk1.id])
  assert.equal(missing.status, 400)
  const cat = await createCat('SR-BNR-001')
  await agent.patch(`/api/accounts/${fk1.id}/status`).send({ status: 'inactive' })
  const inactive = await check([cat.id], [fk1.id])
  assert.equal(inactive.status, 400)
  assert.match(inactive.body.error.message, /active seller account/)
})
