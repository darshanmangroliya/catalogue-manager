// Duplicate detection rules, tested without a database (pure functions).
import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DUP,
  buildAccountContext,
  checkPair,
  looseSku,
  phashDistance,
  splitHash,
  titleSimilarity,
} from '../src/services/duplicate.service.js'
import { mapListingStatus } from '../src/services/listingImport.service.js'
import { hammingDistance } from '../src/services/image.service.js'

let n = 0
const oid = () => (++n).toString(16).padStart(24, '0')

const fk1 = { _id: oid(), label: 'Flipkart Account 1', marketplace: 'Flipkart' }
const fk2 = { _id: oid(), label: 'Flipkart Account 2', marketplace: 'Flipkart' }

const catalogue = (sku, name = 'Kanjivaram Pure Silk Saree Maroon Zari', status = 'Ready') => ({
  _id: oid(),
  catalogueCode: `CAT-${n}`,
  status,
  product: { _id: oid(), sku, name },
})
const listing = (account, data) => ({ _id: oid(), account: account._id, status: 'Uploaded', source: 'imported', catalogue: null, listingId: null, title: null, ...data })
const img = (phash, sha256 = `sha-${phash}`) => ({ phash, sha256, hash: splitHash(phash) })

test('engine: nothing in the account → New Catalogue / Allow', () => {
  const cat = catalogue('SR-KNJ-001')
  const row = checkPair(cat, [], buildAccountContext(fk1, []))
  assert.equal(row.status, DUP.NEW)
  assert.equal(row.action, 'Allow')
  assert.equal(row.canUpload, true)
})

test('engine: seller SKU equal to the internal SKU (any case) → Already Exists / Block', () => {
  const cat = catalogue('SR-KNJ-001')
  const ctx = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'sr-knj-001', listingId: 'LST1' })])
  const row = checkPair(cat, [], ctx)
  assert.equal(row.status, DUP.EXISTS)
  assert.equal(row.action, 'Block')
  assert.match(row.matchedBy, /Internal SKU \+ Listing ID/)
  assert.equal(row.canUpload, false)
})

test('engine: each account is checked on its own', () => {
  const cat = catalogue('SR-KNJ-001')
  const inFk1 = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'SR-KNJ-001' })])
  const inFk2 = buildAccountContext(fk2, [])
  assert.equal(checkPair(cat, [], inFk1).status, DUP.EXISTS)
  assert.equal(checkPair(cat, [], inFk2).status, DUP.NEW)
})

test('engine: a listing linked to the catalogue blocks even with a different seller SKU', () => {
  const cat = catalogue('SR-KNJ-001')
  const ctx = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'OLD-SKU-9', catalogue: cat._id, listingId: 'LST9' })])
  const row = checkPair(cat, [], ctx)
  assert.equal(row.status, DUP.EXISTS)
  assert.match(row.reasons.join(), /Linked listing LST9/)
})

test('engine: a failed attempt that never went live can be retried', () => {
  const cat = catalogue('SR-KNJ-001')
  const ctx = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'SR-KNJ-001', catalogue: cat._id, status: 'Failed', source: 'app' })])
  const row = checkPair(cat, [], ctx)
  assert.equal(row.status, DUP.NEW)
  assert.match(row.detail, /Failed/)
})

test('engine: a pending upload blocks (prevents a second upload while the first is in progress)', () => {
  const cat = catalogue('SR-KNJ-001')
  const ctx = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'SR-KNJ-001', catalogue: cat._id, status: 'Pending', source: 'app' })])
  assert.equal(checkPair(cat, [], ctx).status, DUP.EXISTS)
})

test('engine: a seller SKU that differs only in symbols is a possible duplicate, not a block', () => {
  const cat = catalogue('SR-KNJ-001')
  const ctx = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'sr_knj_001' })])
  const row = checkPair(cat, [], ctx)
  assert.equal(row.status, DUP.POSSIBLE)
  assert.equal(row.action, 'Review')
  assert.equal(row.matches.length, 1)
  assert.match(row.matches[0].key, /^listing:/)
})

test('engine: similar names alone never block; a strong title match only warns', () => {
  const cat = catalogue('SR-KNJ-001', 'Kanjivaram Pure Silk Saree Maroon Zari Border')
  const ctx = buildAccountContext(fk1, [
    listing(fk1, { sellerSku: 'X-1', title: "Women's Kanjivaram Pure Silk Saree with Maroon Zari Border" }),
    listing(fk1, { sellerSku: 'X-2', title: 'Banarasi Georgette Saree Teal' }),
  ])
  const row = checkPair(cat, [], ctx)
  assert.equal(row.status, DUP.POSSIBLE)
  assert.equal(row.matches.length, 1)
  assert.match(row.matches[0].reasons[0], /Similar title/)
})

