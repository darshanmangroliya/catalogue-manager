// Flipkart API module: changing prices and stock. Flipkart is a pretend server that keeps its own listings, so these
// tests never change a real one.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import request from 'supertest'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'

const realFetch = globalThis.fetch
let app
let agent
let calls
let stores // store number -> { sku: listing }
let answer
const json = (status, body) => new Response(JSON.stringify(body), { status })
const listing = (patch) => ({ product_id: 'SARFSN0000000001', listing_status: 'ACTIVE', archived_status: 'NONE', price: { mrp: 1999, selling_price: 899, currency: 'INR' }, locations: [{ id: 'LOC1', status: 'ENABLED', inventory: 7 }], ...patch })

async function pretendFlipkart(url, options) {
  const path = String(url).replace('https://api.flipkart.net', '').split('?')[0]
  const body = options.body ? JSON.parse(options.body) : null
  calls.push({ path, body, auth: options.headers.Authorization })
  if (path.endsWith('/oauth/token')) {
    const id = Buffer.from(options.headers.Authorization.split(' ')[1], 'base64').toString().split(':')[0]
    return json(200, { access_token: `token-of-${id}`, expires_in: 5183999 })
  }
  const store = stores[options.headers.Authorization.replace('Bearer token-of-app-', '')]
  const special = await answer?.(path, body, store)
  if (special) return special
  if (path.endsWith('/search')) return json(200, { has_more: false, listings: Object.keys(store).map((sku) => ({ listing_id: `LST-${options.headers.Authorization}-${sku}`, sku_id: sku })) })
  if (path.endsWith('/details')) return json(200, { available: Object.fromEntries(body.sku_ids.filter((s) => store[s]).map((s) => [s, store[s]])) })
  return json(200, apply(path, body, store))
}
function apply(path, body, store) {
  return Object.fromEntries(Object.entries(body).map(([sku, change]) => {
    if (path.endsWith('/price')) store[sku].price = change.price
    else store[sku].locations = store[sku].locations.map((l) => ({ ...l, ...change.locations.find((x) => x.id === l.id) }))
    return [sku, { status: 'success', errors: null }]
  }))
}

before(async () => {
  app = await startTestApp()
  await mongoose.model('FlipkartChange').init()
})
after(async () => {
  globalThis.fetch = realFetch
  await stopTestApp()
})
beforeEach(async () => {
  await clearDB()
  calls = []
  answer = null
  stores = { 1: { A: listing(), B: listing(), 'C ': listing() }, 2: { A: listing({ price: { mrp: 500, selling_price: 400 } }) } }
  globalThis.fetch = pretendFlipkart
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner).expect(201)
})

async function connect(n, allowed = true) {
  const { account } = (await agent.post('/api/accounts').send({ marketplace: 'Flipkart', storeName: `Store ${n}`, sellerId: `S-${n}`, email: `s${n}@example.com` }).expect(201)).body
  await keys(account, n)
  if (allowed) await allow(account, true).expect(200)
  calls = []
  return account
}
async function keys(account, n) {
  await agent.put(`/api/accounts/${account.id}/credentials`).send({ clientId: `app-${n}`, clientSecret: `secret-${n}` }).expect(200)
  await agent.post(`/api/flipkart-api/connections/${account.id}/test`).expect(200)
}
const allow = (a, allowed) => agent.put(`/api/flipkart-api/connections/${a.id}/changes`).send({ allowed })
const review = (a, items) => agent.post(`/api/flipkart-api/accounts/${a.id}/changes/review`).send({ items })
const send = (a, items, batch = randomUUID()) => agent.post(`/api/flipkart-api/accounts/${a.id}/changes`).send({ batch, items })
const was = { mrp: 1999, sellingPrice: 899, stock: 7 }
const history = async () => (await agent.get('/api/flipkart-api/changes').expect(200)).body
const writes = () => calls.filter((c) => c.path.includes('/update/'))
const results = (res) => res.body.results.map((r) => [r.sku, r.kind, r.result])

