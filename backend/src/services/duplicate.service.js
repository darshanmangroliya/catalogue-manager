import mongoose from 'mongoose'
import Catalogue from '../models/Catalogue.js'
import CatalogueImage from '../models/CatalogueImage.js'
import SellerAccount from '../models/SellerAccount.js'
import AccountCatalogue from '../models/AccountCatalogue.js'
import DuplicateCheck from '../models/DuplicateCheck.js'
import ApiError from '../utils/ApiError.js'

// ---- Account-wise duplicate detection (strict) ------------------------------------------------------------
// Every (catalogue, seller account) pair is checked on its own, against what already exists in THAT account:
//   - the listings you imported from the account's CSV export (or added by hand), and
//   - the catalogues made in this app that are listed in that account.
// A listing in Flipkart Account 1 never affects Flipkart Account 2, and Flipkart never affects Meesho.
//
// Only two rules, both strict:
//   Same SKU    a listing in the account has the catalogue's internal SKU as its seller SKU (letter case ignored),
//               or the listing is linked to this very catalogue.
//   Same photo  the catalogue's MAIN (first) photo is identical to the main photo of another catalogue listed in
//               the account (same file, or the same picture saved again: identical perceptual hash).
//               The other photos don't count: one design may be listed again with its photos in another order.
// A match means Already Exists: the upload to that account is blocked. No match means New Catalogue.
// Similar names, similar SKUs or similar-looking photos are NOT duplicates.

export const DUP = { EXISTS: 'Already Exists', NEW: 'New Catalogue' }
export const ACTION = { [DUP.EXISTS]: 'Block', [DUP.NEW]: 'Allow' }

// A listing in one of these states exists (or is on its way) in the marketplace. A Failed/Rejected attempt
// without a listing ID never went live, so it doesn't block a retry.
export const BLOCKING_STATUSES = ['Duplicate', 'Pending', 'Processing', 'Uploaded']
// The marketplace's own ID: Flipkart's listing ID or Meesho's Catalog ID.
const listingIdOf = (l) => l.catalogId || l.listingId || null
const blocks = (l) => BLOCKING_STATUSES.includes(l.status) || Boolean(listingIdOf(l))

export const MAX_CHECK_CATALOGUES = 200
export const MAX_CHECK_ACCOUNTS = 20

export const skuKey = (s) => String(s ?? '').trim().toUpperCase()

const id = (v) => (v == null ? null : String(v._id ?? v))

function listingSummary(l) {
  return {
    id: id(l._id),
    sellerSku: l.sellerSku,
    listingId: listingIdOf(l),
    title: l.title ?? null,
    status: l.status,
    source: l.source,
    catalogueId: id(l.catalogue),
  }
}

/**
 * What exists in one seller account: its listings and the photos of every catalogue listed there.
 * Pure function, so it can be tested without a database.
 * listings: lean AccountCatalogue records. images: [{ catalogue, phash, sha256 }] of the listed catalogues.
 */
export function buildAccountContext(account, listings, images = []) {
  const bySkuKey = new Map()
  const byCatalogue = new Map()
  for (const l of listings) {
    bySkuKey.set(l.sellerSkuKey ?? skuKey(l.sellerSku), l)
    if (l.catalogue) byCatalogue.set(String(l.catalogue), l)
  }
  // Photo fingerprints (sha256 and pHash) → the listed catalogue they belong to.
  const photoOwners = new Map()
  for (const img of images) {
    const cat = String(img.catalogue)
    const l = byCatalogue.get(cat)
    if (!l || !blocks(l)) continue
    for (const key of [`sha:${img.sha256}`, `ph:${img.phash}`]) if (!photoOwners.has(key)) photoOwners.set(key, cat)
  }
  return { account, listings, bySkuKey, byCatalogue, photoOwners, listingCount: listings.length }
}

