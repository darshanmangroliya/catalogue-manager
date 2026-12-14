// Shared API plumbing that every route relies on: the error shape the website reads ({ error: { message, fields } }),
// the request checks (Zod), and the escaping of template column names stored in MongoDB maps.
// These need no database.
import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { z } from 'zod'
import ApiError from '../src/utils/ApiError.js'
import { errorHandler, notFound } from '../src/middleware/errorHandler.js'
import validate, { zodFields } from '../src/middleware/validate.js'
import { fromMap, fromMapKey, toMap, toMapKey } from '../src/utils/mapKeys.js'

// A tiny stand-in for Express's response object.
function fakeRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
  }
}
const handle = (err) => {
  const res = fakeRes()
  const quiet = console.error
  console.error = () => {} // 500s are logged for the terminal; keep the test output clean
  try { errorHandler(err, {}, res, () => {}) } finally { console.error = quiet }
  return res
}

test('ApiError helpers carry the HTTP status and the per-field messages', () => {
  assert.equal(ApiError.badRequest('Bad', { sku: 'SKU is required' }).status, 400)
  assert.deepEqual(ApiError.badRequest('Bad', { sku: 'SKU is required' }).fields, { sku: 'SKU is required' })
  assert.equal(ApiError.unauthorized().status, 401)
  assert.equal(ApiError.unauthorized().message, 'Please sign in to continue.')
  assert.equal(ApiError.forbidden().status, 403)
  assert.equal(ApiError.notFound().status, 404)
  assert.equal(ApiError.conflict('Taken').status, 409)
  assert.equal('fields' in ApiError.notFound(), false)
})

test('an ApiError reaches the website with its own status, message and fields', () => {
  const res = handle(ApiError.conflict('Seller ID already added.', { sellerId: 'Already added' }))
  assert.equal(res.statusCode, 409)
  assert.deepEqual(res.body, { error: { message: 'Seller ID already added.', fields: { sellerId: 'Already added' } } })
})

test('a database validation error becomes 400 with a message per field', () => {
  const err = new mongoose.Error.ValidationError()
  err.addError('price', new mongoose.Error.ValidatorError({ message: 'Price must be more than 0', path: 'price' }))
  const res = handle(err)
  assert.equal(res.statusCode, 400)
  assert.deepEqual(res.body.error, { message: 'Price must be more than 0', fields: { price: 'Price must be more than 0' } })
})

test('a malformed id is a plain 404, and a duplicate key names the field that clashed', () => {
  const cast = handle(new mongoose.Error.CastError('ObjectId', 'not-an-id', '_id'))
  assert.equal(cast.statusCode, 404)
  assert.equal(cast.body.error.message, 'Not found.')

  const dup = handle(Object.assign(new Error('E11000 duplicate key'), { code: 11000, keyPattern: { account: 1, sellerSkuKey: 1 } }))
  assert.equal(dup.statusCode, 409)
  assert.equal(dup.body.error.message, 'This sellerSkuKey is already in use.')
  assert.deepEqual(dup.body.error.fields, { sellerSkuKey: 'This sellerSkuKey is already in use.' })
})

test('broken JSON is a 400, and an unexpected crash never shows its internal message', () => {
  const json = handle(Object.assign(new SyntaxError('Unexpected token'), { type: 'entity.parse.failed', status: 400 }))
  assert.equal(json.statusCode, 400)
  assert.equal(json.body.error.message, 'Request body is not valid JSON.')

  const crash = handle(new Error('connect ECONNREFUSED 127.0.0.1:27017 secret-path'))
  assert.equal(crash.statusCode, 500)
  assert.match(crash.body.error.message, /^Something went wrong on the server/)
  assert.doesNotMatch(crash.body.error.message, /ECONNREFUSED|secret-path/)

  // A 500 the app raised on purpose keeps its (safe) message.
  const own = handle(new ApiError(503, 'The database is not connected yet.'))
  assert.equal(own.statusCode, 503)
  assert.equal(own.body.error.message, 'The database is not connected yet.')
})

test('an unknown API route is a 404 that names the route', () => {
  let passed
  notFound({ method: 'GET', originalUrl: '/api/nope' }, fakeRes(), (err) => { passed = err })
  assert.equal(passed.status, 404)
  assert.equal(passed.message, 'No API route for GET /api/nope')
})

test('validate: cleans the body, puts the query in validQuery, and reports each bad field once', () => {
  const mw = validate({
    body: z.object({ storeName: z.string().trim().min(1, 'Store name is required'), status: z.string().default('active') }),
    query: z.object({ page: z.coerce.number().int().min(1).default(1) }),
  })
  const req = { body: { storeName: '  Kanchi Weaves ' }, query: { page: '3' } }
  let error = 'not called'
  mw(req, {}, (err) => { error = err })
  assert.equal(error, undefined)
  assert.deepEqual(req.body, { storeName: 'Kanchi Weaves', status: 'active' })
  assert.deepEqual(req.validQuery, { page: 3 })

  const bad = { body: { storeName: '   ' }, query: {} }
  mw(bad, {}, (err) => { error = err })
  assert.equal(error.status, 400)
  assert.equal(error.message, 'Store name is required')
  assert.deepEqual(error.fields, { storeName: 'Store name is required' })
})

test('zodFields: nested paths are joined with dots, and only the first message per field is kept', () => {
  const schema = z.object({ groups: z.array(z.object({ rows: z.array(z.object({ price: z.number({ error: 'Price is required' }).positive('Price must be more than 0') })) })) })
  const { error } = schema.safeParse({ groups: [{ rows: [{ price: 5 }, {}] }] })
  assert.deepEqual(zodFields(error), { 'groups.0.rows.1.price': 'Price is required' })
})

test('template column names with dots, dollars or percent signs survive a round trip through MongoDB', () => {
  for (const name of ['Pkg. Length', '$Price', '100% Silk', 'a.b.$c%2E']) {
    assert.doesNotMatch(toMapKey(name), /[.$]/)
    assert.equal(fromMapKey(toMapKey(name)), name)
  }
  const values = { 'Pkg. Length': '35', 'Brand Name': 'Trendsphere' }
  assert.deepEqual(fromMap(new Map(Object.entries(toMap(values)))), values)
  assert.deepEqual(fromMap(toMap(values)), values)
  assert.deepEqual(fromMap(undefined), {})
})
