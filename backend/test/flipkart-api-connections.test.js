// Flipkart API module: connecting accounts. Flipkart is replaced by a pretend server (global fetch), so these tests
// never call the real one and need no keys.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import cookieParser from 'cookie-parser'
import request from 'supertest'
import mongoose from 'mongoose'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'

const HOUR = 60 * 60 * 1000
const realFetch = globalThis.fetch
let app
let agent
let calls // every request sent to the pretend Flipkart
let stores // Application ID -> { secret, listings }
let answer // set by a test to answer differently: (url, options) => Response | undefined

const json = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })

async function pretendFlipkart(url, options) {
  calls.push({ url: String(url), ...options })
  const special = await answer?.(String(url), options)
  if (special) return special
  const auth = options.headers.Authorization
  if (String(url).includes('/oauth/token')) {
    const [id, secret] = Buffer.from(auth.replace('Basic ', ''), 'base64').toString().split(':')
    if (stores[id]?.secret !== secret) return json(401, { error: 'unauthorized', error_description: `Bad ${id} ${secret}` })
    return json(200, { access_token: `token-of-${id}`, token_type: 'bearer', expires_in: 5183999, scope: 'Seller_Api' })
  }
  const store = stores[auth.replace('Bearer token-of-', '')]
  if (!store) return json(401, {})
  return json(200, { next_page_id: 'x', has_more: Boolean(store.more), listings: store.listings.map((id) => ({ listing_id: id, product_id: 'FSN', sku_id: 'SAME-SKU' })) })
}

before(async () => {
  await startTestApp()
  const [{ default: auth }, { default: accounts }, { default: flipkart }, { errorHandler }] = await Promise.all([
    import('../src/routes/auth.routes.js'), import('../src/routes/accounts.routes.js'),
    import('../src/flipkartApi/routes.js'), import('../src/middleware/errorHandler.js'),
  ])
  app = express().use(express.json(), cookieParser())
  app.use('/api/auth', auth).use('/api/accounts', accounts).use('/api/flipkart-api', flipkart).use(errorHandler)
  await mongoose.model('FlipkartConnection').init()
})
after(async () => {
  globalThis.fetch = realFetch
  await stopTestApp()
})
beforeEach(async () => {
  await clearDB()
  calls = []
  answer = null
  stores = { 'app-one-1': { secret: 'secret-one', listings: ['LST-1A', 'LST-1B'] }, 'app-two-2': { secret: 'secret-two', listings: ['LST-2A'] } }
  globalThis.fetch = pretendFlipkart
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})

const Connection = () => mongoose.model('FlipkartConnection')
async function addAccount(n, marketplace = 'Flipkart') {
  const res = await agent.post('/api/accounts').send({ marketplace, storeName: `${marketplace} ${n}`, sellerId: `${marketplace}-${n}`, email: `s${n}@example.com` })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  return res.body.account
}
const saveKeys = (a, clientId, clientSecret) => agent.put(`/api/accounts/${a.id}/credentials`).send({ clientId, clientSecret }).expect(200)
const testKeys = (a) => agent.post(`/api/flipkart-api/connections/${a.id}/test`)
const list = async () => (await agent.get('/api/flipkart-api/connections').expect(200)).body.connections

test('needs a signed-in user', async () => {
  await request(app).get('/api/flipkart-api/connections').expect(401)
  await request(app).post(`/api/flipkart-api/connections/${new mongoose.Types.ObjectId()}/test`).expect(401)
})

test('two accounts connect with their own keys and tokens', async () => {
  const [one, two] = [await addAccount(1), await addAccount(2)]
  await addAccount(3, 'Meesho')
  await saveKeys(one, 'app-one-1', 'secret-one')
  await saveKeys(two, 'app-two-2', 'secret-two')
  const r1 = (await testKeys(one).expect(200)).body.connection
  assert.deepEqual([r1.status, r1.listingCount, r1.requestsLastHour], ['connected', 2, 2])
  assert.equal((await list())[1].status, 'not_connected', 'connecting one leaves the other alone')
  await testKeys(two).expect(200)
  const all = await list()
  assert.deepEqual(all.map((c) => [c.label, c.status, c.listingCount]), [['Flipkart 1', 'connected', 2], ['Flipkart 2', 'connected', 1]])
  assert.ok(new Date(all[0].tokenExpiresAt) > Date.now() + 59 * 24 * HOUR)
  const saved = await Connection().find().select('+tokenEncrypted').lean()
  assert.notEqual(saved[0].tokenEncrypted, saved[1].tokenEncrypted)
  assert.ok(!JSON.stringify(saved).includes('token-of-'), 'tokens are encrypted in the database')
})

