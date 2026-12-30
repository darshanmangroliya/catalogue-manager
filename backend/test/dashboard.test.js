// Phase 6: the numbers behind the Dashboard. Listing counts per account and status, the Upload History counts
// and activity for one account or marketplace, and every data route needing a sign-in.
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

const addAccount = async (n, marketplace = 'Meesho') => {
  const res = await agent.post('/api/accounts').send({ marketplace, storeName: `${marketplace} Store ${n}`, sellerId: `${marketplace[0]}S-${n}`, email: `${marketplace.toLowerCase()}${n}@example.com` })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  return res.body.account
}

// Two Meesho accounts with one file each: 2 sarees for the first, 1 for the second (different SKUs and photos).
async function twoFiles() {
  const a1 = await addAccount(1)
  const a2 = await addAccount(2)
  const t = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees-10003-MeeshoTemplate.xlsx')).body.template
  await agent.patch(`/api/templates/${t.id}`).send({ columns: Object.entries(meeshoOnceValues).map(([header, fixedValue]) => ({ header, fixedValue })) })
  for (const a of [a1, a2]) await agent.put(`/api/templates/${t.id}/accounts/${a.id}`).send({ values: accountValues })
  const cat = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === 'Jamdani')
  await agent.put(`/api/templates/${t.id}/categories/${cat.id}`).send({ values: categoryValues })
  const make = async (accountId, rows) => {
    const res = await agent.post('/api/catalogue-builder/generate').send({ templateId: t.id, accountId, categoryId: cat.id, rows })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    return res.body.batch
  }
  const b1 = await make(a1.id, [saree(1), saree(2, { Color: 'Red' })])
  const b2 = await make(a2.id, [saree(3, { Color: 'Red' })])
  return { a1, a2, b1, b2 }
}

const uploads = async (query = '') => {
  const res = await agent.get(`/api/catalogue-builder/uploads${query}`)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return res.body
}

test('listing summary: one count per account and status, for the Dashboard cards', async () => {
  const a1 = await addAccount(1)
  const f1 = await addAccount(1, 'Flipkart')
  for (const sku of ['OLD-1', 'OLD-2', 'OLD-3']) assert.equal((await agent.post('/api/listings').send({ accountId: a1.id, sellerSku: sku })).status, 201)
  const rejected = (await agent.post('/api/listings').send({ accountId: f1.id, sellerSku: 'FK-1' })).body.listing
  await agent.patch(`/api/listings/${rejected.id}`).send({ status: 'Rejected' })

  const res = await agent.get('/api/listings/summary')
  assert.equal(res.status, 200)
  const count = (accountId, status) => res.body.summary.find((r) => r.accountId === accountId && r.status === status)?.count ?? 0
  assert.equal(count(a1.id, 'Uploaded'), 3)
  assert.equal(count(f1.id, 'Rejected'), 1)
  assert.equal(count(f1.id, 'Uploaded'), 0)
  assert.equal(res.body.summary.reduce((n, r) => n + r.count, 0), 4)
})

test('listing summary: sarees in a file made here count as Pending until they are live', async () => {
  const { a1, a2, b1 } = await twoFiles()
  let summary = (await agent.get('/api/listings/summary')).body.summary
  const count = (accountId, status) => summary.find((r) => r.accountId === accountId && r.status === status)?.count ?? 0
  assert.equal(count(a1.id, 'Pending'), 2)
  assert.equal(count(a2.id, 'Pending'), 1)

  await agent.post(`/api/catalogue-builder/batches/${b1.id}/uploaded`).send({})
  await agent.post(`/api/catalogue-builder/batches/${b1.id}/live`).send({ skus: [b1.rows[0].sku] })
  summary = (await agent.get('/api/listings/summary')).body.summary
  assert.equal(count(a1.id, 'Uploaded'), 1)
  assert.equal(count(a1.id, 'Processing'), 1)
  assert.equal(count(a1.id, 'Pending'), 0)
})

test('upload counts and activity follow the account or marketplace chosen on the Dashboard', async () => {
  const { a1, a2, b1, b2 } = await twoFiles()
  await agent.post(`/api/catalogue-builder/batches/${b2.id}/uploaded`).send({ requestId: 'MS-UPLOAD-7' })

  const all = await uploads()
  assert.equal(all.total, 2)
  assert.deepEqual([all.counts['Not uploaded'], all.counts['Waiting for QC']], [1, 1])
  assert.equal(all.sareesWaiting, 1)
  // Newest first: the upload of the second file, then the two files made.
  assert.deepEqual([all.activity[0].type, all.activity[0].batchCode], ['uploaded', b2.batchCode])
  assert.deepEqual(all.activity.slice(1).map((e) => e.type), ['made', 'made'])
  assert.deepEqual(new Set(all.activity.slice(1).map((e) => e.batchCode)), new Set([b1.batchCode, b2.batchCode]))
  assert.ok(all.activity.every((e) => e.marketplace === 'Meesho' && e.account))

  const one = await uploads(`?account=${a1.id}`)
  assert.equal(one.total, 1)
  assert.equal(one.batches[0].id, b1.id)
  assert.deepEqual([one.counts['Not uploaded'], one.counts['Waiting for QC']], [1, 0])
  assert.ok(one.activity.every((e) => e.batchId === b1.id))

  const other = await uploads(`?account=${a2.id}&status=${encodeURIComponent('Waiting for QC')}`)
  assert.equal(other.total, 1)
  assert.equal(other.batches[0].requestId, 'MS-UPLOAD-7')

  const flipkart = await uploads('?marketplace=Flipkart')
  assert.equal(flipkart.total, 0)
  assert.equal(flipkart.activity.length, 0)
  assert.equal((await uploads('?marketplace=Meesho')).total, 2)

  // A malformed account or marketplace is ignored rather than failing the page.
  assert.equal((await uploads('?account=not-an-id&marketplace=Amazon')).total, 2)
})

test('upload list pages through files, newest first', async () => {
  const { b1, b2 } = await twoFiles()
  const p1 = await uploads('?limit=1&page=1')
  const p2 = await uploads('?limit=1&page=2')
  assert.deepEqual([p1.total, p1.limit, p1.page], [2, 1, 1])
  assert.equal(p1.batches[0].id, b2.id)
  assert.equal(p2.batches[0].id, b1.id)
  assert.equal((await uploads('?limit=1&page=3')).batches.length, 0)
  // Limits outside 1 to 100 are brought back into range.
  assert.equal((await uploads('?limit=1000')).limit, 100)
  assert.equal((await uploads('?limit=0')).limit, 25)
})

test('every data route needs a sign-in', async () => {
  const anonymous = request(app)
  const routes = [
    '/api/word-rules', '/api/accounts', '/api/products', '/api/catalogues', '/api/listings', '/api/listings/summary',
    '/api/saree-categories', '/api/templates', '/api/catalogue-builder/batches', '/api/catalogue-builder/uploads',
    '/api/settings/photo-hosting', '/api/settings/flipkart-fees', '/api/settings/meesho-words', '/api/settings/best-seller-titles', '/api/duplicates/checks/0123456789abcdef01234567',
  ]
  for (const url of routes) {
    const res = await anonymous.get(url)
    assert.equal(res.status, 401, `${url} answered ${res.status} without a sign-in`)
    assert.ok(res.body.error?.message, `${url} has no error message`)
  }
  // The health check is the one open route (the website uses it while the backend starts).
  assert.equal((await anonymous.get('/api/health')).status, 200)
})