test('engine: a near-identical photo of another catalogue listed in the account → Possible Duplicate', () => {
  const cat = catalogue('SR-KNJ-002')
  const other = catalogue('SR-KNJ-001')
  const ctx = buildAccountContext(
    fk1,
    [listing(fk1, { sellerSku: 'SR-KNJ-001', catalogue: other._id, source: 'app', listingId: 'LST1' })],
    [{ catalogue: other._id, phash: 'f0f0f0f0f0f0f0f0', sha256: 'aaa' }],
  )
  const row = checkPair(cat, [img('f0f0f0f0f0f0f0f3')], ctx) // 2 bits different
  assert.equal(row.status, DUP.POSSIBLE)
  assert.equal(row.matches[0].kind, 'catalogue')
  assert.equal(row.matches[0].score, 97)

  // Same photo file → "Exact same photo", still only a warning.
  const exact = checkPair(cat, [img('0000000000000000', 'aaa')], ctx)
  assert.equal(exact.status, DUP.POSSIBLE)
  assert.match(exact.matches[0].reasons[0], /Exact same photo/)

  // A different photo (many bits apart) is not flagged.
  assert.equal(checkPair(cat, [img('0f0f0f0f0f0f0f0f')], ctx).status, DUP.NEW)
})

test('engine: photos of catalogues in OTHER accounts are ignored', () => {
  const cat = catalogue('SR-KNJ-002')
  const other = catalogue('SR-KNJ-001')
  const ctx = buildAccountContext(fk2, [], [{ catalogue: other._id, phash: 'f0f0f0f0f0f0f0f0', sha256: 'aaa' }])
  assert.equal(checkPair(cat, [img('f0f0f0f0f0f0f0f0', 'aaa')], ctx).status, DUP.NEW)
})

test('engine: manual decisions resolve possible duplicates', () => {
  const cat = catalogue('SR-KNJ-001')
  const l = listing(fk1, { sellerSku: 'SR_KNJ_001' })
  const ctx = buildAccountContext(fk1, [l])
  const key = `listing:${l._id}`

  const different = checkPair(cat, [], ctx, new Map([[key, { _id: oid(), decision: 'different' }]]))
  assert.equal(different.status, DUP.NEW)
  assert.equal(different.manual, true)

  const same = checkPair(cat, [], ctx, new Map([[key, { _id: oid(), decision: 'same' }]]))
  assert.equal(same.status, DUP.EXISTS)
  assert.equal(same.action, 'Block')
  assert.equal(same.manual, true)

  // A decision for some other match does not cover a new one.
  const stale = checkPair(cat, [], ctx, new Map([[`listing:${oid()}`, { _id: oid(), decision: 'different' }]]))
  assert.equal(stale.status, DUP.POSSIBLE)
})

test('engine: a Draft catalogue can be checked but not uploaded', () => {
  const row = checkPair(catalogue('SR-KNJ-001', 'Saree', 'Draft'), [], buildAccountContext(fk1, []))
  assert.equal(row.status, DUP.NEW)
  assert.equal(row.canUpload, false)
})

test('helpers: pHash distance matches the image service', () => {
  for (const [a, b] of [
    ['0000000000000000', 'ffffffffffffffff'],
    ['8f3c00ff12ab9e01', '8f3c00ff12ab9e03'],
    ['123456789abcdef0', '0fedcba987654321'],
  ]) {
    assert.equal(phashDistance(a, b), hammingDistance(a, b))
  }
})

test('helpers: SKU and title normalising', () => {
  assert.equal(looseSku(' sr_knj-001 '), 'SRKNJ001')
  assert.equal(titleSimilarity('Silk Saree', 'Silk Saree'), 0) // too few meaningful words
  assert.ok(titleSimilarity('Banarasi Katan Silk Red', 'Red Banarasi Katan Silk Saree') > 0.9)
})

test('helpers: marketplace listing status text', () => {
  assert.equal(mapListingStatus('Active'), 'Uploaded')
  assert.equal(mapListingStatus('Inactive'), 'Uploaded')
  assert.equal(mapListingStatus(''), 'Uploaded')
  assert.equal(mapListingStatus('QC Pending'), 'Pending')
  assert.equal(mapListingStatus('QC Failed'), 'Rejected')
  assert.equal(mapListingStatus('Rejected'), 'Rejected')
})
