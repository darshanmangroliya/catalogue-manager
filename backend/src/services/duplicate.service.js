import mongoose from 'mongoose'
import Catalogue from '../models/Catalogue.js'
import CatalogueImage from '../models/CatalogueImage.js'
import SellerAccount from '../models/SellerAccount.js'
import AccountCatalogue from '../models/AccountCatalogue.js'
import DuplicateDecision from '../models/DuplicateDecision.js'
import DuplicateCheck from '../models/DuplicateCheck.js'
import ApiError from '../utils/ApiError.js'

// ---- Account-wise duplicate detection ---------------------------------------------------------------------
// Every (catalogue, seller account) pair is checked on its own, using only the listings of THAT account.
// A listing in Flipkart Account 1 never affects Flipkart Account 2, and Flipkart never affects Meesho.
//
//   Already Exists      (Block)   hard proof: a listing in this account is linked to this catalogue, uses the
//                                 internal SKU as its seller SKU, or you confirmed a possible match as the same.
//   Possible Duplicate  (Review)  similarity only: a near-identical photo (pHash) of another catalogue listed in
//                                 this account, a seller SKU that differs only in symbols, or a similar title on
//                                 an imported listing. Never blocks by itself; you verify it.
//   New Catalogue       (Allow)   nothing found, or every possible match was verified as a different product.

export const DUP = { EXISTS: 'Already Exists', NEW: 'New Catalogue', POSSIBLE: 'Possible Duplicate' }
export const ACTION = { [DUP.EXISTS]: 'Block', [DUP.NEW]: 'Allow', [DUP.POSSIBLE]: 'Review' }

// pHash bits (out of 64) that may differ for two photos to count as "looks the same".
export const PHASH_MAX_DISTANCE = 10
// Share of meaningful title words two listings must have in common to be flagged.
export const TITLE_MIN_SIMILARITY = 0.7
// A listing in one of these states exists (or is on its way) in the marketplace, so uploading again would
// create a duplicate. Failed/Rejected listings without a listing ID never went live and may be retried.
export const BLOCKING_STATUSES = ['Duplicate', 'Pending', 'Processing', 'Uploaded']

export const MAX_CHECK_CATALOGUES = 200
export const MAX_CHECK_ACCOUNTS = 20

export const skuKey = (s) => String(s ?? '').trim().toUpperCase()
// "SR-KNJ-001", "sr_knj_001" and "SR KNJ 001" all become "SRKNJ001".
export const looseSku = (s) => skuKey(s).replace(/[^A-Z0-9]/g, '')

// Words every saree title has; they say nothing about which saree it is.
const STOP_WORDS = new Set(
  'saree sarees sari women womens woman with without and for the of in a an blouse piece pc unstitched stitched new latest designer fancy party wear wedding festive traditional ethnic'.split(
    ' ',
  ),
)
export function titleTokens(title) {
  return new Set(
    String(title ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter((w) => w.length > 1 && !STOP_WORDS.has(w)),
  )
}
/** Jaccard similarity (0..1) of the meaningful words. Titles with fewer than 2 such words never match. */
export function titleSimilarity(a, b) {
  const ta = a instanceof Set ? a : titleTokens(a)
  const tb = b instanceof Set ? b : titleTokens(b)
  if (ta.size < 2 || tb.size < 2) return 0
  let common = 0
  for (const w of ta) if (tb.has(w)) common++
  return common / (ta.size + tb.size - common)
}

// Fast Hamming distance for 16-hex-character pHashes, without BigInt.
const popcount32 = (n) => {
  n -= (n >>> 1) & 0x55555555
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333)
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24
}
export const splitHash = (h) => [parseInt(h.slice(0, 8), 16) | 0, parseInt(h.slice(8, 16), 16) | 0]
export function phashDistance(a, b) {
  const [a1, a2] = Array.isArray(a) ? a : splitHash(a)
  const [b1, b2] = Array.isArray(b) ? b : splitHash(b)
  return popcount32(a1 ^ b1) + popcount32(a2 ^ b2)
}
const similarityPct = (distance) => Math.round((1 - distance / 64) * 100)

const id = (v) => (v == null ? null : String(v._id ?? v))

