import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import mongoose from 'mongoose'
import { startTestApp, stopTestApp, clearDB, owner, testImage } from './helpers.js'
import { DEMO_ACCOUNTS } from '../src/scripts/demo-data/accounts.js'
import SellerAccount from '../src/models/SellerAccount.js'
import Catalogue from '../src/models/Catalogue.js'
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

const sample = (await import('node:fs')).default
const sarees = JSON.parse(sample.readFileSync(new URL('../src/scripts/demo-data/sarees.json', import.meta.url), 'utf8'))

const catalogueWith = async (sku, photoName) => {
  const c = (await agent.post('/api/catalogues').send({ product: { name: 'Some saree name', sku } })).body.catalogue
  await agent.post(`/api/catalogues/${c.id}/images`).attach('images', await testImage({ colour: 'teal' }), photoName)
  return c
}

test('clear demo data: removes only seeded accounts and sarees', async () => {
  const { findDemoAccounts, findDemoCatalogues, clearDemoData } = await import('../src/scripts/clear-demo-data.js')
  const d = DEMO_ACCOUNTS[0]
  const demoAcc = (await agent.post('/api/accounts').send({ marketplace: d.marketplace, storeName: d.storeName, sellerId: d.sellerId, email: d.email })).body.account
  const myAcc = (await agent.post('/api/accounts').send({ marketplace: 'Flipkart', storeName: 'Mine', sellerId: 'MY-REAL-1', email: 'me@example.com' })).body.account

  const demoCat = await catalogueWith(sarees[0].sku, 'sample-1.jpg')
  const mineSameSku = await catalogueWith(sarees[1].sku, 'my-photo.jpg') // a sample SKU, but your own photo: kept
  const mine = await catalogueWith('MY-SAREE-01', 'sample-1.jpg') // your SKU: kept

  await agent.post('/api/listings').send({ accountId: myAcc.id, sellerSku: 'X-1', catalogueId: demoCat.id })
  await agent.post('/api/listings').send({ accountId: demoAcc.id, sellerSku: 'X-2', catalogueId: mine.id })
  await agent.post('/api/listings').send({ accountId: myAcc.id, sellerSku: 'X-3', catalogueId: mine.id })

  const accounts = await findDemoAccounts()
  const catalogues = await findDemoCatalogues()
  assert.deepEqual(accounts.map((a) => a.id), [demoAcc.id])
  assert.deepEqual(catalogues.map((c) => c.id), [demoCat.id])

  const r = await clearDemoData({ accounts, catalogues })
  assert.deepEqual(r, { accounts: 1, catalogues: 1, listings: 2 })
  assert.deepEqual((await SellerAccount.find()).map((a) => a.id), [myAcc.id])
  assert.deepEqual((await Catalogue.find().sort({ createdAt: 1 })).map((c) => c.id), [mineSameSku.id, mine.id])
  assert.equal(await AccountCatalogue.countDocuments(), 1)
})
