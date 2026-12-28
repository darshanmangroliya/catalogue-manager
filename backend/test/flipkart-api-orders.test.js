// Flipkart API module: reading orders and returns live. Flipkart is a pretend server, as in the listings test.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import request from 'supertest'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'

const realFetch = globalThis.fetch
let app
let agent
let calls
let answer
const json = (status, body) => new Response(JSON.stringify(body), { status })
const item = (id, patch) => ({ orderItemId: id, orderId: `OD${id}`, orderDate: '2026-12-20T10:00:00.000+05:30', sku: `SKU-${id}`, quantity: 1, status: 'APPROVED', priceComponents: { sellingPrice: 599, totalPrice: 640 }, ...patch })
const shipment = (...orderItems) => ({ shipmentId: 's', dispatchByDate: '2026-12-28T17:00:00.000+05:30', orderItems })
const returned = (id, patch) => ({ returnId: `R${id}`, orderId: `OD${id}`, orderItemId: String(id), trackingId: `T${id}`, courierName: 'Courier', quantity: 1, status: 'CREATED', shipmentStatus: 'IN_TRANSIT', reason: 'QUALITY_ISSUE', subReason: null, comments: 'call Asha 9999999999', createdDate: '2026-12-21T10:00:00.000+05:30', ...patch })