function listingSummary(l) {
  return {
    id: id(l._id),
    sellerSku: l.sellerSku,
    listingId: l.listingId ?? null,
    marketplaceProductId: l.marketplaceProductId ?? null,
    title: l.title ?? null,
    status: l.status,
    source: l.source,
    catalogueId: id(l.catalogue),
  }
}

/**
 * Everything the check needs to know about one seller account: its listings (indexed several ways) and the
 * image hashes of every catalogue listed there. Pure function, so it can be tested without a database.
 * listings: lean AccountCatalogue records. images: [{ catalogue, phash, sha256 }] of the listed catalogues.
 */
export function buildAccountContext(account, listings, images = []) {
  const bySkuKey = new Map()
  const byLooseSku = new Map()
  const byCatalogue = new Map()
  for (const l of listings) {
    bySkuKey.set(l.sellerSkuKey ?? skuKey(l.sellerSku), l)
    const loose = looseSku(l.sellerSku)
    if (loose) byLooseSku.set(loose, [...(byLooseSku.get(loose) || []), l])
    if (l.catalogue) byCatalogue.set(String(l.catalogue), l)
    if (l.title) l._tokens = titleTokens(l.title)
  }
  const imagesByCatalogue = new Map()
  for (const img of images) {
    const key = String(img.catalogue)
    const l = byCatalogue.get(key)
    if (!l || !(BLOCKING_STATUSES.includes(l.status) || l.listingId)) continue
    imagesByCatalogue.set(key, [...(imagesByCatalogue.get(key) || []), { sha256: img.sha256, hash: splitHash(img.phash) }])
  }
  return { account, listings, bySkuKey, byLooseSku, byCatalogue, imagesByCatalogue }
}

export async function loadAccountContext(account) {
  const listings = await AccountCatalogue.find({ account: account._id }).lean()
  // Only catalogues whose listing exists (or is being created) count for image similarity.
  const listed = listings
    .filter((l) => l.catalogue && (BLOCKING_STATUSES.includes(l.status) || l.listingId))
    .map((l) => l.catalogue)
  const images = listed.length
    ? await CatalogueImage.find({ catalogue: { $in: listed } }, { catalogue: 1, phash: 1, sha256: 1 }).lean()
    : []
  return buildAccountContext(account, listings, images)
}

/** Closest pair of photos between two catalogues: { distance, exact } or null when either has no photos. */
function closestImages(mine, theirs) {
  let best = null
  for (const a of mine) {
    for (const b of theirs) {
      if (a.sha256 === b.sha256) return { distance: 0, exact: true }
      const d = phashDistance(a.hash, b.hash)
      if (!best || d < best.distance) best = { distance: d, exact: false }
    }
  }
  return best
}

/**
 * Checks one catalogue against one account.
 * cat: lean catalogue with `product` populated. images: [{ sha256, hash }] of this catalogue.
 * decisions: Map(matchKey -> decision doc) for this pair.
 */
