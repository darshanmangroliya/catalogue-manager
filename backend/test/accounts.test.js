import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import mongoose from 'mongoose'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'
import { decrypt } from '../src/services/crypto.service.js'

let app
let agent
before(async () => { app = await startTestApp() })
after(stopTestApp)
beforeEach(async () => {
  await clearDB()
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})

const fk = { marketplace: 'Flipkart', storeName: 'Kanchi Weaves', sellerId: 'FK-SELL-7A21C9', email: 'kanchi@example.com', gstin: '29abcde1234f1z5', pickupPincode: '560034' }
const ms = { marketplace: 'Meesho', storeName: 'Banaras Bazaar', sellerId: 'MS-SUP-448210', email: 'banaras@example.com' }

test('creates accounts with per-marketplace labels and unique IDs', async () => {
  const a = await agent.post('/api/accounts').send(fk)
  assert.equal(a.status, 201)
  assert.equal(a.body.account.label, 'Kanchi Weaves')
  assert.equal(a.body.account.gstin, '29ABCDE1234F1Z5')
  assert.equal(a.body.account.connection, 'csv_only')
  assert.equal(a.body.account.status, 'active')

  const b = await agent.post('/api/accounts').send({ ...fk, sellerId: 'FK-SELL-2', storeName: 'Silk Route' })
  assert.equal(b.body.account.label, 'Silk Route')
  assert.equal(b.body.account.accountNumber, 2)
  const c = await agent.post('/api/accounts').send(ms)
  assert.equal(c.body.account.label, 'Banaras Bazaar')
  assert.notEqual(a.body.account.id, b.body.account.id)

  assert.equal((await agent.get('/api/accounts')).body.accounts.length, 3)
  assert.equal((await agent.get('/api/accounts?marketplace=Meesho')).body.accounts.length, 1)
  assert.equal((await agent.get('/api/accounts?q=silk')).body.accounts.length, 1)
})

test('accounts added at the same moment each get their own number', async () => {
  await mongoose.model('SellerAccount').init() // the unique index on the number must exist for this check
  const add = (n) => agent.post('/api/accounts').send({ ...ms, sellerId: `MS-SUP-${n}`, storeName: `Store ${n}` })
  const results = await Promise.all([1, 2, 3, 4, 5].map(add))
  for (const r of results) assert.equal(r.status, 201, JSON.stringify(r.body))
  const numbers = results.map((r) => r.body.account.accountNumber).sort((a, b) => a - b)
  assert.deepEqual(numbers, [1, 2, 3, 4, 5])
})

test('rejects the same seller ID twice on one marketplace (any letter case)', async () => {
  await agent.post('/api/accounts').send(fk)
  const res = await agent.post('/api/accounts').send({ ...fk, sellerId: fk.sellerId.toLowerCase() })
  assert.equal(res.status, 409)
  assert.ok(res.body.error.fields.sellerId)
  // The same ID on the other marketplace is a different account and is allowed.
  assert.equal((await agent.post('/api/accounts').send({ ...fk, marketplace: 'Meesho' })).status, 201)
})

test('validates account fields', async () => {
  const res = await agent.post('/api/accounts').send({ marketplace: 'Amazon', storeName: '', sellerId: 'bad id!', email: 'x', gstin: '123', pickupPincode: '12' })
  assert.equal(res.status, 400)
  for (const k of ['marketplace', 'storeName', 'sellerId', 'email', 'gstin', 'pickupPincode']) assert.ok(res.body.error.fields[k], `expected error for ${k}`)
})

test('edits, deactivates and reactivates; marketplace cannot change', async () => {
  const id = (await agent.post('/api/accounts').send(fk)).body.account.id

  let res = await agent.patch(`/api/accounts/${id}`).send({ storeName: 'Kanchi Weaves Silk', notes: 'Main store' })
  assert.equal(res.status, 200)
  assert.equal(res.body.account.storeName, 'Kanchi Weaves Silk')

  assert.equal((await agent.patch(`/api/accounts/${id}`).send({ marketplace: 'Meesho' })).status, 400)

  res = await agent.patch(`/api/accounts/${id}/status`).send({ status: 'inactive' })
  assert.equal(res.body.account.status, 'inactive')
  assert.equal((await agent.get('/api/accounts?status=active')).body.accounts.length, 0)
  res = await agent.patch(`/api/accounts/${id}/status`).send({ status: 'active' })
  assert.equal(res.body.account.status, 'active')
})

