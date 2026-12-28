import { randomUUID } from 'node:crypto'
import FlipkartConnection from './models/FlipkartConnection.js'
import FlipkartChange from './models/FlipkartChange.js'
import SellerAccount from '../models/SellerAccount.js'
import ApiError from '../utils/ApiError.js'
import { changingAccount, connectedAccount } from './auth.service.js'
import { callFlipkart, FlipkartError } from './client.js'
import { PER_CALL, priceOf, readDetails, statusOf, stockOf } from './listings.service.js'

// Changes prices and stock on Flipkart: review, then send, then read back. Every step belongs to one account, and
// Flipkart is asked with that account's own token only, so a SKU of another store is never found.

const FIELDS = { price: ['mrp', 'sellingPrice'], stock: ['stock'] }
const NAMES = { mrp: 'MRP', sellingPrice: 'selling price', stock: 'stock' }
const READ_AGAIN_MS = process.env.NODE_ENV === 'test' ? 0 : 3000
const UNFINISHED_MS = 10 * 60 * 1000

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const valuesOf = (d) => ({ ...priceOf(d), stock: stockOf(d.locations) })

/** Why this change can't be sent, in plain words, or null. `now` is the listing's current values. */
function problemOf(detail, now, to) {
  if (!detail) return 'Flipkart has no such listing in this store.'
  if (!detail.product_id) return 'Flipkart sent no FSN for this listing, so it can only be changed in Seller Hub.'
  if (statusOf(detail) === 'ARCHIVED') return 'This listing is archived.'
  if (to.mrp !== undefined || to.sellingPrice !== undefined) {
    const mrp = to.mrp ?? now.mrp
    const sellingPrice = to.sellingPrice ?? now.sellingPrice
    // Flipkart takes both prices together, as whole rupees.
    if (!Number.isInteger(mrp)) return 'Type the MRP too, in whole rupees.'
    if (!Number.isInteger(sellingPrice) || sellingPrice < 1) return 'Type the selling price too, in whole rupees.'
    if (sellingPrice > mrp) return 'The selling price is higher than the MRP.'
  }
  if (to.stock !== undefined && detail.locations?.length !== 1) {
    return detail.locations?.length
      ? `This listing has stock at ${detail.locations.length} locations. Change its stock in Seller Hub.`
      : 'Flipkart sent no stock location for this listing. Change its stock in Seller Hub.'
  }
  if (to.stock !== undefined && !detail.locations[0].id) return 'Flipkart sent no stock location for this listing. Change its stock in Seller Hub.'
  return null
}

function warningOf(field, from, to) {
  if (field === 'stock' || !from) return null
  const percent = Math.round((Math.abs(to - from) / from) * 100)
  if (to < from * 0.8) return `${percent}% lower. Is this right?`
  if (to > from * 1.5) return `${percent}% higher. Is this right?`
  return null
}

/** Reads the listings again and shows what would change. Nothing is changed on Flipkart. */
export async function reviewChanges(accountId, items) {
  const found = await readDetails(await changingAccount(accountId), items.map((i) => i.sku))
  const reviewed = items.map(({ sku, ...typed }) => {
    const detail = found.get(sku)
    const now = detail ? valuesOf(detail) : {}
    const to = Object.fromEntries(Object.entries(typed).filter(([field, value]) => value !== undefined && value !== now[field]))
    return {
      sku,
      problem: problemOf(detail, now, to),
      now,
      changes: Object.entries(to).map(([field, value]) => ({ field, from: now[field] ?? null, to: value, warning: warningOf(field, now[field], value) })),
    }
  })
  return { batch: randomUUID(), items: reviewed }
}

// Flipkart takes the MRP and selling price together, so both must still be what the user reviewed.
function changedSinceReview(kind, now, reviewed) {
  const field = FIELDS[kind].find((f) => now[f] !== (reviewed[f] ?? null))
  if (!field) return null
  return `The ${NAMES[field]} changed on Flipkart after your review${now[field] == null ? '' : ` and is now ${now[field]}`}. Nothing was sent.`
}