export function checkPair(cat, images, ctx, decisions = new Map()) {
  const catId = String(cat._id)
  const sku = skuKey(cat.product.sku)
  const reasons = []
  const existing = new Map() // listing id -> { listing, reasons: [] }
  const addExisting = (l, reason) => {
    const k = String(l._id)
    if (!existing.has(k)) existing.set(k, { listing: l, reasons: [] })
    existing.get(k).reasons.push(reason)
  }

  // 1. Hard evidence: same catalogue, or the internal SKU used as seller SKU in this account.
  const linked = ctx.byCatalogue.get(catId)
  if (linked) addExisting(linked, linked.listingId ? `Linked listing ${linked.listingId}` : 'Linked to this catalogue')
  const bySku = ctx.bySkuKey.get(sku)
  if (bySku) addExisting(bySku, `Seller SKU ${bySku.sellerSku} = internal SKU`)

  let blocking = []
  let retryNote = null
  for (const e of existing.values()) {
    const l = e.listing
    if (BLOCKING_STATUSES.includes(l.status) || l.listingId) blocking.push(e)
    else retryNote = `Earlier attempt (seller SKU ${l.sellerSku}) is ${l.status}. It never went live, so it can be retried.`
  }

  // 2. Similarity (warnings only). Listings already counted as hard evidence are skipped.
  const matches = new Map()
  const addMatch = (key, data, reason, score) => {
    if (!matches.has(key)) matches.set(key, { key, ...data, reasons: [], score: 0 })
    const m = matches.get(key)
    m.reasons.push(reason)
    m.score = Math.max(m.score, score)
  }

  const loose = looseSku(sku)
  for (const l of ctx.byLooseSku.get(loose) || []) {
    if (existing.has(String(l._id)) || id(l.catalogue) === catId) continue
    addMatch(`listing:${l._id}`, { kind: 'listing', listing: listingSummary(l) }, `Seller SKU ${l.sellerSku} looks like ${sku}`, 90)
  }

  const myTokens = titleTokens(cat.product.name)
  for (const l of ctx.listings) {
    if (!l._tokens || l.catalogue || existing.has(String(l._id))) continue
    const sim = titleSimilarity(myTokens, l._tokens)
    if (sim >= TITLE_MIN_SIMILARITY) {
      addMatch(`listing:${l._id}`, { kind: 'listing', listing: listingSummary(l) }, `Similar title (${Math.round(sim * 100)}%)`, Math.round(sim * 100))
    }
  }

  if (images.length) {
    for (const [otherId, theirs] of ctx.imagesByCatalogue) {
      if (otherId === catId) continue
      const best = closestImages(images, theirs)
      if (!best || best.distance > PHASH_MAX_DISTANCE) continue
      const pct = similarityPct(best.distance)
      const listing = ctx.byCatalogue.get(otherId)
      addMatch(
        `catalogue:${otherId}`,
        { kind: 'catalogue', catalogueId: otherId, listing: listing ? listingSummary(listing) : null },
        best.exact ? 'Exact same photo' : `${pct}% similar photo`,
        pct,
      )
    }
  }

  const matchList = [...matches.values()]
    .map((m) => {
      const d = decisions.get(m.key)
      return { ...m, decision: d?.decision ?? null, decisionId: d ? String(d._id) : null }
    })
    .sort((a, b) => b.score - a.score)

  // 3. Verdict.
  let status
  let manual = false
  let matchedBy
  let detail
  if (blocking.length) {
    status = DUP.EXISTS
    const l = blocking[0].listing
    reasons.push(...blocking.flatMap((e) => e.reasons))
    matchedBy = blocking.some((e) => e.reasons.some((r) => r.includes('internal SKU'))) ? 'Internal SKU' : 'Linked listing'
    if (blocking.some((e) => e.listing.listingId)) matchedBy += ' + Listing ID'
    detail = `${l.listingId ? `Listing ${l.listingId} · ` : ''}seller SKU ${l.sellerSku} · ${l.status}`
  } else if (matchList.some((m) => m.decision === 'same')) {
    status = DUP.EXISTS
    manual = true
    const m = matchList.find((x) => x.decision === 'same')
    matchedBy = 'You marked it as the same product'
    detail = m.reasons.join(', ')
    reasons.push(matchedBy)
  } else if (matchList.some((m) => !m.decision)) {
    status = DUP.POSSIBLE
    const open = matchList.filter((m) => !m.decision)
    matchedBy = [...new Set(open.flatMap((m) => m.reasons.map((r) => (r.includes('photo') ? 'Image similarity' : r.startsWith('Similar title') ? 'Similar title' : 'Similar seller SKU'))))].join(' + ')
    detail = `${open.length} possible match${open.length > 1 ? 'es' : ''} to verify`
    reasons.push(...open.flatMap((m) => m.reasons))
  } else {
    status = DUP.NEW
    manual = matchList.length > 0
    matchedBy = manual ? 'You verified every possible match as different' : 'No match on SKU, listing ID or image'
    detail = retryNote || (manual ? `${matchList.length} match${matchList.length > 1 ? 'es' : ''} verified as different` : 'Not found in this account')
  }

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
    status,
    action: ACTION[status],
    manual,
    matchedBy,
    detail,
    reasons,
    existing: blocking.map((e) => ({ ...listingSummary(e.listing), reasons: e.reasons })),
    matches: matchList,
    // Upload (Phase 5) needs an Allow verdict and a Ready catalogue.
    canUpload: status === DUP.NEW && cat.status === 'Ready',
  }
}

const loadCatalogues = (ids) => Catalogue.find({ _id: { $in: ids } }).populate('product', 'name sku').lean()