async function pretendFlipkart(url, options) {
  const u = new URL(url)
  assert.equal(u.origin, 'https://api.flipkart.net')
  const call = { raw: String(url), method: options.method, path: u.pathname, query: Object.fromEntries(u.searchParams), body: options.body ? JSON.parse(options.body) : null, auth: options.headers.Authorization }
  calls.push(call)
  const special = await answer?.(call)
  if (special) return special
  const id = Buffer.from(options.headers.Authorization.split(' ')[1], 'base64').toString().split(':')[0]
  if (call.path.endsWith('/oauth/token')) return json(200, { access_token: `token-of-${id}`, expires_in: 5183999 })
  const store = options.headers.Authorization.replace('Bearer token-of-app-', '')
  if (call.path.endsWith('/listings/v3/search')) return json(200, { has_more: false, listings: [{ listing_id: `LST-${store}`, sku_id: 'A' }] })
  if (call.path.includes('/v2/returns')) return json(200, { hasMore: false, returnItems: [] })
  return json(200, { hasMore: false, shipments: [shipment(item(`${store}1`))] })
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
const days = { from: '2026-12-01', to: '2026-12-28' }
const range = { from: '2026-11-30T18:30:00.000Z', to: '2026-12-28T18:29:59.999Z' }
const orders = (a, body) => agent.post(`/api/flipkart-api/accounts/${a.id}/orders/search`).send(body)
const returns = (a, body) => agent.post(`/api/flipkart-api/accounts/${a.id}/returns/search`).send({ show: 'all', ...days, ...body })

test('needs a signed-in user and a connected account', async () => {
  const one = await connect(1)
  await request(app).post(`/api/flipkart-api/accounts/${one.id}/orders/search`).send({ show: 'open' }).expect(401)
  await agent.post(`/api/flipkart-api/connections/${one.id}/disconnect`).expect(200)
  assert.match((await orders(one, { show: 'open' }).expect(400)).body.error.message, /not connected/)
  await returns(one).expect(400)
  assert.equal(calls.length, 0)
})

test('orders to dispatch: each account reads its own store', async () => {
  const [one, two] = [await connect(1), await connect(2)]
  calls = []
  const res = await orders(one, { show: 'open' }).expect(200)
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.deepEqual(res.body, {
    orders: [{ id: '11', orderId: 'OD11', orderedAt: '2026-12-20T10:00:00.000+05:30', sku: 'SKU-11', quantity: 1, price: 599, status: 'APPROVED', dispatchBy: '2026-12-28T17:00:00.000+05:30', cancelledBy: null, reason: null }],
    next: null,
    problem: null,
  })
  assert.equal((await orders(two, { show: 'open' }).expect(200)).body.orders[0].sku, 'SKU-21')
  assert.deepEqual(calls.map((c) => c.auth), ['Bearer token-of-app-1', 'Bearer token-of-app-2'])
  assert.deepEqual([calls[0].method, calls[0].path], ['POST', '/sellers/v3/shipments/filter/'])
  assert.deepEqual(calls[0].body, {
    filter: { type: 'preDispatch', states: ['APPROVED', 'PACKING_IN_PROGRESS', 'PACKED', 'FORM_FAILED', 'READY_TO_DISPATCH'] },
    pagination: { pageSize: 20 },
    sort: { field: 'dispatchByDate', order: 'asc' },
  })
})

test('sent and cancelled orders ask for every kind, for whole days in India', async () => {
  const one = await connect(1)
  await orders(one, { show: 'sent', ...days }).expect(200)
  // Asked at the same time, so in any order.
  assert.deepEqual(calls.map((c) => [c.body.filter.shipmentTypes[0], c.body.filter.orderDate]).sort(), [['NORMAL', range], ['SELF', range]])
  calls = []
  answer = ({ body }) => json(200, { shipments: [shipment(item(body.filter.cancellationType, { cancellationReason: 'X' }))] })
  const res = await orders(one, { show: 'cancelled', ...days }).expect(200)
  assert.deepEqual(res.body.orders.map((o) => [o.id, o.cancelledBy, o.reason]), [['buyerCancellation', 'buyer', 'X'], ['sellerCancellation', 'seller', 'X'], ['marketplaceCancellation', 'flipkart', 'X']])
  for (const c of calls) assert.deepEqual(c.body.filter.cancellationDate, range)
})

test('wrong choices and dates are refused before Flipkart is asked', async () => {
  const one = await connect(1)
  for (const body of [{}, { show: 'all' }, { show: 'sent' }, { show: 'sent', from: '2026-12-28', to: '2026-12-01' }, { show: 'sent', from: '2026-02-31', to: '2026-12-01' }, { show: 'open', next: [] }, { show: 'open', next: [{ part: 3, page: '/x?a=1' }] }]) {
    await orders(one, body).expect(400)
  }
  await returns(one, { from: undefined }).expect(400)
  await returns(one, { show: 'open' }).expect(400)
  assert.equal(calls.length, 0)
})

test('many pages are read five at a time, and only the unfinished kind goes on', async () => {
  const one = await connect(1)
  const total = { NORMAL: 7, SELF: 1 }
  answer = ({ body, query }) => {
    const [type, n] = body ? [body.filter.shipmentTypes[0], 1] : query.next_token.split(' ')
    return json(200, { hasMore: Number(n) < total[type], nextPageUrl: `/shipments/filter/?next_token=${encodeURIComponent(`${type} ${Number(n) + 1}`)}`, shipments: [shipment(item(`${type}${n}`))] })
  }
  const first = (await orders(one, { show: 'sent', ...days }).expect(200)).body
  assert.equal(first.orders.length, 6)
  assert.equal(calls.length, 6)
  assert.deepEqual(first.next.map((n) => n.part), [0])
  assert.ok(calls.filter((c) => c.method === 'GET').every((c) => c.path === '/sellers/v3/shipments/filter/'))
  const rest = (await orders(one, { show: 'sent', ...days, next: first.next }).expect(200)).body
  assert.deepEqual([rest.orders.map((o) => o.id), rest.next], [['NORMAL6', 'NORMAL7'], null])
})

test('a next page is used exactly as Flipkart sent it', async () => {
  const one = await connect(1)
  for (const [search, page, path] of [
    [returns, '/returns/search/AbC+/x%3D=', '/sellers/v2/returns/search/AbC+/x%3D='],
    [returns, '/v2/returns?source=customer_return&t=a+b%2F', '/sellers/v2/returns?source=customer_return&t=a+b%2F'],
    [orders, '/shipments/filter/?next_token=a%2Bb+c', '/sellers/v3/shipments/filter/?next_token=a%2Bb+c'],
    [orders, 'https://api.flipkart.net/sellers/v3/shipments/filter?next_token=1', '/sellers/v3/shipments/filter?next_token=1'],
  ]) {
    calls = []
    await search(one, { show: search === orders ? 'open' : 'all', next: [{ part: 0, page }] }).expect(200)
    assert.deepEqual([calls[0].method, calls[0].raw], ['GET', `https://api.flipkart.net${path}`])
  }
})

test('a next page can never send the token to another address', async () => {
  const one = await connect(1)
  for (const page of ['https://evil.example/returns/search/1', '//evil.example/returns/search/1', 'https://api.flipkart.net.evil.example/returns/search/1', '/returnsX/1', '/returns/search/../../listings', '/returns/search/%2E%2e/x', '/shipments/filter/../cancel', '/shipments/cancel?next_token=1', '/returns\\evil', 'http://', 'x']) {
    for (const res of [await orders(one, { show: 'open', next: [{ part: 0, page }] }), await returns(one, { next: [{ part: 0, page }] })]) {
      assert.equal(res.status, 503)
      assert.match(res.body.error.message, /next page address/)
    }
  }
  assert.equal(calls.length, 0)
})

test('when a later page fails, what was read is kept and can go on from there', async () => {
  const one = await connect(1)
  let broken = true
  answer = ({ path, query }) => {
    if (path === '/sellers/v3/shipments') return json(200, { shipments: [] })
    if (path.includes('/search/')) return broken ? json(400, {}) : json(200, { returnItems: [returned(3)] })
    return json(200, query.source === 'customer_return' ? { hasMore: true, nextUrl: '/returns/search/p2', returnItems: [returned(1)] } : { returnItems: [returned(2)] })
  }
  const { body } = await returns(one).expect(200)
  assert.deepEqual(body.returns.map((r) => r.id), ['R1', 'R2'])
  assert.match(body.problem, /reading more returns; status 400/)
  assert.deepEqual(body.next, [{ part: 0, page: '/returns/search/p2' }])
  await returns(one, { next: body.next }).expect(503)
  broken = false
  const rest = (await returns(one, { next: body.next }).expect(200)).body
  assert.deepEqual([rest.returns.map((r) => r.id), rest.next, rest.problem], [['R3'], null, null])
})

test('when one kind fails, the other is shown and the failed one can be read again', async () => {
  const one = await connect(1)
  answer = ({ path, query }) => (path === '/sellers/v2/returns' && query.source === 'courier_return' ? json(500, {}) : undefined)
  const { body } = await returns(one).expect(200)
  assert.deepEqual([body.returns, body.next], [[], [{ part: 1, page: null }]])
  assert.match(body.problem, /problem right now/)
  answer = null
  assert.equal((await returns(one, { next: body.next }).expect(200)).body.problem, null)
})

test('returns: both kinds, further pages, and the SKU from the order items', async () => {
  const one = await connect(1)
  answer = ({ path, query }) => {
    if (path === '/sellers/v3/shipments') return json(200, { shipments: [shipment(item('1'), item('3'))] })
    if (path === '/sellers/v2/returns/search/token-in-path') return json(200, { hasMore: false, returnItems: [returned(3)] })
    return json(200, query.source === 'customer_return' ? { hasMore: true, nextUrl: '/returns/search/token-in-path', returnItems: [returned(1)] } : { hasMore: false, returnItems: [returned(2)] })
  }
  const { body, text } = await returns(one).expect(200)
  assert.deepEqual(body.returns.map((r) => [r.id, r.source, r.sku]), [['R1', 'buyer', 'SKU-1'], ['R3', 'buyer', 'SKU-3'], ['R2', 'courier', null]])
  assert.deepEqual([body.skusMissing, body.next], [true, null])
  assert.ok(!/Asha|9999999999/.test(text), "a buyer's comment is not passed on")
  assert.deepEqual(calls.find((c) => c.query.source === 'customer_return').query, { source: 'customer_return', createdAfter: range.from, createdBefore: range.to })
  assert.deepEqual(calls.at(-1).query, { orderItemIds: '1,3,2' })
  calls = []
  await returns(one, { show: 'courier' }).expect(200)
  assert.deepEqual(calls.filter((c) => c.path.includes('returns')).map((c) => c.query.source), ['courier_return'])
})

test('returns are still shown when the SKUs cannot be read', async () => {
  const one = await connect(1)
  answer = ({ path }) => (path === '/sellers/v3/shipments' ? json(500, {}) : json(200, { returnItems: [returned(1)] }))
  const { body } = await returns(one, { show: 'buyer' }).expect(200)
  assert.deepEqual([body.returns[0].sku, body.returns[0].trackingId, body.skusMissing], [null, 'T1', true])
})

test('missing or odd fields read as empty, and numbers are taken as IDs', async () => {
  const one = await connect(1)
  answer = () => json(200, { shipments: [{ orderItems: [{ orderItemId: 5, quantity: 'x', priceComponents: 'y' }] }] })
  assert.deepEqual((await orders(one, { show: 'open' }).expect(200)).body.orders, [
    { id: '5', orderId: null, orderedAt: null, sku: null, quantity: null, price: null, status: null, dispatchBy: null, cancelledBy: null, reason: null },
  ])
})

test('Flipkart problems are explained, never as signed out or as an empty list', async () => {
  const one = await connect(1)
  for (const [reply, status, message] of [
    [() => json(401, {}), 400, /no longer accepts this connection/],
    [() => json(500, {}), 503, /problem right now/],
    [() => json(404, { message: 'token-of-app-1 secret-1' }), 503, /status 404/],
    [() => json(200, { something: 'else' }), 503, /does not understand/],
  ]) {
    answer = reply
    for (const res of [await orders(one, { show: 'open' }), await returns(one)]) {
      assert.equal(res.status, status)
      assert.match(res.body.error.message, message)
      assert.ok(!/secret-1|token-of|app-1/.test(res.text))
    }
  }
})

test('nothing Flipkart sent is saved', async () => {
  const one = await connect(1)
  answer = ({ path }) => (path.includes('returns') ? json(200, { returnItems: [returned(1)] }) : json(200, { shipments: [shipment(item('1'))] }))
  await orders(one, { show: 'open' }).expect(200)
  await returns(one).expect(200)
  const saved = JSON.stringify(await Promise.all((await mongoose.connection.db.collections()).map((c) => c.find().toArray())))
  for (const text of ['OD1', 'SKU-1', 'QUALITY_ISSUE', 'Asha']) assert.ok(!saved.includes(text), text)
})