export async function loadAccountContext(account) {
  const listings = await AccountCatalogue.find({ account: account._id }).lean()
  const listed = listings.filter((l) => l.catalogue && blocks(l)).map((l) => l.catalogue)
  const images = listed.length
    ? mainPhotos(await CatalogueImage.find({ catalogue: { $in: listed } }, { catalogue: 1, position: 1, phash: 1, sha256: 1 }).lean())
    : []
  return buildAccountContext(account, listings, images)
}

/** Keeps only each catalogue's main photo (the lowest position). */
export function mainPhotos(images) {
  const main = new Map()
  for (const img of images) {
    const cat = String(img.catalogue)
    const cur = main.get(cat)
    if (!cur || (img.position ?? 0) < (cur.position ?? 0)) main.set(cat, img)
  }
  return [...main.values()]
}

const photoKeys = (images) => images.flatMap((i) => [`sha:${i.sha256}`, `ph:${i.phash}`])

/**
 * Checks one catalogue against one account.
 * cat: lean catalogue with `product` populated. images: [{ sha256, phash }] of this catalogue.
 * catalogueCodes: Map(catalogueId → { code }) used to describe photo matches.
 */
export function checkPair(cat, images, ctx, catalogueCodes = new Map()) {
  const catId = String(cat._id)
  const sku = skuKey(cat.product.sku)
  const reasons = []
  const existing = []
  let retryNote = null

  // Same SKU (or this catalogue is already linked to a listing there).
  const seen = new Set()
  for (const l of [ctx.byCatalogue.get(catId), ctx.bySkuKey.get(sku)]) {
    if (!l || seen.has(String(l._id))) continue
    seen.add(String(l._id))
    if (!blocks(l)) {
      retryNote = `An earlier attempt (seller SKU ${l.sellerSku}) is ${l.status} and never went live, so it can be retried.`
      continue
    }
    existing.push(listingSummary(l))
    const where = `${listingIdOf(l) ? `listing ${listingIdOf(l)}, ` : ''}${l.status.toLowerCase()}`
    reasons.push({
      type: 'sku',
      text:
        skuKey(l.sellerSku) === sku
          ? `Same SKU: ${l.sellerSku} is already in this account (${where})`
          : `Already listed in this account as seller SKU ${l.sellerSku} (${where})`,
    })
  }

  // Same photo as another catalogue listed in this account.
  const photoMatches = new Set()
  for (const key of photoKeys(images)) {
    const owner = ctx.photoOwners.get(key)
    if (owner && owner !== catId) photoMatches.add(owner)
  }
  for (const other of photoMatches) {
    const info = catalogueCodes.get(other)
    const l = ctx.byCatalogue.get(other)
    reasons.push({
      type: 'photo',
      catalogueId: other,
      text: `Same main photo as ${info?.code || 'another catalogue'}${l ? ` (listed here as seller SKU ${l.sellerSku})` : ''}`,
    })
  }

  const status = reasons.length ? DUP.EXISTS : DUP.NEW
  return {
    key: `${catId}:${ctx.account._id}`,
    catalogueId: catId,
    catalogueCode: cat.catalogueCode,
    catalogueStatus: cat.status,
    productName: cat.product.name,
    sku,
    accountId: String(ctx.account._id),
    accountLabel: ctx.account.label,
    marketplace: ctx.account.marketplace,
    // How many listings this account has recorded. 0 means nothing was imported yet, so the check can't see much.
    accountListings: ctx.listingCount,
    // No clash found, but only because the account has no listings imported yet: shown as "No listings imported
    // yet" with an Import button, never as "New".
    noListings: status === DUP.NEW && ctx.listingCount === 0,
    status,
    action: ACTION[status],
    reasons,
    detail: reasons.length ? reasons.map((r) => r.text).join(' · ') : retryNote || 'Not found in this account',
    existing,
    // Upload (Phase 5) needs Allow and a Ready catalogue.
    canUpload: status === DUP.NEW && cat.status === 'Ready',
  }
}

/**
 * Two catalogues in the same check with the same photo would both go to an account as "new".
 * The first one stays allowed; the later ones are blocked in that account.
 */