test('changes are off until allowed, for each account on its own', async () => {
  const [one, two] = [await connect(1, false), await connect(2)]
  calls = []
  assert.match((await review(one, [{ sku: 'A', stock: 1 }]).expect(400)).body.error.message, /changes are off/)
  await send(one, [{ sku: 'A', stock: 1, reviewed: was }]).expect(400)
  assert.equal(calls.length, 0)
  const all = (await agent.get('/api/flipkart-api/connections')).body.connections
  assert.deepEqual(all.map((c) => c.changesAllowed), [false, true])
  await allow(two, false).expect(200)
  await send(two, [{ sku: 'A', stock: 1, reviewed: was }]).expect(400)
  await request(app).post(`/api/flipkart-api/accounts/${two.id}/changes`).send({}).expect(401)
})

test('new keys, a disconnect or a failed test switch changes off again, a repeated test does not', async () => {
  const one = await connect(1)
  const allowed = async () => (await agent.get('/api/flipkart-api/connections')).body.connections[0].changesAllowed
  await agent.post(`/api/flipkart-api/connections/${one.id}/test`).expect(200)
  assert.equal(await allowed(), true)
  await keys(one, 2)
  assert.equal(await allowed(), false)
  await allow(one, true).expect(200)
  await agent.post(`/api/flipkart-api/connections/${one.id}/disconnect`).expect(200)
  await allow(one, true).expect(400)
  await agent.post(`/api/flipkart-api/connections/${one.id}/test`).expect(200)
  assert.equal(await allowed(), false)
})

test('a review shows old and new values and warnings, and changes nothing', async () => {
  const one = await connect(1)
  stores[1].two = listing({ locations: [{ id: 'x', inventory: 1 }, { id: 'y', inventory: 2 }] })
  stores[1].old = listing({ archived_status: 'ARCHIVED' })
  stores[1].noprice = listing({ price: null })
  const { items, batch } = (await review(one, [
    { sku: 'A', sellingPrice: 599, stock: 7 }, { sku: 'B', sellingPrice: 2500 }, { sku: 'C ', mrp: 1999 },
    { sku: 'two', stock: 5 }, { sku: 'old', stock: 5 }, { sku: 'gone', stock: 5 }, { sku: 'noprice', sellingPrice: 5 },
  ]).expect(200)).body
  await send(one, [{ sku: 'gone', stock: 1, reviewed: was }], batch).expect(200)
  await send(one, [{ sku: 'gone', stock: 1, reviewed: was }], batch).expect(409)
  assert.deepEqual(items[0], { sku: 'A', problem: null, now: was, changes: [{ field: 'sellingPrice', from: 899, to: 599, warning: '33% lower. Is this right?' }] })
  assert.match(items[1].problem, /higher than the MRP/)
  assert.deepEqual([items[2].problem, items[2].changes], [null, []], 'the same value is no change')
  assert.match(items[3].problem, /2 locations/)
  assert.match(items[4].problem, /archived/)
  assert.match(items[5].problem, /no such listing/)
  assert.match(items[6].problem, /Type the MRP too/)
  assert.equal(writes().length, 0)
  assert.equal((await history()).total, 1)
})

test('sends exact values for one store only, reads them back and keeps the history', async () => {
  const one = await connect(1)
  await connect(2)
  const res = await send(one, [{ sku: 'A', sellingPrice: 799, stock: 0, reviewed: was }, { sku: 'C ', mrp: 2499, reviewed: was }]).expect(200)
  assert.deepEqual(results(res), [['A', 'price', 'updated'], ['A', 'stock', 'updated'], ['C ', 'price', 'updated']])
  assert.deepEqual(writes().map((c) => [c.path, c.body]), [
    ['/sellers/listings/v3/update/price', {
      A: { product_id: 'SARFSN0000000001', price: { mrp: 1999, selling_price: 799, currency: 'INR' } },
      'C ': { product_id: 'SARFSN0000000001', price: { mrp: 2499, selling_price: 899, currency: 'INR' } },
    }],
    ['/sellers/listings/v3/update/inventory', { A: { product_id: 'SARFSN0000000001', locations: [{ id: 'LOC1', status: 'ENABLED', inventory: 0 }] } }],
  ])
  assert.ok(calls.every((c) => c.auth === 'Bearer token-of-app-1'))
  assert.equal(stores[2].A.price.selling_price, 400, 'the same SKU in the other store is untouched')
  const { changes, total } = await history()
  assert.equal(total, 3)
  assert.deepEqual(changes.map((c) => [c.account, c.sku, c.result]), [['Store 1', 'A', 'updated'], ['Store 1', 'A', 'updated'], ['Store 1', 'C ', 'updated']])
  await mongoose.model('SellerAccount').deleteOne({ _id: one.id })
  assert.equal((await history()).total, 0, 'the history of a deleted account goes too')
})