function bodyOf(kind, { detail, now, to }) {
  if (kind === 'stock') {
    // Flipkart's newer docs require the location's status, the older ones don't name it. It is sent back as it is.
    const { id, status } = detail.locations[0]
    return { product_id: detail.product_id, locations: [{ id, ...(status ? { status } : {}), inventory: to.stock }] }
  }
  return { product_id: detail.product_id, price: { mrp: to.mrp ?? now.mrp, selling_price: to.sellingPrice ?? now.sellingPrice, currency: 'INR' } }
}

// "You are not allowed to update the listing price. Kindly update the expected settlement price from seller dashboard"
// (a real store, December 2026). Flipkart then works out the selling price itself. Its API has no call for the
// settlement price, and nothing in the listing details tells beforehand.
const BY_SETTLEMENT = /settlement price/i
const SETTLEMENT_MESSAGE = 'Flipkart works out this selling price from your expected settlement price (bank settlement). Only Seller Hub can change that.'

const NOT_SENT = ['auth', 'forbidden', 'rate']

/** Sends up to 10 changes of one kind and sets each one's result. Never sends anything twice. */
async function sendBatch(kind, access, group) {
  let answers
  try {
    answers = await callFlipkart(kind === 'price' ? 'updatePrice' : 'updateStock', { ...access, body: Object.fromEntries(group.map((c) => [c.sku, bodyOf(kind, c)])) })
  } catch (err) {
    if (!(err instanceof FlipkartError)) throw err
    // After a refusal nothing changed. After a lost or odd answer the change may have arrived: the read-back tells.
    const refused = NOT_SENT.includes(err.kind)
    for (const c of group) Object.assign(c, { result: refused ? 'failed' : 'unknown', message: err.message })
    return
  }
  for (const c of group) {
    const answer = answers[c.sku]
    const status = answer?.status?.toLowerCase()
    const reasons = [...(answer?.errors || []), ...(answer?.attribute_errors || [])].map((e) => e?.description).filter(Boolean).join(' ').slice(0, 300)
    if (status === 'failure' && kind === 'price' && BY_SETTLEMENT.test(reasons)) Object.assign(c, { result: 'failed', message: SETTLEMENT_MESSAGE, bySettlement: true })
    else if (status === 'failure') Object.assign(c, { result: 'failed', message: `Flipkart refused this change. ${reasons}`.trim() })
    else if (['success', 'warning'].includes(status)) Object.assign(c, { result: 'accepted', message: reasons || null })
    else Object.assign(c, { result: 'unknown', message: 'Flipkart gave no result for this change.' })
  }
}

const shown = (detail, to) => {
  const now = valuesOf(detail)
  return Object.entries(to).every(([field, value]) => now[field] === value)
}

/** What Flipkart has instead of the new value. For the screen only: these values are not saved. */
function stillShows(kind, detail) {
  if (!detail) return 'Flipkart has no such listing in this store.'
  const now = valuesOf(detail)
  if (kind === 'price') return `Flipkart still shows MRP ${now.mrp ?? 'unknown'} and selling price ${now.sellingPrice ?? 'unknown'}.`
  const place = detail.locations?.[0]
  const pending = place?.pending_inventory ? ` ${place.pending_inventory} are pending.` : ''
  const off = place?.status === 'DISABLED' ? ' This stock location is switched off on Flipkart.' : ''
  return `Flipkart still shows stock ${now.stock ?? 'unknown'}.${pending}${off}`
}

/** Compares what Flipkart shows now with what was sent. A problem here changes no result. */
async function readBack(access, sent) {
  for (const pause of [0, READ_AGAIN_MS]) {
    const open = sent.filter((c) => ['accepted', 'unknown'].includes(c.result))
    if (!open.length) return
    await wait(pause)
    try {
      const found = await readDetails(access, open.map((c) => c.sku))
      for (const c of open) {
        const detail = found.get(c.sku)
        c.shows = null
        if (detail && shown(detail, c.to)) Object.assign(c, { result: 'updated', message: c.result === 'accepted' ? c.message : null })
        else c.shows = stillShows(c.kind, detail)
      }
    } catch (err) {
      if (!(err instanceof ApiError)) throw err
      return
    }
  }
}

/**
 * Sends the changes a user reviewed and confirmed. Each listing is read once more first: one that changed since the
 * review is skipped. `batch` comes from the review, so one review
 * can be sent only once.
 */
