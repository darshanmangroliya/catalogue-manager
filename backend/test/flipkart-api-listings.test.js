// Flipkart API module: reading an account's listings live. Flipkart is a pretend server, as in the connections test.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'
import request from 'supertest'

const realFetch = globalThis.fetch
let app
let agent
let calls
let answer
const json = (status, body) => new Response(JSON.stringify(body), { status })
const listing = (id, sku) => ({ listing_id: `LST-${id}`, product_id: `FSN-${id}`, sku_id: sku })
const detail = (patch) => ({ listing_id: 'x', product_id: 'y', listing_status: 'ACTIVE', archived_status: 'NONE', price: { mrp: 1999, selling_price: 899, currency: 'INR' }, locations: [{ id: 'a', inventory: 4 }, { id: 'b', inventory: 3 }], ...patch })

async function pretendFlipkart(url, options) {
  const path = String(url).replace('https://api.flipkart.net', '').split('?')[0]
  const body = options.body ? JSON.parse(options.body) : null
  calls.push({ path, body, auth: options.headers.Authorization })
  const special = await answer?.(path, body, options)
  if (special) return special
  const id = Buffer.from(options.headers.Authorization.split(' ')[1], 'base64').toString().split(':')[0]
  if (path.endsWith('/oauth/token')) return json(200, { access_token: `token-of-${id}`, expires_in: 5183999 })
  const store = options.headers.Authorization.replace('Bearer token-of-app-', '')
  if (path.endsWith('/search')) return json(200, { has_more: false, listings: [listing(`${store}1`, `${store}-SKU 1 `), listing(`${store}2`, `${store}-2`)] })
  return json(200, { available: Object.fromEntries(body.sku_ids.map((sku) => [sku, detail()])) })
}

before(async () => {
  app = await startTestApp()
})
after(async () => {
  globalThis.fetch = realFetch
  await stopTestApp()
})
beforeEach(async () => {
  await clearDB()
  calls = []
  answer = null
  globalThis.fetch = pretendFlipkart
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner).expect(201)
})

async function connect(n) {
  const { account } = (await agent.post('/api/accounts').send({ marketplace: 'Flipkart', storeName: `Store ${n}`, sellerId: `S-${n}`, email: `s${n}@example.com` }).expect(201)).body
  await agent.put(`/api/accounts/${account.id}/credentials`).send({ clientId: `app-${n}`, clientSecret: `secret-${n}` }).expect(200)
  await agent.post(`/api/flipkart-api/connections/${account.id}/test`).expect(200)
  calls = []
  return account
}
const search = (a, body = {}) => agent.post(`/api/flipkart-api/accounts/${a.id}/listings/search`).send(body)
const details = (a, skus) => agent.post(`/api/flipkart-api/accounts/${a.id}/listings/details`).send({ skus })

test('needs a signed-in user and a connected Flipkart account', async () => {
  const one = await connect(1)
  await request(app).post(`/api/flipkart-api/accounts/${one.id}/listings/search`).send({}).expect(401)
  await agent.post(`/api/flipkart-api/connections/${one.id}/disconnect`).expect(200)
  assert.match((await search(one).expect(400)).body.error.message, /not connected/)
  await details(one, ['A']).expect(400)
  assert.equal(calls.length, 0)
})

test('keys replaced since the last test are not used', async () => {
  const one = await connect(1)
  await agent.put(`/api/accounts/${one.id}/credentials`).send({ clientId: 'app-9', clientSecret: 'secret-9' }).expect(200)
  await search(one).expect(400)
  assert.equal(calls.length, 0)
})

test('each account reads its own store with its own token', async () => {
  const [one, two] = [await connect(1), await connect(2)]
  calls = []
  const a = await search(one).expect(200)
  assert.deepEqual(a.body, { listings: [{ sku: '1-SKU 1 ', fsn: 'FSN-11', listingId: 'LST-11' }, { sku: '1-2', fsn: 'FSN-12', listingId: 'LST-12' }], nextPageId: null })
  assert.equal(a.headers['cache-control'], 'no-store')
  assert.equal((await search(two).expect(200)).body.listings[0].sku, '2-SKU 1 ')
  assert.deepEqual(calls.map((c) => c.auth), ['Bearer token-of-app-1', 'Bearer token-of-app-2'])
})