test('a listing that changed after the review is skipped, and its old values are not saved', async () => {
  const one = await connect(1)
  stores[1].A.locations[0].inventory = 6
  const res = await send(one, [{ sku: 'A', stock: 40, sellingPrice: 888, reviewed: was }, { sku: 'gone', stock: 1, reviewed: was }]).expect(200)
  assert.deepEqual(results(res), [['A', 'price', 'updated'], ['A', 'stock', 'skipped'], ['gone', 'stock', 'skipped']])
  assert.match(res.body.results[1].message, /stock changed on Flipkart after your review and is now 6/)
  assert.equal(stores[1].A.locations[0].inventory, 6)
  const saved = JSON.stringify(await mongoose.connection.db.collection('flipkartchanges').find().toArray())
  // Whole numbers only: the random IDs of the records can have the same digits in them.
  for (const old of [/\b1999\b/, /\b899\b/, /SARFSN/, /LOC1/, /now 6/]) assert.doesNotMatch(saved, old)
})

test('the same press of Send never runs twice', async () => {
  const one = await connect(1)
  const batch = randomUUID()
  const item = { sku: 'A', stock: 9, reviewed: was }
  const both = await Promise.all([send(one, [item], batch), send(one, [item], batch)])
  // The slower one is refused, or skipped because the stock is no longer what was reviewed.
  assert.equal(writes().length, 1)
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])
})

test('one refused SKU does not hide the others, and a value not visible yet is not called updated', async () => {
  const one = await connect(1)
  answer = (path, body, store) => {
    if (!path.endsWith('/price')) return undefined
    apply(path, { A: body.A }, store)
    return json(200, { A: { status: 'SUCCESS' }, B: { status: 'failure', errors: [{ code: 1, description: 'Price too low.' }] }, 'C ': { status: 'warning', attribute_errors: [{ description: 'Checking.' }] } })
  }
  const res = await send(one, ['A', 'B', 'C '].map((sku) => ({ sku, sellingPrice: 850, reviewed: was }))).expect(200)
  assert.deepEqual(res.body.results.map((r) => [r.result, r.message]), [['updated', null], ['failed', 'Flipkart refused this change. Price too low.'], ['accepted', 'Checking. Flipkart still shows MRP 1999 and selling price 899.']])
})

test('a store where Flipkart sets prices by settlement is remembered, and stock still works there', async () => {
  const one = await connect(1)
  await connect(2)
  const refusedAt = async () => (await agent.get('/api/flipkart-api/connections')).body.connections.map((c) => Boolean(c.priceRefusedAt))
  const description = 'You are not allowed to update the listing price. Kindly update the expected settlement price from seller dashboard'
  answer = (path, body) => (path.endsWith('/price') ? json(200, Object.fromEntries(Object.keys(body).map((sku) => [sku, { status: 'failure', errors: [{ severity: 'ERROR', code: 1, description }] }]))) : undefined)
  const res = await send(one, [{ sku: 'A', sellingPrice: 898, stock: 6, reviewed: was }]).expect(200)
  assert.deepEqual(results(res), [['A', 'price', 'failed'], ['A', 'stock', 'updated']])
  assert.match(res.body.results[0].message, /Only Seller Hub can change that/)
  assert.deepEqual(await refusedAt(), [true, false])
  answer = null
  await send(one, [{ sku: 'B', stock: 6, reviewed: was }]).expect(200)
  assert.deepEqual(await refusedAt(), [true, false], 'a stock change says nothing about prices')
  await send(one, [{ sku: 'B', sellingPrice: 898, reviewed: was }]).expect(200)
  assert.deepEqual(await refusedAt(), [false, false])
})