async function loadImages(catalogueIds) {
  const imgs = await CatalogueImage.find({ catalogue: { $in: catalogueIds } }, { catalogue: 1, phash: 1, sha256: 1 }).lean()
  return Map.groupBy(
    imgs.map((i) => ({ catalogue: String(i.catalogue), sha256: i.sha256, hash: splitHash(i.phash) })),
    (i) => i.catalogue,
  )
}

async function loadDecisions(catalogueIds, accountIds) {
  const docs = await DuplicateDecision.find({ catalogue: { $in: catalogueIds }, account: { $in: accountIds } }).lean()
  const map = new Map()
  for (const d of docs) {
    const k = `${d.catalogue}:${d.account}`
    if (!map.has(k)) map.set(k, new Map())
    map.get(k).set(d.matchKey, d)
  }
  return map
}

/** Adds the code, name and cover thumbnail of each matched catalogue so the review screen can show them. */
async function describeMatchedCatalogues(rows) {
  const ids = [...new Set(rows.flatMap((r) => r.matches.filter((m) => m.kind === 'catalogue').map((m) => m.catalogueId)))]
  if (!ids.length) return
  const cats = await Catalogue.find({ _id: { $in: ids } }).populate('product', 'name sku').populate('coverImage', 'thumbName').lean()
  const byId = new Map(cats.map((c) => [String(c._id), c]))
  for (const r of rows) {
    for (const m of r.matches) {
      if (m.kind !== 'catalogue') continue
      const c = byId.get(m.catalogueId)
      m.catalogue = c
        ? {
            id: m.catalogueId,
            catalogueCode: c.catalogueCode,
            name: c.product?.name ?? null,
            sku: c.product?.sku ?? null,
            thumbUrl: c.coverImage ? `/api/uploads/${c.coverImage.thumbName}` : null,
          }
        : { id: m.catalogueId, catalogueCode: null, name: 'Deleted catalogue', sku: null, thumbUrl: null }
    }
  }
}

const summarize = (rows) => ({
  exists: rows.filter((r) => r.status === DUP.EXISTS).length,
  new: rows.filter((r) => r.status === DUP.NEW).length,
  possible: rows.filter((r) => r.status === DUP.POSSIBLE).length,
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

  const [contexts, images, decisions] = await Promise.all([
    Promise.all(active.map(loadAccountContext)),
    loadImages(foundCats.map((c) => c._id)),
    loadDecisions(foundCats.map((c) => c._id), active.map((a) => a._id)),
  ])

  // Keep the order the catalogues were selected in.
  const order = new Map(catIds.map((c, i) => [c, i]))
  foundCats.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id)))

  const rows = []
  for (const cat of foundCats) {
    for (const ctx of contexts) {
      const pairDecisions = decisions.get(`${cat._id}:${ctx.account._id}`)
      rows.push(checkPair(cat, images.get(String(cat._id)) || [], ctx, pairDecisions))
    }
  }
  await describeMatchedCatalogues(rows)
  return { results: rows, skipped, summary: summarize(rows) }
}

/** Re-checks a single pair (after a decision or a link). */
export async function checkOnePair(catalogueId, accountId) {
  const [cat] = await loadCatalogues([catalogueId])
  if (!cat || !cat.product) throw ApiError.notFound('Catalogue not found.')
  const account = await SellerAccount.findById(accountId).lean()
  if (!account) throw ApiError.notFound('Seller account not found.')
  const [ctx, images, decisions] = await Promise.all([
    loadAccountContext(account),
    loadImages([cat._id]),
    loadDecisions([cat._id], [account._id]),
  ])
  const row = checkPair(cat, images.get(String(cat._id)) || [], ctx, decisions.get(`${cat._id}:${account._id}`))
  await describeMatchedCatalogues([row])
  return row
}

// ---- Protection against repeated / simultaneous requests ----------------------------------------------------

// Runs that are still being computed, by Idempotency-Key, so two identical requests at the same moment share
// one run. The unique index on requestKey covers the rest (for example after a server restart).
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

// ---- Manual verification ----------------------------------------------------------------------------------

/**
 * Records your answer for one possible match. "same" on an imported listing that isn't linked to anything
 * also links that listing to the catalogue, so later checks find it as hard evidence.
 * Deciding again for the same match updates the earlier answer (one record per match).
 */