test('filters by status and asks for the next page', async () => {
  const one = await connect(1)
  answer = (path, body) => (path.endsWith('/search') ? json(200, body.page_id ? { has_more: false, next_page_id: 'ignored', listings: [listing(3, 'C')] } : { has_more: true, next_page_id: 'p2', listings: [null, { sku_id: null }, listing(1, 'A')] }) : undefined)
  const first = (await search(one, { status: 'INACTIVE' }).expect(200)).body
  assert.deepEqual([first.listings.map((l) => l.sku), first.nextPageId], [['A'], 'p2'])
  assert.equal((await search(one, { pageId: 'p2' }).expect(200)).body.nextPageId, null)
  assert.deepEqual(calls.map((c) => c.body), [{ filters: { listing_status: 'INACTIVE' }, page_id: null }, { filters: {}, page_id: 'p2' }])
  await search(one, { status: 'BLOCKED' }).expect(400)
})

test('details come 10 SKUs a call, with SKUs sent back exactly', async () => {
  const one = await connect(1)
  const skus = ['A ', ...Array.from({ length: 11 }, (_, i) => `S${i}`)]
  const res = (await details(one, skus).expect(200)).body.details
  assert.deepEqual(calls.map((c) => c.body.sku_ids.length), [10, 2])
  assert.deepEqual(res[0], { sku: 'A ', title: null, mrp: 1999, sellingPrice: 899, stock: 7, status: 'ACTIVE' })
  assert.equal(res.length, 12)
  await details(one, Array(21).fill('A')).expect(400)
  await details(one, []).expect(400)
})

test('missing or odd fields read as empty and never as zero', async () => {
  const one = await connect(1)
  answer = (path) => (path.endsWith('/details') ? json(200, {
    available: {
      A: detail({ locations: [{ id: 'a' }], price: null, title: 'Red saree' }),
      B: detail({ archived_status: 'ARCHIVED', price: { mrp: 'x', flipkart_selling_price: 500 }, locations: [{ id: 'a', inventory: 0 }] }),
      C: null,
      D: { product_title: 'Blue saree' },
    },
    unavailable: ['E'],
  }) : undefined)
  assert.deepEqual((await details(one, ['A', 'B', 'C', 'D', 'E']).expect(200)).body.details, [
    { sku: 'A', title: 'Red saree', mrp: null, sellingPrice: null, stock: null, status: 'ACTIVE' },
    { sku: 'B', title: null, mrp: null, sellingPrice: 500, stock: 0, status: 'ARCHIVED' },
    { sku: 'D', title: 'Blue saree', mrp: null, sellingPrice: null, stock: null, status: null },
  ])
})

test('Flipkart problems are explained, never as signed out', async () => {
  const one = await connect(1)
  for (const [reply, status, message] of [
    [() => json(401, {}), 400, /no longer accepts this connection/],
    [() => json(403, {}), 400, /no longer accepts this connection/],
    [() => json(500, {}), 503, /problem right now/],
    [() => { throw new Error('secret-1') }, 503, /Couldn't reach/],
    [() => json(404, { message: 'token-of-app-1 secret-1' }), 503, /status 404/],
  ]) {
    answer = reply
    for (const res of [await search(one), await details(one, ['A'])]) {
      assert.equal(res.status, status)
      assert.match(res.body.error.message, message)
      assert.ok(!/secret-1|token-of|app-1/.test(res.text))
    }
  }
})

test('nothing Flipkart sent is saved', async () => {
  const one = await connect(1)
  const dump = async () => JSON.stringify(await Promise.all((await mongoose.connection.db.collections()).map((c) => c.find().toArray())))
  await search(one).expect(200)
  await details(one, ['1-2']).expect(200)
  const saved = await dump()
  // A whole number only: the random IDs of the records can have the same digits in them.
  for (const text of [/1-SKU 1/, /FSN-1/, /LST-1/, /\b1999\b/]) assert.doesNotMatch(saved, text)
})