test('an accepted change can be checked again later, without sending anything', async () => {
  const one = await connect(1)
  answer = (path) => (path.endsWith('/inventory') ? json(200, { A: { status: 'SUCCESS' } }) : undefined)
  const res = await send(one, [{ sku: 'A', stock: 499, reviewed: was }]).expect(200)
  assert.deepEqual([res.body.results[0].result, res.body.results[0].message], ['accepted', 'Flipkart still shows stock 7.'])
  const [{ id }] = (await history()).changes
  const check = async () => (await agent.post(`/api/flipkart-api/changes/${id}/check`).expect(200)).body
  Object.assign(stores[1].A.locations[0], { status: 'DISABLED', pending_inventory: 2 })
  assert.deepEqual(await check(), { result: 'accepted', message: 'Flipkart still shows stock 7. 2 are pending. This stock location is switched off on Flipkart.' })
  const saved = JSON.stringify(await mongoose.connection.db.collection('flipkartchanges').find().toArray())
  assert.ok(!saved.includes('still shows'), 'what Flipkart shows is not saved')
  stores[1].A.locations[0].inventory = 499
  await allow(one, false).expect(200)
  assert.deepEqual(await check(), { result: 'updated', message: null })
  assert.equal((await history()).changes[0].result, 'updated')
  assert.equal(writes().length, 1)
  await agent.post('/api/flipkart-api/changes/nope/check').expect(404)
  await agent.post(`/api/flipkart-api/changes/${new mongoose.Types.ObjectId()}/check`).expect(404)
})

test('after a lost answer the app reads the value back and never sends it again', async () => {
  const one = await connect(1)
  answer = (path, body, store) => {
    if (!path.includes('/update/')) return undefined
    if (path.endsWith('/price')) apply(path, body, store)
    throw new Error('timeout')
  }
  const res = await send(one, [{ sku: 'A', sellingPrice: 850, stock: 3, reviewed: was }]).expect(200)
  assert.deepEqual(results(res), [['A', 'price', 'updated'], ['A', 'stock', 'unknown']])
  assert.equal(writes().length, 2)
  assert.deepEqual((await history()).changes.map((c) => c.result).sort(), ['unknown', 'updated'])
})

test('a refused connection is a clear failure, and nothing is sent when the first read fails', async () => {
  const one = await connect(1)
  answer = (path) => (path.includes('/update/') ? json(401, {}) : undefined)
  assert.deepEqual(results(await send(one, [{ sku: 'A', stock: 3, reviewed: was }]).expect(200)), [['A', 'stock', 'failed']])
  calls = []
  answer = () => json(500, {})
  await send(one, [{ sku: 'A', stock: 3, reviewed: was }]).expect(503)
  assert.equal(writes().length, 0)
  assert.equal((await history()).total, 1)
})

test('20 listings go 10 at a time, and wrong input is refused', async () => {
  const one = await connect(1)
  for (let i = 0; i < 20; i++) stores[1][`S${i}`] = listing()
  const items = Array.from({ length: 20 }, (_, i) => ({ sku: `S${i}`, stock: i + 10, reviewed: was }))
  assert.ok((await send(one, items).expect(200)).body.results.every((r) => r.result === 'updated'))
  assert.deepEqual(writes().map((c) => Object.keys(c.body).length), [10, 10])
  calls = []
  for (const bad of [[...items, { sku: 'A', stock: 1, reviewed: was }], [items[0], items[0]], [], [{ sku: 'A', reviewed: was }], [{ sku: 'A', stock: -1, reviewed: was }],
    [{ sku: 'A', stock: 1.5, reviewed: was }], [{ sku: 'A', sellingPrice: 0, reviewed: was }], [{ sku: 'A', mrp: '99', reviewed: was }], [{ sku: 'A', stock: 1 }]]) await send(one, bad).expect(400)
  await send(one, items, 'not-a-uuid').expect(400)
  assert.equal(calls.length, 0)
})
