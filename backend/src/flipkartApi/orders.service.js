import ApiError from '../utils/ApiError.js'
import { connectedAccount } from './auth.service.js'
import { read } from './listings.service.js'

// Reads an account's orders and returns live from Flipkart. Nothing is saved and nothing is changed on Flipkart.
// Buyers' names, addresses and phone numbers are never asked for: the licence (clause 5.7) limits collecting them.

const MAX_PAGES = 5 // of each part in one request; `next` continues from there
const ITEMS_PER_CALL = 100

const startOf = (day) => new Date(`${day}T00:00:00.000+05:30`).toISOString()
const endOf = (day) => new Date(`${day}T23:59:59.999+05:30`).toISOString()

// What Flipkart must be asked for each choice. It takes self-shipped and other shipments, and each kind of
// cancellation, only one at a time.
const ORDER_PARTS = {
  open: () => [{ filter: { type: 'preDispatch', states: ['APPROVED', 'PACKING_IN_PROGRESS', 'PACKED', 'FORM_FAILED', 'READY_TO_DISPATCH'] }, sort: { field: 'dispatchByDate', order: 'asc' } }],
  sent: (range) => ['NORMAL', 'SELF'].map((type) => ({
    filter: { type: 'postDispatch', states: ['PICKUP_COMPLETE', 'SHIPPED', 'DELIVERED'], shipmentTypes: [type], orderDate: range },
    sort: { field: 'orderDate', order: 'desc' },
  })),
  cancelled: (range) => ['buyerCancellation', 'sellerCancellation', 'marketplaceCancellation'].map((cancellationType) => ({
    filter: { type: 'cancelled', states: ['CANCELLED'], cancellationType, cancellationDate: range },
    sort: { field: 'orderDate', order: 'desc' },
    cancelledBy: { buyerCancellation: 'buyer', sellerCancellation: 'seller', marketplaceCancellation: 'flipkart' }[cancellationType],
  })),
}
const RETURN_SOURCES = { all: ['customer_return', 'courier_return'], buyer: ['customer_return'], courier: ['courier_return'] }

/**
 * Reads every part, or only the parts in `next`, from where each one stopped. `first` and `more` read one page and
 * answer { rows, nextPage }. Answers the rows of all parts and the new `next`, or null when everything was read.
 * When a page fails, the rows already read are kept: `problem` says why, and `next` starts at the page that failed.
 */
async function readParts(parts, next, first, more) {
  if (next?.some((n) => !parts[n.part])) throw ApiError.badRequest('Press Refresh and try again.')
  const todo = next || parts.map((_, part) => ({ part, page: null }))
  const read = await Promise.all(todo.map(async ({ part, page }) => {
    const rows = []
    let at = page
    try {
      for (let i = 0; i < MAX_PAGES; i += 1) {
        const r = at ? await more(at, parts[part]) : await first(parts[part])
        rows.push(...r.rows)
        // The same address again would never end.
        at = r.nextPage === at ? null : r.nextPage
        if (!at) break
      }
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      return { rows, next: { part, page: at }, error }
    }
    return { rows, next: at && { part, page: at } }
  }))
  const error = read.find((r) => r.error)?.error
  if (error && read.every((r) => r.error && !r.rows.length)) throw error
  const left = read.map((r) => r.next).filter(Boolean)
  return { rows: read.flatMap((r) => r.rows), next: left.length ? left : null, problem: error?.message ?? null }
}

/** Orders to dispatch (`open`), shipped and delivered (`sent`, by order date) or `cancelled` (by cancellation date). */
export async function searchOrders(accountId, { show, from, to, next }) {
  const access = await connectedAccount(accountId)
  const parts = ORDER_PARTS[show](show === 'open' ? null : { from: startOf(from), to: endOf(to) })
  const pageOf = (r, { cancelledBy = null }) => ({
    nextPage: (r.hasMore && r.nextPageUrl) || null,
    rows: r.shipments.flatMap((s) => s.orderItems.map((i) => ({
      id: i.orderItemId,
      orderId: i.orderId ?? null,
      orderedAt: i.orderDate ?? null,
      sku: i.sku ?? null,
      quantity: i.quantity ?? null,
      price: i.priceComponents?.sellingPrice ?? i.priceComponents?.totalPrice ?? null,
      status: i.status ?? null,
      dispatchBy: s.dispatchByDate ?? null,
      cancelledBy,
      reason: i.cancellationReason ?? null,
    }))),
  })
  const r = await readParts(
    parts,
    next,
    async (part) => pageOf(await read('orderSearch', access, { body: { filter: part.filter, pagination: { pageSize: 20 }, sort: part.sort } }), part),
    async (page, part) => pageOf(await read('orderNextPage', access, { target: page }), part),
  )
  return { orders: r.rows, next: r.next, problem: r.problem }
}

// Flipkart's returns have no SKU, so it comes from the order items. Without it the returns are still useful.
async function skusOf(access, itemIds) {
  const unique = [...new Set(itemIds.filter(Boolean))]
  const skus = new Map()
  try {
    for (let i = 0; i < unique.length; i += ITEMS_PER_CALL) {
      const r = await read('orderItems', access, { target: unique.slice(i, i + ITEMS_PER_CALL) })
      for (const item of r.shipments.flatMap((s) => s.orderItems)) if (item.sku) skus.set(item.orderItemId, item.sku)
    }
  } catch (err) {
    if (!(err instanceof ApiError)) throw err
  }
  return skus
}

/** Returns made on these days: by buyers, and parcels the courier brings back because they were not delivered. */
export async function searchReturns(accountId, { show, from, to, next }) {
  const access = await connectedAccount(accountId)
  const pageOf = (r, source) => ({ nextPage: (r.hasMore && r.nextUrl) || null, rows: r.returnItems.map((i) => ({ ...i, source })) })
  const r = await readParts(
    RETURN_SOURCES[show],
    next,
    async (source) => pageOf(await read('returnSearch', access, { target: { source, createdAfter: startOf(from), createdBefore: endOf(to) } }), source),
    async (page, source) => pageOf(await read('returnNextPage', access, { target: page }), source),
  )
  const skus = await skusOf(access, r.rows.map((i) => i.orderItemId))
  const returns = r.rows.map((i) => ({
    id: i.returnId,
    orderId: i.orderId ?? null,
    sku: skus.get(i.orderItemId) ?? null,
    quantity: i.quantity ?? null,
    source: i.source === 'customer_return' ? 'buyer' : 'courier',
    returnedAt: i.createdDate ?? null,
    reason: i.reason ?? null,
    detail: i.subReason ?? null,
    trackingId: i.trackingId ?? null,
    courier: i.courierName ?? null,
    status: i.status ?? null,
    shipmentStatus: i.shipmentStatus ?? null,
  }))
  return { returns, skusMissing: returns.some((i) => !i.sku), next: r.next, problem: r.problem }
}
