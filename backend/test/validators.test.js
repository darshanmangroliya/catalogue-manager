import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAccountSchema, updateAccountSchema, credentialsSchema } from '../src/validators/account.schemas.js'
import { setupSchema, loginSchema, changePasswordSchema } from '../src/validators/auth.schemas.js'
import { zodFields } from '../src/middleware/validate.js'

test('account: valid input is trimmed and normalised', () => {
  const r = createAccountSchema.parse({
    marketplace: 'Flipkart', storeName: '  Kanchi Weaves ', sellerId: 'FK-SELL-7A21C9',
    email: ' Seller@Example.com ', gstin: '29abcde1234f1z5', pickupPincode: '560034', phone: '',
  })
  assert.equal(r.storeName, 'Kanchi Weaves')
  assert.equal(r.email, 'seller@example.com')
  assert.equal(r.gstin, '29ABCDE1234F1Z5')
})

test('account: every bad field gets its own message', () => {
  const r = createAccountSchema.safeParse({ marketplace: 'Amazon', storeName: '', sellerId: 'bad id!', email: 'x', gstin: '123', pickupPincode: '12' })
  assert.equal(r.success, false)
  const f = zodFields(r.error)
  for (const k of ['marketplace', 'storeName', 'sellerId', 'email', 'gstin', 'pickupPincode']) assert.ok(f[k], `expected error for ${k}`)
})

test('account update: marketplace cannot be changed', () => {
  assert.equal(updateAccountSchema.safeParse({ marketplace: 'Meesho' }).success, false)
  assert.equal(updateAccountSchema.safeParse({ storeName: 'New name' }).success, true)
})

test('credentials need both values', () => {
  assert.equal(credentialsSchema.safeParse({ clientId: 'a' }).success, false)
  assert.equal(credentialsSchema.safeParse({ clientId: 'a', clientSecret: 'b' }).success, true)
})

test('auth: setup needs an 8+ character password and a valid email', () => {
  const f = zodFields(setupSchema.safeParse({ name: '', email: 'nope', password: 'short' }).error)
  assert.ok(f.name && f.email && f.password)
  assert.equal(setupSchema.safeParse({ name: 'Owner', email: 'o@example.com', password: 'longenough' }).success, true)
})

test('auth: login lowercases email and defaults remember to false', () => {
  const r = loginSchema.parse({ email: 'OWNER@Example.com ', password: 'x' })
  assert.equal(r.email, 'owner@example.com')
  assert.equal(r.remember, false)
})

test('auth: new password must differ from current', () => {
  const r = changePasswordSchema.safeParse({ currentPassword: 'same-pass', newPassword: 'same-pass' })
  assert.equal(r.success, false)
  assert.ok(zodFields(r.error).newPassword)
})

test('flipkart fees: a rate card is read as numbers, the last slab may have no limit', async () => {
  const { flipkartFeesSchema } = await import('../src/validators/builder.schemas.js')
  const zones = { local: '30', zonal: 45, national: 60 }
  const card = {
    commissionPct: '0', fixedFee: [{ upTo: 500, fee: '25' }, { upTo: null, fee: 60 }], collectionPct: 2,
    shipping: { first: zones, extra: zones }, weightKg: '0.5', gstOnFeesPct: 18, productGstPct: 5, tcsPct: 0.5, tdsPct: 0.1,
  }
  const r = flipkartFeesSchema.parse(card)
  assert.deepEqual(r.fixedFee, [{ upTo: 500, fee: 25 }, { upTo: null, fee: 60 }])
  assert.equal(r.shipping.first.local, 30)
  assert.equal(r.weightKg, 0.5)
  assert.equal(flipkartFeesSchema.safeParse({ ...card, commissionPct: 120 }).success, false)
  assert.equal(flipkartFeesSchema.safeParse({ ...card, weightKg: 0 }).success, false)
  assert.equal(flipkartFeesSchema.safeParse({ ...card, fixedFee: [] }).success, false)
})