export async function decideMatch({ catalogueId, accountId, matchKey, decision, note, user }) {
  const row = await checkOnePair(catalogueId, accountId)
  const match = row.matches.find((m) => m.key === matchKey)
  if (!match) {
    throw ApiError.conflict('This match is no longer found for this account. Run the duplicate check again.')
  }

  const filter = { catalogue: catalogueId, account: accountId, matchKey }
  const previous = await DuplicateDecision.findOne(filter)
  let linkedListing = previous?.linkedListing ?? null

  if (decision === 'same' && match.kind === 'listing' && !match.listing.catalogueId && !linkedListing) {
    const cat = await Catalogue.findById(catalogueId)
    let linked
    try {
      // Only links if nobody linked this listing in the meantime.
      linked = await AccountCatalogue.findOneAndUpdate(
        { _id: match.listing.id, account: accountId, catalogue: null },
        { catalogue: cat._id, product: cat.product, linkSource: 'manual' },
        { returnDocument: 'after' },
      )
    } catch (err) {
      if (err?.code === 11000) throw ApiError.conflict(`${cat.catalogueCode} is already linked to another listing in ${row.accountLabel}.`)
      throw err
    }
    if (!linked) throw ApiError.conflict('This listing was just linked to another catalogue. Run the duplicate check again.')
    linkedListing = linked._id
  } else if (decision === 'different' && linkedListing) {
    await unlinkByDecision(linkedListing, catalogueId)
    linkedListing = null
  }

  const update = {
    decision,
    note: note ?? null,
    summary: `${match.reasons.join(', ')}${match.catalogue?.catalogueCode ? ` (${match.catalogue.catalogueCode})` : match.listing ? ` (seller SKU ${match.listing.sellerSku})` : ''}`,
    linkedListing,
    decidedBy: user?._id,
  }
  try {
    await DuplicateDecision.findOneAndUpdate(filter, { $set: update }, { upsert: true, runValidators: true })
  } catch (err) {
    // Two clicks at the same moment: both tried to insert; the second simply updates.
    if (err?.code !== 11000) throw err
    await DuplicateDecision.updateOne(filter, { $set: update })
  }
  return checkOnePair(catalogueId, accountId)
}

async function unlinkByDecision(listingId, catalogueId) {
  await AccountCatalogue.updateOne(
    { _id: listingId, catalogue: catalogueId, linkSource: 'manual', source: { $ne: 'app' } },
    { catalogue: null, product: null, linkSource: null },
  )
}

/** Undoes a decision (and the link it made, if any). Returns the pair's new result. */
export async function undoDecision(decisionId) {
  const d = await DuplicateDecision.findById(decisionId)
  if (!d) throw ApiError.notFound('Decision not found. It may already be undone.')
  if (d.linkedListing) await unlinkByDecision(d.linkedListing, d.catalogue)
  await DuplicateDecision.deleteOne({ _id: d._id })
  return checkOnePair(d.catalogue, d.account)
}

// ---- Upload prevention (used by the upload step in Phase 5) -----------------------------------------------

/**
 * Re-checks a pair and, only if it is New Catalogue, atomically reserves the listing record as Pending.
 * The unique indexes (account + catalogue, account + seller SKU) guarantee that of several simultaneous or
 * repeated requests for the same catalogue and account, exactly one succeeds; the others get a 409.
 * A Failed/Rejected attempt that never went live is reused instead of creating a second record.
 */
export async function reserveForUpload({ catalogueId, accountId }) {
  if (!mongoose.isValidObjectId(catalogueId) || !mongoose.isValidObjectId(accountId)) throw ApiError.notFound('Not found.')
  const row = await checkOnePair(catalogueId, accountId)
  if (row.action !== 'Allow') {
    throw ApiError.conflict(`${row.catalogueCode} cannot be uploaded to ${row.accountLabel}: ${row.status} (${row.matchedBy}).`)
  }
  if (row.catalogueStatus !== 'Ready') throw ApiError.conflict(`${row.catalogueCode} is ${row.catalogueStatus}. Only Ready catalogues can be uploaded.`)

  const cat = await Catalogue.findById(catalogueId).populate('product', 'sku')
  const retry = await AccountCatalogue.findOneAndUpdate(
    { account: accountId, catalogue: cat._id, status: { $in: ['Failed', 'Rejected'] }, listingId: null },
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
