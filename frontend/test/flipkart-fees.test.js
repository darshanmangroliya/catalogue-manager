// Flipkart bank settlement helper on New Catalogue.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_FEES, fixedFeeFor, normaliseFees, priceForSettlement, settlement, shippingFor } from '../src/utils/flipkartFees.js'

const fees = normaliseFees(DEFAULT_FEES)

test('fixed fee follows the price slabs, with no limit on the last one', () => {
  assert.deepEqual([1, 300, 301, 500, 999, 1000, 1001, 25000].map((p) => fixedFeeFor(p, fees)), [20, 20, 25, 25, 35, 35, 60, 60])
})

test('shipping: first 0.5 kg, then each further 0.5 kg or part of it', () => {
  assert.equal(shippingFor('national', fees, 0.3), 60)
  assert.equal(shippingFor('national', fees, 0.5), 60)
  assert.equal(shippingFor('national', fees, 0.51), 85)
  assert.equal(shippingFor('local', fees, 1.2), 60)
})

test('settlement line by line for a ₹799 saree sent across India', () => {
  const s = settlement(799, fees, 'national')
  // fees: 0 commission + 35 fixed + 15.98 collection + 60 shipping = 110.98; GST 18% = 19.98
  // taxable 799 / 1.05 = 760.95; TCS 0.5% = 3.80; TDS 0.1% = 0.76
  assert.deepEqual(s, { price: 799, commission: 0, fixed: 35, collection: 15.98, shipping: 60, gstOnFees: 19.98, tcs: 3.8, tds: 0.76, bank: 663.48 })
  assert.ok(settlement(799, fees, 'local').bank > settlement(799, fees, 'zonal').bank)
  assert.equal(settlement('', fees), null)
  assert.equal(settlement(0, fees), null)
})

test('price for a wanted settlement is the lowest whole price that reaches it', () => {
  const p = priceForSettlement(663.48, fees, 'national')
  assert.equal(p, 799)
  assert.ok(settlement(p - 1, fees, 'national').bank < 663.48)
  // Just above a slab the fixed fee jumps, so ₹301 can settle less than ₹300: the lowest price that reaches it wins.
  const at300 = settlement(300, fees, 'national').bank
  assert.equal(priceForSettlement(at300, fees, 'national'), 300)
})

test('saved settings fill in missing parts from the defaults and keep an open last slab', () => {
  const n = normaliseFees({ commissionPct: '5', fixedFee: [{ upTo: 500, fee: 10 }, { upTo: 200, fee: 5 }], shipping: { first: { local: 0 } }, weightKg: 'x' })
  assert.equal(n.commissionPct, 5)
  assert.deepEqual(n.fixedFee, [{ upTo: 200, fee: 5 }, { upTo: 500, fee: 10 }, { upTo: null, fee: 10 }])
  assert.deepEqual(n.shipping.first, { local: 0, zonal: 45, national: 60 })
  assert.equal(n.weightKg, 0.5)
  assert.deepEqual(normaliseFees(null), normaliseFees(DEFAULT_FEES))
})
