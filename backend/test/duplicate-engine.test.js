// Duplicate detection rules, tested without a database (pure functions).
import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DUP, blockSamePhotoInBatch, buildAccountContext, checkPair, mainPhotos } from '../src/services/duplicate.service.js'
import { mapListingStatus } from '../src/services/listingImport.service.js'

let n = 0
const oid = () => (++n).toString(16).padStart(24, '0')

const fk1 = { _id: oid(), label: 'Flipkart Account 1', marketplace: 'Flipkart' }
const fk2 = { _id: oid(), label: 'Flipkart Account 2', marketplace: 'Flipkart' }

const catalogue = (sku, status = 'Ready', name = 'Kanjivaram Pure Silk Saree') => ({
  _id: oid(),
  catalogueCode: `CAT-${n}`,
  status,
  product: { _id: oid(), sku, name },
})
const listing = (account, data) => ({ _id: oid(), account: account._id, status: 'Uploaded', source: 'imported', catalogue: null, listingId: null, title: null, ...data })
const photo = (sha256, phash = '0123456789abcdef') => ({ sha256, phash })

test('engine: nothing in the account → New Catalogue / Allow', () => {
  const row = checkPair(catalogue('SR-KNJ-001'), [], buildAccountContext(fk1, []))
  assert.equal(row.status, DUP.NEW)
  assert.equal(row.action, 'Allow')
  assert.equal(row.canUpload, true)
  assert.equal(row.accountListings, 0)
})

test('engine: same SKU (any letter case) in the account → Already Exists / Block', () => {
  const ctx = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'sr-knj-001', listingId: 'LST1' })])
  const row = checkPair(catalogue('SR-KNJ-001'), [], ctx)
  assert.equal(row.status, DUP.EXISTS)
  assert.equal(row.action, 'Block')
  assert.equal(row.canUpload, false)
  assert.match(row.detail, /Same SKU: sr-knj-001 is already in this account \(listing LST1, uploaded\)/)
})

test('engine: SKU matching is strict: a similar SKU is NOT a duplicate', () => {
  const ctx = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'SR_KNJ_001' }), listing(fk1, { sellerSku: 'SR-KNJ-0011' })])
  assert.equal(checkPair(catalogue('SR-KNJ-001'), [], ctx).status, DUP.NEW)
})

test('engine: similar names are never duplicates', () => {
  const ctx = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'X-1', title: 'Kanjivaram Pure Silk Saree' })])
  assert.equal(checkPair(catalogue('SR-KNJ-001'), [], ctx).status, DUP.NEW)
})

test('engine: each account is checked on its own', () => {
  const cat = catalogue('SR-KNJ-001')
  assert.equal(checkPair(cat, [], buildAccountContext(fk1, [listing(fk1, { sellerSku: 'SR-KNJ-001' })])).status, DUP.EXISTS)
  assert.equal(checkPair(cat, [], buildAccountContext(fk2, [])).status, DUP.NEW)
})

test('engine: a listing linked to the catalogue blocks even with a different seller SKU', () => {
  const cat = catalogue('SR-KNJ-001')
  const ctx = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'OLD-SKU-9', catalogue: cat._id, listingId: 'LST9' })])
  const row = checkPair(cat, [], ctx)
  assert.equal(row.status, DUP.EXISTS)
  assert.match(row.detail, /Already listed in this account as seller SKU OLD-SKU-9/)
})

test('engine: a failed attempt that never went live can be retried; a pending one blocks', () => {
  const cat = catalogue('SR-KNJ-001')
  const failed = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'SR-KNJ-001', catalogue: cat._id, status: 'Failed', source: 'app' })])
  const row = checkPair(cat, [], failed)
  assert.equal(row.status, DUP.NEW)
  assert.match(row.detail, /Failed and never went live/)

  const pending = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'SR-KNJ-001', catalogue: cat._id, status: 'Pending', source: 'app' })])
  assert.equal(checkPair(cat, [], pending).status, DUP.EXISTS)
})

