// New Catalogue drafts: "Save as draft" keeps the wizard so it can be finished later. Saving the same draft again
// updates it (never a second copy); the list leaves the contents out.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'

let app
let agent
before(async () => { app = await startTestApp() })
after(stopTestApp)
beforeEach(async () => {
  await clearDB()
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})

const state = {
  step: 3,
  platforms: ['Meesho', 'Flipkart'],
  accountIds: ['a1', 'a2'],
  types: { Meesho: 'new', Flipkart: 'existing' },
  existing: { Flipkart: 'b1' },
  designs: [{ key: 'k', productName: 'Peacock Saree', price: '899', mrp: '2499', extra: { Fabric: 'Art Silk' }, colours: [{ key: 'c', sku: 'PEACOCK 001', images: ['https://res.cloudinary.com/x/1.jpg'], extra: { Color: 'Blue' } }] }],
}
const body = { name: 'Peacock Saree', state, summary: { step: 3, platforms: ['Meesho', 'Flipkart'], types: { Meesho: 'new', Flipkart: 'existing' }, accountIds: ['a1', 'a2'], sarees: 1 } }

test('a draft is saved, listed without its contents, opened, saved again in place and deleted', async () => {
  const made = await agent.post('/api/catalogue-drafts').send(body)
  assert.equal(made.status, 201)
  const { id } = made.body.draft
  assert.equal(made.body.draft.summary.types.Flipkart, 'existing')

  const list = await agent.get('/api/catalogue-drafts')
  assert.equal(list.body.drafts.length, 1)
  assert.equal(list.body.drafts[0].state, undefined)

  const one = await agent.get(`/api/catalogue-drafts/${id}`)
  assert.deepEqual(one.body.draft.state, state)

  const again = await agent.put(`/api/catalogue-drafts/${id}`).send({ ...body, name: 'Peacock Saree v2', state: { ...state, step: 4 } })
  assert.equal(again.status, 200)
  assert.equal((await agent.get('/api/catalogue-drafts')).body.drafts.length, 1)
  assert.equal((await agent.get(`/api/catalogue-drafts/${id}`)).body.draft.state.step, 4)

  assert.equal((await agent.delete(`/api/catalogue-drafts/${id}`)).status, 200)
  assert.equal((await agent.get(`/api/catalogue-drafts/${id}`)).status, 404)
})

test('a draft needs a name and a state, and only known platforms and types', async () => {
  assert.equal((await agent.post('/api/catalogue-drafts').send({ state })).status, 400)
  assert.equal((await agent.post('/api/catalogue-drafts').send({ name: 'x' })).status, 400)
  assert.equal((await agent.post('/api/catalogue-drafts').send({ ...body, summary: { ...body.summary, platforms: ['Amazon'] } })).status, 400)
  assert.equal((await agent.post('/api/catalogue-drafts').send({ ...body, summary: { ...body.summary, types: { Meesho: 'old' } } })).status, 400)
  assert.equal((await agent.get('/api/catalogue-drafts/not-an-id')).status, 404)
})

test('drafts need a signed-in user', async () => {
  assert.equal((await request(app).get('/api/catalogue-drafts')).status, 401)
  assert.equal((await request(app).post('/api/catalogue-drafts').send(body)).status, 401)
})