test('stores credentials encrypted and never returns them', async () => {
  const id = (await agent.post('/api/accounts').send(fk)).body.account.id

  let res = await agent.put(`/api/accounts/${id}/credentials`).send({ clientId: 'my-app-id-12345', clientSecret: 'top-secret-value' })
  assert.equal(res.status, 200)
  assert.equal(res.body.account.credentials.configured, true)
  assert.equal(res.body.account.credentials.clientIdHint, 'my••••45')
  const text = JSON.stringify(res.body) + JSON.stringify((await agent.get(`/api/accounts/${id}`)).body)
  assert.ok(!text.includes('top-secret-value'))
  assert.ok(!text.includes('my-app-id-12345'))

  const raw = await mongoose.connection.collection('selleraccounts').findOne({ _id: new mongoose.Types.ObjectId(id) })
  assert.ok(!raw.credentialsEncrypted.includes('top-secret-value'))
  assert.equal(decrypt(raw.credentialsEncrypted, process.env.CREDENTIALS_KEY).clientSecret, 'top-secret-value')

  res = await agent.delete(`/api/accounts/${id}/credentials`)
  assert.equal(res.body.account.credentials.configured, false)
})

test('check connection reports CSV mode and records the time', async () => {
  const id = (await agent.post('/api/accounts').send(ms)).body.account.id
  const res = await agent.post(`/api/accounts/${id}/check-connection`)
  assert.equal(res.status, 200)
  assert.equal(res.body.result.ok, true)
  assert.ok(res.body.account.lastCheckedAt)
})

test('unknown or malformed IDs return 404', async () => {
  assert.equal((await agent.get('/api/accounts/not-an-id')).status, 404)
  assert.equal((await agent.get(`/api/accounts/${new mongoose.Types.ObjectId()}`)).status, 404)
})

test('deletes an unused account; imported listings only with consent; accounts with app listings are kept', async () => {
  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  const a = (await agent.post('/api/accounts').send(fk)).body.account
  assert.deepEqual((await agent.get(`/api/accounts/${a.id}/usage`)).body.usage, { madeHere: 0, madeListings: 0, batches: 0, imported: 0 })
  assert.equal((await agent.delete(`/api/accounts/${a.id}`)).status, 200)
  assert.equal((await agent.get(`/api/accounts/${a.id}`)).status, 404)

  const b = (await agent.post('/api/accounts').send(fk)).body.account
  await AccountCatalogue.create({ account: b.id, marketplace: 'Flipkart', sellerSku: 'OLD-1', source: 'imported' })
  let res = await agent.delete(`/api/accounts/${b.id}`)
  assert.equal(res.status, 409)
  assert.match(res.body.error.message, /1 imported listing/)
  res = await agent.delete(`/api/accounts/${b.id}?removeListings=true`)
  assert.equal(res.status, 200)
  assert.equal(res.body.removedListings, 1)
  assert.equal(await AccountCatalogue.countDocuments({ account: b.id }), 0)

  const c = (await agent.post('/api/accounts').send(fk)).body.account
  await AccountCatalogue.create({ account: c.id, marketplace: 'Flipkart', sellerSku: 'APP-1', source: 'app' })
  res = await agent.delete(`/api/accounts/${c.id}?removeListings=true`)
  assert.equal(res.status, 409)
  assert.match(res.body.error.message, /Switch it off/)
  assert.equal((await agent.get(`/api/accounts/${c.id}`)).status, 200)
})

test('start-up: accounts with old "Flipkart Account 1" labels get their store names, and it never throws', async () => {
  const SellerAccount = (await import('../src/models/SellerAccount.js')).default
  const a = (await agent.post('/api/accounts').send(fk)).body.account
  await SellerAccount.collection.updateOne({ _id: new mongoose.Types.ObjectId(a.id) }, { $set: { label: 'Flipkart Account 1' } })
  assert.equal(await SellerAccount.useStoreNamesAsLabels(), 1)
  assert.equal((await agent.get(`/api/accounts/${a.id}`)).body.account.label, 'Kanchi Weaves')
  assert.equal(await SellerAccount.useStoreNamesAsLabels(), 0) // nothing left to change
})