test('engine: the same photo as another catalogue listed in the account → Already Exists / Block', () => {
  const other = catalogue('SR-KNJ-001')
  const ctx = buildAccountContext(
    fk1,
    [listing(fk1, { sellerSku: 'SR-KNJ-001', catalogue: other._id, listingId: 'LST1' })],
    [{ catalogue: other._id, sha256: 'aaa', phash: 'f0f0f0f0f0f0f0f0' }],
  )
  const codes = new Map([[String(other._id), { code: other.catalogueCode }]])
  const cat = catalogue('SR-NEW-002')

  const sameFile = checkPair(cat, [photo('aaa', '1111111111111111')], ctx, codes)
  assert.equal(sameFile.status, DUP.EXISTS)
  assert.match(sameFile.detail, new RegExp(`Same main photo as ${other.catalogueCode} \\(listed here as seller SKU SR-KNJ-001\\)`))

  // Saved again (different file) but the identical picture.
  assert.equal(checkPair(cat, [photo('bbb', 'f0f0f0f0f0f0f0f0')], ctx, codes).status, DUP.EXISTS)

  // A similar-looking photo (2 bits different) is NOT a duplicate.
  assert.equal(checkPair(cat, [photo('ccc', 'f0f0f0f0f0f0f0f3')], ctx, codes).status, DUP.NEW)
})

test('engine: photos of catalogues listed in OTHER accounts, or never uploaded, are ignored', () => {
  const other = catalogue('SR-KNJ-001')
  const images = [{ catalogue: other._id, sha256: 'aaa', phash: 'f0f0f0f0f0f0f0f0' }]
  const cat = catalogue('SR-NEW-002')
  assert.equal(checkPair(cat, [photo('aaa')], buildAccountContext(fk2, [], images)).status, DUP.NEW)
  const failedOnly = buildAccountContext(fk1, [listing(fk1, { sellerSku: 'SR-KNJ-001', catalogue: other._id, status: 'Failed' })], images)
  assert.equal(checkPair(cat, [photo('aaa')], failedOnly).status, DUP.NEW)
})

test('engine: two catalogues with the same photo in one check: the second is blocked in each account', () => {
  const a = catalogue('SR-A-001')
  const b = catalogue('SR-B-001')
  const images = new Map([
    [String(a._id), [photo('same')]],
    [String(b._id), [photo('same', 'ffffffffffffffff')]],
  ])
  const rows = [
    checkPair(a, images.get(String(a._id)), buildAccountContext(fk1, [])),
    checkPair(b, images.get(String(b._id)), buildAccountContext(fk1, [])),
    checkPair(b, images.get(String(b._id)), buildAccountContext(fk2, [listing(fk2, { sellerSku: 'SR-B-001' })])),
  ]
  blockSamePhotoInBatch(rows, images)
  assert.equal(rows[0].status, DUP.NEW)
  assert.equal(rows[1].status, DUP.EXISTS)
  assert.match(rows[1].detail, new RegExp(`Same main photo as ${a.catalogueCode}, which is in this same check`))
  assert.equal(rows[2].status, DUP.EXISTS) // blocked by its own SKU
})

test('engine: a Draft catalogue can be checked but not uploaded', () => {
  const row = checkPair(catalogue('SR-KNJ-001', 'Draft'), [], buildAccountContext(fk1, []))
  assert.equal(row.status, DUP.NEW)
  assert.equal(row.canUpload, false)
})

test('helpers: marketplace listing status text', () => {
  assert.equal(mapListingStatus('Active'), 'Uploaded')
  assert.equal(mapListingStatus('Inactive'), 'Uploaded')
  assert.equal(mapListingStatus(''), 'Uploaded')
  assert.equal(mapListingStatus('QC Pending'), 'Pending')
  assert.equal(mapListingStatus('QC Failed'), 'Rejected')
})

test('engine: only each catalogue\'s main (first) photo is compared', () => {
  const imgs = [
    { catalogue: 'a', position: 2, sha256: 'a3' },
    { catalogue: 'a', position: 0, sha256: 'a1' },
    { catalogue: 'b', position: 1, sha256: 'b2' },
    { catalogue: 'a', position: 1, sha256: 'a2' },
  ]
  assert.deepEqual(mainPhotos(imgs).map((i) => i.sha256).sort(), ['a1', 'b2'])
})
