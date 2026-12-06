import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { encrypt, decrypt, mask } from '../src/services/crypto.service.js'

const key = crypto.randomBytes(32).toString('hex')

test('encrypts and decrypts credentials', () => {
  const secret = { clientId: 'app-123', clientSecret: 's3cr3t' }
  const payload = encrypt(secret, key)
  assert.match(payload, /^v1:/)
  assert.ok(!payload.includes('s3cr3t'))
  assert.deepEqual(decrypt(payload, key), secret)
})

test('same input encrypts differently each time (random IV)', () => {
  assert.notEqual(encrypt({ a: 1 }, key), encrypt({ a: 1 }, key))
})

test('rejects a wrong key or tampered value', () => {
  const payload = encrypt({ a: 1 }, key)
  assert.throws(() => decrypt(payload, crypto.randomBytes(32).toString('hex')))
  const parts = payload.split(':')
  parts[3] = Buffer.from('tampered').toString('base64')
  assert.throws(() => decrypt(parts.join(':'), key))
})

test('mask hides all but the edges', () => {
  assert.equal(mask('abcdefghij'), 'ab••••ij')
  assert.equal(mask('abc'), '••••••')
  assert.equal(mask(''), null)
})
