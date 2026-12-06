import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'

let app
before(async () => { app = await startTestApp() })
after(stopTestApp)
beforeEach(clearDB)

test('fresh install asks for setup, then creates the owner and signs in', async () => {
  let res = await request(app).get('/api/auth/status')
  assert.equal(res.body.setupRequired, true)

  const agent = request.agent(app)
  res = await agent.post('/api/auth/setup').send(owner)
  assert.equal(res.status, 201)
  assert.equal(res.body.user.email, owner.email)
  assert.equal(res.body.user.passwordHash, undefined)
  const cookie = res.headers['set-cookie'][0]
  assert.match(cookie, /cm_token=/)
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /SameSite=Strict/)

  res = await agent.get('/api/auth/me')
  assert.equal(res.status, 200)
  assert.equal(res.body.user.name, owner.name)

  res = await request(app).get('/api/auth/status')
  assert.equal(res.body.setupRequired, false)
})

test('setup is refused once an owner exists', async () => {
  await request(app).post('/api/auth/setup').send(owner)
  const res = await request(app).post('/api/auth/setup').send({ ...owner, email: 'other@example.com' })
  assert.equal(res.status, 403)
})

test('setup validates fields', async () => {
  const res = await request(app).post('/api/auth/setup').send({ name: '', email: 'nope', password: 'short' })
  assert.equal(res.status, 400)
  assert.ok(res.body.error.fields.name)
  assert.ok(res.body.error.fields.email)
  assert.ok(res.body.error.fields.password)
})

test('login works with the right password only', async () => {
  await request(app).post('/api/auth/setup').send(owner)

  let res = await request(app).post('/api/auth/login').send({ email: owner.email, password: 'wrong-password' })
  assert.equal(res.status, 401)
  assert.equal(res.body.error.message, 'Invalid email or password.')

  res = await request(app).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'whatever1' })
  assert.equal(res.status, 401)

  res = await request(app).post('/api/auth/login').send({ email: 'OWNER@example.com ', password: owner.password, remember: true })
  assert.equal(res.status, 200)
  assert.match(res.headers['set-cookie'][0], /Expires=/)
})

test('protected routes need a session; logout clears it', async () => {
  assert.equal((await request(app).get('/api/auth/me')).status, 401)
  assert.equal((await request(app).get('/api/accounts')).status, 401)

  const agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
  assert.equal((await agent.post('/api/auth/logout')).status, 200)
  assert.equal((await agent.get('/api/auth/me')).status, 401)
})

test('bearer token works; a tampered token does not', async () => {
  const res = await request(app).post('/api/auth/setup').send(owner)
  const token = res.headers['set-cookie'][0].match(/cm_token=([^;]+)/)[1]
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status, 200)
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}x`)).status, 401)
})

test('changing the password signs out other sessions', async () => {
  const a = request.agent(app)
  const b = request.agent(app)
  await a.post('/api/auth/setup').send(owner)
  await b.post('/api/auth/login').send({ email: owner.email, password: owner.password })

  let res = await a.post('/api/auth/change-password').send({ currentPassword: 'wrong', newPassword: 'new-password-1' })
  assert.equal(res.status, 400)
  assert.ok(res.body.error.fields.currentPassword)

  res = await a.post('/api/auth/change-password').send({ currentPassword: owner.password, newPassword: 'new-password-1' })
  assert.equal(res.status, 200)

  assert.equal((await a.get('/api/auth/me')).status, 200) // this browser got a fresh cookie
  assert.equal((await b.get('/api/auth/me')).status, 401) // the other one is signed out

  res = await request(app).post('/api/auth/login').send({ email: owner.email, password: 'new-password-1' })
  assert.equal(res.status, 200)
})

test('profile update', async () => {
  const agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
  const res = await agent.patch('/api/auth/me').send({ name: 'Trendsphere Owner' })
  assert.equal(res.status, 200)
  assert.equal(res.body.user.name, 'Trendsphere Owner')
})

test('unknown API route returns JSON 404', async () => {
  const res = await request(app).get('/api/nope')
  assert.equal(res.status, 404)
  assert.ok(res.body.error.message)
})