export async function sendChanges(accountId, { batch, items }) {
  const access = await changingAccount(accountId)
  const found = await readDetails(access, items.map((i) => i.sku))
  const changes = items.flatMap(({ sku, reviewed, ...typed }) => {
    const detail = found.get(sku)
    const now = detail ? valuesOf(detail) : {}
    return Object.entries(FIELDS).flatMap(([kind, fields]) => {
      const to = Object.fromEntries(fields.filter((f) => typed[f] !== undefined).map((f) => [f, typed[f]]))
      if (!Object.keys(to).length) return []
      const problem = (detail && changedSinceReview(kind, now, reviewed)) || problemOf(detail, now, to)
      return [{ sku, kind, to, detail, now, result: problem ? 'skipped' : 'pending', message: problem }]
    })
  })

  // Saved before anything is sent, so the history knows of a change even if the app stops half-way.
  const createdAt = new Date() // the same for all, so the history keeps their order
  try {
    await FlipkartChange.insertMany(changes.map(({ sku, kind, to, result }) => ({ account: access.accountId, batch, sku, kind, ...to, result, createdAt })))
  } catch (err) {
    if (err?.code === 11000) throw ApiError.conflict('These changes were already sent. Open Change history to see the results.')
    throw err
  }

  const pending = changes.filter((c) => c.result === 'pending')
  for (const kind of Object.keys(FIELDS)) {
    const list = pending.filter((c) => c.kind === kind)
    for (let i = 0; i < list.length; i += PER_CALL) await sendBatch(kind, access, list.slice(i, i + PER_CALL))
  }
  await readBack(access, pending)

  const prices = pending.filter((c) => c.kind === 'price')
  if (prices.some((c) => ['updated', 'accepted'].includes(c.result))) await FlipkartConnection.updateOne({ account: access.accountId }, { $set: { priceRefusedAt: null } })
  else if (prices.some((c) => c.bySettlement)) await FlipkartConnection.updateOne({ account: access.accountId }, { $set: { priceRefusedAt: new Date() } })

  await FlipkartChange.bulkWrite(pending.map(({ sku, kind, result }) => ({
    updateOne: { filter: { account: access.accountId, batch, sku, kind }, update: { $set: { result } } },
  })))
  return changes.map(({ sku, kind, to, result, message, shows }) => ({ sku, kind, ...to, result, message: [message, shows].filter(Boolean).join(' ') || null }))
}

const isUnfinished = (c) => c.result === 'pending' && Date.now() - c.createdAt > UNFINISHED_MS

/** Looks once more for the value of a change without a final result. Reads only: nothing is sent again. */
export async function checkChange(id) {
  const change = await FlipkartChange.findById(id)
  if (!change) throw ApiError.notFound('This change is no longer in the history.')
  if (change.result === 'pending' && !isUnfinished(change)) throw ApiError.conflict('This change is still being sent. Try again in a few minutes.')
  if (!['accepted', 'unknown', 'pending'].includes(change.result)) return { result: change.result, message: null }
  const detail = (await readDetails(await connectedAccount(change.account), [change.sku])).get(change.sku)
  const to = Object.fromEntries(FIELDS[change.kind].filter((f) => change[f] != null).map((f) => [f, change[f]]))
  if (detail && shown(detail, to)) {
    await FlipkartChange.updateOne({ _id: change._id }, { $set: { result: 'updated' } })
    return { result: 'updated', message: null }
  }
  return { result: change.result === 'pending' ? 'unknown' : change.result, message: stillShows(change.kind, detail) }
}

/** The change history of every store, newest first. The history of a deleted seller account is removed. */
export async function listChanges({ page, limit }) {
  await FlipkartChange.deleteMany({ account: { $nin: await SellerAccount.distinct('_id') } })
  const [changes, total] = await Promise.all([
    FlipkartChange.find().sort({ createdAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).populate('account', 'label').lean(),
    FlipkartChange.countDocuments(),
  ])
  return {
    total,
    changes: changes.map((c) => ({
      id: String(c._id), account: c.account?.label || null, sku: c.sku, kind: c.kind, mrp: c.mrp, sellingPrice: c.sellingPrice, stock: c.stock, at: c.createdAt,
      // The app stopped before it knew the result.
      result: isUnfinished(c) ? 'unknown' : c.result,
    })),
  }
}
