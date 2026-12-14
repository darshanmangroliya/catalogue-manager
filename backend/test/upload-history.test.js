// Phase 5: Upload History. The app can't upload new listings for you (no marketplace allows it), so each file
// made on New Catalogue is tracked: made → uploaded on the seller panel (with its request ID) → live.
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

async function setup() {
  const a1 = (await agent.post('/api/accounts').send({ marketplace: 'Meesho', storeName: 'Meesho Store 1', sellerId: 'MS-1', email: 'ms1@example.com' })).body.account
  const t = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees-10003-MeeshoTemplate.xlsx')).body.template
  await agent.patch(`/api/templates/${t.id}`).send({ columns: Object.entries(meeshoOnceValues).map(([header, fixedValue]) => ({ header, fixedValue })) })
  await agent.put(`/api/templates/${t.id}/accounts/${a1.id}`).send({ values: accountValues })
  const cat = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === 'Jamdani')
  await agent.put(`/api/templates/${t.id}/categories/${cat.id}`).send({ values: categoryValues })
  const gen = await agent.post('/api/catalogue-builder/generate').send({ templateId: t.id, accountId: a1.id, categoryId: cat.id, rows: [saree(1), saree(2, { Color: 'Red' })] })
  assert.equal(gen.status, 201, JSON.stringify(gen.body))
  return { a1, batch: gen.body.batch }
}

const statusOf = async (accountId, sku) => {
  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  return (await AccountCatalogue.findOne({ account: accountId, sellerSkuKey: sku.toUpperCase() })).status
}

test('a made file starts as Not uploaded, with its "made" event', async () => {
  const { batch } = await setup()
  assert.equal(batch.uploadStatus, 'Not uploaded')
  assert.equal(batch.uploadedAt, null)
  assert.deepEqual(batch.events.map((e) => e.type), ['made'])
  const h = (await agent.get('/api/catalogue-builder/uploads')).body
  assert.equal(h.total, 1)
  assert.equal(h.counts['Not uploaded'], 1)
  assert.equal(h.activity[0].type, 'made')
  assert.equal(h.activity[0].batchCode, batch.batchCode)
})

test('marking uploaded records the request ID, moves the sarees to waiting for QC, and can be undone', async () => {
  const { a1, batch } = await setup()
  const sku = batch.rows[0].sku
  assert.equal(await statusOf(a1.id, sku), 'Pending')

  const up = await agent.post(`/api/catalogue-builder/batches/${batch.id}/uploaded`).send({ requestId: '  FK_REQ69QXQI9FQI ' })
  assert.equal(up.status, 200, JSON.stringify(up.body))
  assert.equal(up.body.batch.uploadStatus, 'Waiting for QC')
  assert.equal(up.body.batch.requestId, 'FK_REQ69QXQI9FQI')
  assert.ok(up.body.batch.uploadedAt)
  assert.equal(await statusOf(a1.id, sku), 'Processing')
  // Pressing again with the same ID adds no second event.
  const again = await agent.post(`/api/catalogue-builder/batches/${batch.id}/uploaded`).send({ requestId: 'FK_REQ69QXQI9FQI' })
  assert.equal(again.body.batch.events.filter((e) => e.type === 'uploaded').length, 1)

  // Search finds it by request ID or SKU; the status filter works.
  assert.equal((await agent.get('/api/catalogue-builder/uploads?q=req69')).body.total, 1)
  assert.equal((await agent.get(`/api/catalogue-builder/uploads?q=${encodeURIComponent(sku.toLowerCase())}`)).body.total, 1)
  assert.equal((await agent.get('/api/catalogue-builder/uploads?status=Not%20uploaded')).body.total, 0)
  const h = (await agent.get('/api/catalogue-builder/uploads?status=Waiting%20for%20QC')).body
  assert.equal(h.total, 1)
  assert.equal(h.sareesWaiting, 2)

  const undo = await agent.post(`/api/catalogue-builder/batches/${batch.id}/not-uploaded`)
  assert.equal(undo.body.batch.uploadStatus, 'Not uploaded')
  assert.equal(undo.body.batch.requestId, null)
  assert.equal(await statusOf(a1.id, sku), 'Pending')
})

test('live sarees make a file Partly live, then Live; unticking goes back to waiting for QC', async () => {
  const { a1, batch } = await setup()
  const [s1, s2] = batch.rows.map((r) => r.sku)
  await agent.post(`/api/catalogue-builder/batches/${batch.id}/uploaded`).send({})
  const part = await agent.post(`/api/catalogue-builder/batches/${batch.id}/live`).send({ skus: [s1] })
  assert.equal(part.body.batch.uploadStatus, 'Partly live')
  assert.equal(await statusOf(a1.id, s1), 'Uploaded')
  assert.equal(await statusOf(a1.id, s2), 'Processing')
  const all = await agent.post(`/api/catalogue-builder/batches/${batch.id}/live`).send({ skus: [s1, s2] })
  assert.equal(all.body.batch.uploadStatus, 'Live')
  const back = await agent.post(`/api/catalogue-builder/batches/${batch.id}/live`).send({ skus: [s2] })
  assert.equal(back.body.batch.uploadStatus, 'Partly live')
  assert.equal(await statusOf(a1.id, s1), 'Processing')
  assert.ok(back.body.batch.events.some((e) => e.type === 'live' && /1 unticked/.test(e.text)))
  const h = (await agent.get('/api/catalogue-builder/uploads')).body
  assert.equal(h.counts['Partly live'], 1)
  assert.equal(h.sareesWaiting, 1)
})

test('downloading is recorded once per 10 minutes, and a remade file needs marking uploaded again', async () => {
  const { a1, batch } = await setup()
  for (let i = 0; i < 2; i += 1) assert.equal((await agent.get(`/api/catalogue-builder/batches/${batch.id}/file`)).status, 200)
  await agent.get(`/api/catalogue-builder/batches/zip?ids=${batch.id}`)
  let b = (await agent.get('/api/catalogue-builder/uploads')).body.batches[0]
  assert.equal(b.events.filter((e) => e.type === 'downloaded').length, 1)
  assert.ok(b.lastDownloadedAt)

  await agent.post(`/api/catalogue-builder/batches/${batch.id}/uploaded`).send({ requestId: 'REQ-1' })
  const re = await agent.post(`/api/catalogue-builder/batches/${batch.id}/remake`)
  assert.equal(re.status, 200, JSON.stringify(re.body))
  b = re.body.batch
  assert.equal(b.uploadStatus, 'Not uploaded')
  assert.equal(b.requestId, null)
  assert.equal(b.events.at(-1).type, 'remade')
  assert.equal(await statusOf(a1.id, batch.rows[0].sku), 'Pending')
})

test('an unknown catalogue is a 404', async () => {
  await setup()
  assert.equal((await agent.post('/api/catalogue-builder/batches/0123456789abcdef01234567/uploaded').send({})).status, 404)
  assert.equal((await agent.post('/api/catalogue-builder/batches/nope/not-uploaded')).status, 404)
})