export function blockSamePhotoInBatch(rows, imagesByCatalogue) {
  const allowedPhotos = new Map() // accountId → Map(photoKey → catalogueCode)
  for (const r of rows) {
    if (r.action !== 'Allow') continue
    const keys = photoKeys(imagesByCatalogue.get(r.catalogueId) || [])
    if (!allowedPhotos.has(r.accountId)) allowedPhotos.set(r.accountId, new Map())
    const seen = allowedPhotos.get(r.accountId)
    const clash = keys.map((k) => seen.get(k)).find((c) => c && c !== r.catalogueCode)
    if (clash) {
      r.status = DUP.EXISTS
      r.action = ACTION[DUP.EXISTS]
      r.canUpload = false
      r.noListings = false
      r.reasons.push({ type: 'photo', text: `Same main photo as ${clash}, which is in this same check` })
      r.detail = r.reasons.map((x) => x.text).join(' · ')
      continue
    }
    for (const k of keys) if (!seen.has(k)) seen.set(k, r.catalogueCode)
  }
  return rows
}

const loadCatalogues = (ids) => Catalogue.find({ _id: { $in: ids } }).populate('product', 'name sku').lean()

async function loadImages(catalogueIds) {
  const imgs = mainPhotos(await CatalogueImage.find({ catalogue: { $in: catalogueIds } }, { catalogue: 1, position: 1, phash: 1, sha256: 1 }).lean())
  return Map.groupBy(imgs.map((i) => ({ catalogue: String(i.catalogue), sha256: i.sha256, phash: i.phash })), (i) => i.catalogue)
}

async function catalogueCodesFor(contexts) {
  const ids = [...new Set(contexts.flatMap((c) => [...c.photoOwners.values()]))]
  if (!ids.length) return new Map()
  const cats = await Catalogue.find({ _id: { $in: ids } }, { catalogueCode: 1 }).lean()
  return new Map(cats.map((c) => [String(c._id), { code: c.catalogueCode }]))
}

const summarize = (rows) => ({
  exists: rows.filter((r) => r.status === DUP.EXISTS).length,
  new: rows.filter((r) => r.status === DUP.NEW).length,
  noListings: rows.filter((r) => r.noListings).length,
})

/**
 * Runs the check for every selected catalogue × account. Inactive accounts are skipped and reported.
 * Read-only: it never creates or changes listings.
 */
export async function runDuplicateCheck({ catalogueIds, accountIds }) {
  const catIds = [...new Set(catalogueIds.map(String))]
  const accIds = [...new Set(accountIds.map(String))]
  const [cats, accounts] = await Promise.all([loadCatalogues(catIds), SellerAccount.find({ _id: { $in: accIds } }).lean()])

  const foundCats = cats.filter((c) => c.product)
  if (foundCats.length !== catIds.length) throw ApiError.badRequest('Some selected catalogues no longer exist. Reload the page and try again.')
  if (accounts.length !== accIds.length) throw ApiError.badRequest('Some selected seller accounts no longer exist. Reload the page and try again.')

  const skipped = accounts
    .filter((a) => a.status !== 'active')
    .map((a) => ({ accountId: String(a._id), accountLabel: a.label, reason: 'Account is inactive' }))
  const active = accounts
    .filter((a) => a.status === 'active')
    .sort((a, b) => a.marketplace.localeCompare(b.marketplace) || a.accountNumber - b.accountNumber)
  if (!active.length) throw ApiError.badRequest('Select at least one active seller account.')

  const [contexts, images] = await Promise.all([Promise.all(active.map(loadAccountContext)), loadImages(foundCats.map((c) => c._id))])
  const codes = await catalogueCodesFor(contexts)

  // Keep the order the catalogues were selected in.
  const order = new Map(catIds.map((c, i) => [c, i]))
  foundCats.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id)))

  const rows = []
  for (const cat of foundCats) {
    for (const ctx of contexts) rows.push(checkPair(cat, images.get(String(cat._id)) || [], ctx, codes))
  }
  blockSamePhotoInBatch(rows, images)
  return { results: rows, skipped, summary: summarize(rows) }
}

