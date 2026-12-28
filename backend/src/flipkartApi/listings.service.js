import ApiError from '../utils/ApiError.js'
import { connectedAccount } from './auth.service.js'
import { callFlipkart, FlipkartError } from './client.js'

// Reads an account's listings live from Flipkart. Nothing is saved: Flipkart's licence (clause 5.4) limits storing
// what its API returns. Nothing is changed on Flipkart either.

export const PER_CALL = 10 // SKUs in one details call

/** One call that reads. `request` is { body } or { target }. */
export async function read(name, access, request) {
  try {
    return await callFlipkart(name, { ...access, ...request })
  } catch (err) {
    if (!(err instanceof FlipkartError)) throw err
    // Never passed on as a 401: the browser would take that as signed out of this app.
    if (['auth', 'forbidden'].includes(err.kind)) throw ApiError.badRequest('Flipkart no longer accepts this connection. Open Connections and press Test connection.')
    throw new ApiError(503, err.message)
  }
}

/** One page of up to 500 listings: ID, FSN and SKU only. `status` is ACTIVE, INACTIVE or null for both. */
export async function searchListings(accountId, { status, pageId }) {
  const r = await read('listingSearch', await connectedAccount(accountId), { body: { filters: status ? { listing_status: status } : {}, page_id: pageId } })
  return {
    listings: r.listings.filter((l) => l?.sku_id).map((l) => ({ sku: l.sku_id, fsn: l.product_id || null, listingId: l.listing_id || null })),
    nextPageId: (r.has_more && r.next_page_id) || null,
  }
}

export function stockOf(locations) {
  const counts = (locations || []).map((l) => l.inventory).filter((n) => n != null)
  return counts.length ? counts.reduce((a, b) => a + b, 0) : null
}

export const statusOf = (d) => (d.archived_status === 'ARCHIVED' ? 'ARCHIVED' : d.listing_status || null)

export const priceOf = (d) => ({ mrp: d.price?.mrp ?? null, sellingPrice: d.price?.selling_price ?? d.price?.flipkart_selling_price ?? null })

/** What Flipkart sends for these SKUs, by SKU. A SKU it has no details for is left out. */
export async function readDetails(access, skus) {
  const unique = [...new Set(skus)]
  const found = new Map()
  for (let i = 0; i < unique.length; i += PER_CALL) {
    const r = await read('listingDetails', access, { body: { sku_ids: unique.slice(i, i + PER_CALL) } })
    for (const [sku, d] of Object.entries(r.available || {})) if (d) found.set(sku, d)
  }
  return found
}

/** Price, stock and status by SKU. */
export async function listingDetails(accountId, skus) {
  const found = await readDetails(await connectedAccount(accountId), skus)
  return [...found].map(([sku, d]) => ({ sku, title: d.title || d.product_title || null, ...priceOf(d), stock: stockOf(d.locations), status: statusOf(d) }))
}