test('only free, read-only calls to Flipkart, and redirects are refused', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  await testKeys(one)
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url.split('?')[0]}`), [
    'GET https://api.flipkart.net/oauth-service/oauth/token',
    'POST https://api.flipkart.net/sellers/listings/v3/search',
  ])
  assert.ok(calls.every((c) => c.redirect === 'error' && c.signal))
  assert.deepEqual(JSON.parse(calls[1].body), { filters: {}, page_id: null })
})

test('keys and tokens never reach the browser, also when Flipkart repeats them in an error', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  const good = await testKeys(one)
  await saveKeys(one, 'app-one-1', 'wrong-secret')
  const bad = await testKeys(one).expect(200)
  assert.equal(bad.body.connection.status, 'error')
  assert.match(bad.body.connection.message, /did not accept these keys/)
  for (const res of [good, bad, await agent.get('/api/flipkart-api/connections')]) {
    for (const secret of ['secret-one', 'wrong-secret', 'app-one-1', 'token-of-', 'tokenEncrypted']) assert.ok(!res.text.includes(secret), secret)
  }
})

test('two accounts cannot use the same keys or the same Flipkart store', async () => {
  const [one, two] = [await addAccount(1), await addAccount(2)]
  await saveKeys(one, 'app-one-1', 'secret-one')
  await testKeys(one)
  await saveKeys(two, 'app-one-1', 'secret-one')
  calls = []
  let c = (await testKeys(two)).body.connection
  assert.equal(c.status, 'error')
  assert.match(c.message, /Flipkart 1 has the same Application ID/)
  assert.equal(calls.length, 0, 'Flipkart is not asked')
  // Another application, made by mistake while signed in to store 1.
  stores['app-one-b'] = { secret: 'secret-b', listings: ['LST-1A', 'LST-1B'] }
  await saveKeys(two, 'app-one-b', 'secret-b')
  c = (await testKeys(two)).body.connection
  assert.equal(c.status, 'error')
  assert.match(c.message, /already connected as Flipkart 1/)
  assert.equal((await list())[0].status, 'connected')
})

test('the same store tested on two accounts at the same moment never connects both', async () => {
  const [one, two] = [await addAccount(1), await addAccount(2)]
  stores['app-one-b'] = { secret: 'secret-b', listings: ['LST-1A', 'LST-1B'] }
  await saveKeys(one, 'app-one-1', 'secret-one')
  await saveKeys(two, 'app-one-b', 'secret-b')
  await Promise.all([testKeys(one), testKeys(two)])
  assert.ok((await list()).filter((c) => c.status === 'connected').length < 2)
})

test('replaced or removed keys end the old connection, and free the store for the right account', async () => {
  const [one, two] = [await addAccount(1), await addAccount(2)]
  await saveKeys(one, 'app-two-2', 'secret-two') // store 2's keys on account 1 by mistake
  await testKeys(one)
  await saveKeys(one, 'app-one-1', 'secret-one')
  assert.equal((await list())[0].status, 'not_connected')
  await saveKeys(two, 'app-two-2', 'secret-two')
  assert.equal((await testKeys(two)).body.connection.status, 'connected')
  await agent.delete(`/api/accounts/${two.id}/credentials`).expect(200)
  const c = (await list())[1]
  assert.deepEqual([c.status, c.keysSaved, c.listingCount], ['not_connected', false, null])
})

test('keys replaced while Flipkart is answering are not marked as tested', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  answer = async (url) => { if (url.includes('listings/v3/search')) await saveKeys(one, 'app-two-2', 'secret-two') }
  await testKeys(one).expect(409)
  assert.equal((await list())[0].status, 'not_connected')
})

test('no internet, an outage or too many requests keep a working connection', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  await testKeys(one)
  for (const [reply, message] of [
    [() => { throw new Error('secret-one') }, /Couldn't reach Flipkart/],
    [() => json(503, 'down'), /problem right now/],
    [() => json(429, {}), /too many requests/],
  ]) {
    answer = reply
    const res = await testKeys(one).expect(503)
    assert.match(res.body.error.message, message)
    assert.equal((await list())[0].status, 'connected')
  }
})

test('unexpected answers and refused access are shown as a failed test, never as signed out', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  for (const [reply, message] of [
    [() => json(200, '<html>'), /does not understand/],
    [() => json(200, { expires_in: 5 }), /does not understand/],
    [(url) => (url.includes('listings/v3/search') ? json(403, {}) : undefined), /does not let them read listings/],
    [(url) => (url.includes('listings/v3/search') ? json(401, {}) : undefined), /does not let them read listings/],
  ]) {
    answer = reply
    const { connection } = (await testKeys(one).expect(200)).body
    assert.equal(connection.status, 'error')
    assert.match(connection.message, message)
  }
})

test('an account without listings still connects', async () => {
  const [one, two] = [await addAccount(1), await addAccount(2)]
  for (const s of Object.values(stores)) s.listings = []
  await saveKeys(one, 'app-one-1', 'secret-one')
  await saveKeys(two, 'app-two-2', 'secret-two')
  await testKeys(one)
  await testKeys(two)
  assert.deepEqual((await list()).map((c) => [c.status, c.listingCount]), [['connected', 0], ['connected', 0]])
})

test('stops before Flipkart hourly limit, and counts only the last hour', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  await testKeys(one)
  const { HOURLY_LIMIT } = await import('../src/flipkartApi/client.js')
  await Connection().updateOne({}, { $set: { requestTimes: Array(HOURLY_LIMIT).fill(new Date()) } })
  calls = []
  await testKeys(one).expect(503)
  assert.equal(calls.length, 0)
  await Connection().updateOne({}, { $set: { requestTimes: Array(HOURLY_LIMIT).fill(new Date(Date.now() - HOUR - 1000)) } })
  assert.equal((await testKeys(one).expect(200)).body.connection.requestsLastHour, 2)
})

test('refuses Meesho, switched-off, unknown and keyless accounts', async () => {
  const [flipkart, meesho] = [await addAccount(1), await addAccount(2, 'Meesho')]
  await testKeys(flipkart).expect(400)
  await testKeys(meesho).expect(400)
  await agent.post(`/api/flipkart-api/connections/${meesho.id}/disconnect`).expect(400)
  await agent.post('/api/flipkart-api/connections/nope/test').expect(404)
  await agent.post(`/api/flipkart-api/connections/${new mongoose.Types.ObjectId()}/test`).expect(404)
  await saveKeys(flipkart, 'app-one-1', 'secret-one')
  await agent.patch(`/api/accounts/${flipkart.id}/status`).send({ status: 'inactive' }).expect(200)
  await testKeys(flipkart).expect(400)
  assert.equal(calls.length, 0)
})

test('disconnect forgets the token and keeps the keys; an expired token shows as expired', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  await testKeys(one)
  await Connection().updateOne({}, { $set: { tokenExpiresAt: new Date(Date.now() - 1000) } })
  assert.match((await list())[0].message, /expired/)
  await testKeys(one)
  const c = (await agent.post(`/api/flipkart-api/connections/${one.id}/disconnect`).expect(200)).body.connection
  assert.deepEqual([c.status, c.keysSaved], ['not_connected', true])
  assert.equal((await Connection().findOne().select('+tokenEncrypted')).tokenEncrypted, null)
})

test('a deleted seller account leaves nothing behind, and the account record itself is never changed', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  const was = await mongoose.model('SellerAccount').findById(one.id).select('+credentialsEncrypted').lean()
  await testKeys(one)
  assert.deepEqual(await mongoose.model('SellerAccount').findById(one.id).select('+credentialsEncrypted').lean(), was)
  await agent.delete(`/api/accounts/${one.id}`).expect(200)
  assert.deepEqual(await list(), [])
  assert.equal(await Connection().countDocuments(), 0)
})

test('an unexpected answer says what came back, without keys, tokens or listing values', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  const reading = (status, body) => (url) => (url.includes('listings/v3/search') ? json(status, body) : undefined)
  for (const [reply, expected] of [
    [reading(400, { errors: [{ severity: 'ERROR', code: 'BAD_INPUT', description: 'No access for app-one-1 token-of-app-one-1', path: 'x' }] }),
      /reading listings; status 400; .*fields \{errors list of 1: \{severity, code, description, path\}\}; Flipkart says: BAD_INPUT, No access for .*\[hidden\]/],
    [reading(404, '<html>secret-one</html>'), /reading listings; status 404; .*not JSON/],
    [reading(200, { response: { items: [{ sku: 'MY-SKU' }] } }), /status 200; .*fields \{response \{items list of 1: \{sku\}\}\}/],
    [reading(200, { listings: 'MY-SKU' }), /fields \{listings\}; listings: Expected (array|list)/i],
    [(url) => (url.includes('/oauth/') ? json(200, { access_token: 'token-of-app-one-1', 'secret-one': 1 }) : undefined), /sign-in; status 200; .*fields \{access_token, \[hidden\]\}/],
    [(url) => (url.includes('/oauth/') ? json(404, { error: 'x', error_description: 'secret-one' }) : undefined), /sign-in; status 404; .*x, \[hidden\]/],
  ]) {
    answer = reply
    const res = await testKeys(one).expect(200)
    assert.equal(res.body.connection.status, 'error')
    assert.match(res.body.connection.message, expected)
    for (const secret of ['secret-one', 'app-one-1', 'token-of-', 'MY-SKU']) assert.ok(!res.text.includes(secret), secret)
  }
})

test('empty or missing fields in the listings answer do not fail the test, and a long list says there is more', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  for (const [body, count, more] of [
    [{ listings: [] }, 0, false],
    [{ listings: [null, { listing_id: null }], has_more: null }, 2, false],
    [{ listings: [{ listing_id: 'LST-1' }], has_more: true }, 1, true],
  ]) {
    answer = (url) => (url.includes('listings/v3/search') ? json(200, body) : undefined)
    const { connection } = (await testKeys(one).expect(200)).body
    assert.deepEqual([connection.status, connection.listingCount, connection.moreListings], ['connected', count, more])
  }
})

test('no listing is saved, only one-way marks', async () => {
  const one = await addAccount(1)
  await saveKeys(one, 'app-one-1', 'secret-one')
  await testKeys(one)
  const saved = await Connection().findOne().select('+listingMarks').lean()
  assert.equal(saved.listingMarks.length, 2)
  for (const text of ['LST-1', 'SAME-SKU', 'FSN']) assert.ok(!JSON.stringify(saved).includes(text), text)
  assert.ok(!('listingMarks' in (await list())[0]))
})