/** Re-checks a single pair (used right before an upload). */
export async function checkOnePair(catalogueId, accountId) {
  const [cat] = await loadCatalogues([catalogueId])
  if (!cat || !cat.product) throw ApiError.notFound('Catalogue not found.')
  const account = await SellerAccount.findById(accountId).lean()
  if (!account) throw ApiError.notFound('Seller account not found.')
  const [ctx, images] = await Promise.all([loadAccountContext(account), loadImages([cat._id])])
  return checkPair(cat, images.get(String(cat._id)) || [], ctx, await catalogueCodesFor([ctx]))
}

// ---- Protection against repeated / simultaneous requests ----------------------------------------------------

// Runs still being computed, by Idempotency-Key, so two identical requests at the same moment share one run.
// The unique index on requestKey covers the rest (for example after a server restart).
const inflight = new Map()

/**
 * Runs the check and saves it. With a requestKey (the browser's Idempotency-Key header), sending the same
 * request again, or twice at once, returns the same saved run instead of a new one.
 */
export async function runAndSaveCheck({ catalogueIds, accountIds, requestKey, user }) {
  if (requestKey) {
    const done = await DuplicateCheck.findOne({ requestKey })
    if (done) return { check: done, repeated: true }
    if (inflight.has(requestKey)) return { check: await inflight.get(requestKey), repeated: true }
  }
  const work = (async () => {
    const result = await runDuplicateCheck({ catalogueIds, accountIds })
    try {
      return await DuplicateCheck.create({
        requestKey: requestKey || undefined,
        catalogues: catalogueIds,
        accounts: accountIds,
        createdBy: user?._id,
        ...result,
      })
    } catch (err) {
      if (err?.code === 11000 && requestKey) return DuplicateCheck.findOne({ requestKey })
      throw err
    }
  })()
  if (!requestKey) return { check: await work, repeated: false }
  inflight.set(requestKey, work)
  try {
    return { check: await work, repeated: false }
  } finally {
    inflight.delete(requestKey)
  }
}

// ---- Upload prevention (the upload step in Phase 5 calls this before every upload) ------------------------

/**
 * Re-runs the check for a pair and, only if it is New Catalogue, atomically reserves the listing record as
 * Pending. The unique indexes (account + catalogue, account + seller SKU) guarantee that of several simultaneous
 * or repeated requests for the same catalogue and account, exactly one succeeds; the others get a 409.
 * A Failed/Rejected attempt that never went live is reused instead of creating a second record.
 */
export async function reserveForUpload({ catalogueId, accountId }) {
  if (!mongoose.isValidObjectId(catalogueId) || !mongoose.isValidObjectId(accountId)) throw ApiError.notFound('Not found.')
  const row = await checkOnePair(catalogueId, accountId)
  if (row.action !== 'Allow') {
    throw ApiError.conflict(`${row.catalogueCode} cannot be uploaded to ${row.accountLabel}: ${row.detail}`)
  }
  if (row.catalogueStatus !== 'Ready') throw ApiError.conflict(`${row.catalogueCode} is ${row.catalogueStatus}. Only Ready catalogues can be uploaded.`)

  const cat = await Catalogue.findById(catalogueId).populate('product', 'sku')
  const retry = await AccountCatalogue.findOneAndUpdate(
    { account: accountId, catalogue: cat._id, status: { $in: ['Failed', 'Rejected'] }, listingId: null, catalogId: null },
    { status: 'Pending' },
    { returnDocument: 'after' },
  )
  if (retry) return retry

  const account = await SellerAccount.findById(accountId)
  try {
    return await AccountCatalogue.create({
      account: account._id,
      marketplace: account.marketplace,
      catalogue: cat._id,
      product: cat.product._id,
      sellerSku: cat.product.sku,
      status: 'Pending',
      source: 'app',
      linkSource: 'upload',
    })
  } catch (err) {
    if (err?.code === 11000) {
      throw ApiError.conflict(`${cat.catalogueCode} is already listed, or being uploaded, in ${account.label}.`)
    }
    throw err
  }
}
