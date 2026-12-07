import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import mongoose from 'mongoose'
import { startTestApp, stopTestApp, clearDB, owner, fullProduct } from './helpers.js'

let app
let agent
before(async () => { app = await startTestApp() })
after(stopTestApp)
beforeEach(async () => {
  await clearDB()
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})

const names = (res) => res.body.categories.map((c) => c.name)

test('starts with Jamdani, Jacquard (Banarasi Silk) and 3D, added only once', async () => {
  let res = await agent.get('/api/saree-categories')
  assert.equal(res.status, 200)
  assert.deepEqual(names(res).sort(), ['3D', 'Jacquard (Banarasi Silk)', 'Jamdani'].sort())

  // Deleting a starter category does not bring it back.
  const jamdani = res.body.categories.find((c) => c.name === 'Jamdani')
  assert.equal((await agent.delete(`/api/saree-categories/${jamdani.id}`)).status, 200)
  res = await agent.get('/api/saree-categories')
  assert.equal(res.body.categories.length, 2)
  assert.ok(!names(res).includes('Jamdani'))
})

test('adds, edits and lists a new category with its common details', async () => {
  await agent.get('/api/saree-categories')
  let res = await agent.post('/api/saree-categories').send({
    name: '  Kanjivaram ',
    description: 'Pure silk',
    details: [{ label: 'Fabric', value: 'Silk' }, { label: 'Saree length', value: '5.5 m' }],
  })
  assert.equal(res.status, 201)
  const cat = res.body.category
  assert.equal(cat.name, 'Kanjivaram')
  assert.equal(cat.active, true)
  assert.equal(cat.details.length, 2)
  assert.equal(cat.productCount, 0)

  res = await agent.patch(`/api/saree-categories/${cat.id}`).send({ name: 'Kanjivaram Silk', active: false, details: [{ label: 'Fabric', value: 'Pure Silk' }] })
  assert.equal(res.status, 200)
  assert.equal(res.body.category.name, 'Kanjivaram Silk')
  assert.equal(res.body.category.active, false)
  assert.deepEqual(res.body.category.details, [{ label: 'Fabric', value: 'Pure Silk' }])

  assert.equal((await agent.get(`/api/saree-categories/${cat.id}`)).body.category.name, 'Kanjivaram Silk')
  assert.equal((await agent.get('/api/saree-categories')).body.categories.length, 4)
})

test('rejects duplicate names (any letter case) and bad input', async () => {
  await agent.get('/api/saree-categories')
  let res = await agent.post('/api/saree-categories').send({ name: 'jamdani' })
  assert.equal(res.status, 409)
  assert.ok(res.body.error.fields.name)

  res = await agent.post('/api/saree-categories').send({ name: '', details: [{ label: 'Fabric' }, { label: 'fabric' }] })
  assert.equal(res.status, 400)
  assert.ok(res.body.error.fields.name)

  const threeD = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === '3D')
  res = await agent.patch(`/api/saree-categories/${threeD.id}`).send({ name: 'JAMDANI' })
  assert.equal(res.status, 409)
  // Changing only the letter case of its own name is fine.
  assert.equal((await agent.patch(`/api/saree-categories/${threeD.id}`).send({ name: '3d' })).status, 200)
})

test('a category used by sarees cannot be deleted', async () => {
  const cat = (await agent.get('/api/saree-categories')).body.categories[0]
  const created = await agent.post('/api/products').send(fullProduct)
  assert.equal(created.status, 201, JSON.stringify(created.body))
  await mongoose.model('Product').updateOne({}, { sareeCategory: cat.id })

  const res = await agent.delete(`/api/saree-categories/${cat.id}`)
  assert.equal(res.status, 409)
  assert.match(res.body.error.message, /used by 1 saree/)
  assert.equal((await agent.get('/api/saree-categories')).body.categories.find((c) => c.id === cat.id).productCount, 1)
})

test('needs sign-in and answers 404 for unknown ids', async () => {
  assert.equal((await request(app).get('/api/saree-categories')).status, 401)
  assert.equal((await agent.get('/api/saree-categories/not-an-id')).status, 404)
  assert.equal((await agent.delete(`/api/saree-categories/${new mongoose.Types.ObjectId()}`)).status, 404)
})
