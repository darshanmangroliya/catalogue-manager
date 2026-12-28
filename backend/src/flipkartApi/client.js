import { z } from 'zod'
import FlipkartConnection from './models/FlipkartConnection.js'

// The only file that talks to Flipkart. It can make only the calls listed in CALLS, all of them official and free
// (API licence agreement, clause 11.1). Flipkart's Reports APIs are paid: never add them here.
// Docs: https://seller.flipkart.com/api-docs/

const number = z.coerce.number().nullish().catch(null)
const text = z.string().nullish().catch(null)

// What Flipkart says about each SKU of a change. One SKU can fail while the others succeed.
const reasons = z.array(z.object({ description: text }).nullish()).nullish().catch(null)
const changeResults = z.record(z.string(), z.object({ status: text, errors: reasons, attribute_errors: reasons }).nullish().catch(null))

// An ID that must be there, sent as text or as a number.
const id = z.union([z.string().min(1), z.number()]).transform(String)
const optionalId = id.nullish().catch(null)

const HOST = 'https://api.flipkart.net'
const SHIPMENTS = '/sellers/v3/shipments'
const RETURNS = '/sellers/v2/returns'

// Flipkart sends the address of the next page, without the version in front: "/shipments/filter/?next_token=..." and
// "/returns/search/<token>". It is used exactly as sent, because the token can be in the path, but only when it stays
// under the same list, so a wrong or changed address can never take the access token anywhere else.
function nextPage(address, label, api, list) {
  const [, path = '', query = ''] = /^(?:https:\/\/api\.flipkart\.net)?(?:\/sellers)?(?:\/v\d)?(\/[^?#\\\s]*)(\?[^#\s]*)?$/.exec(address) || []
  const inList = path === list || path.startsWith(`${list}/`)
  if (!inList || /(^|\/)(\.|%2e){1,2}(\/|$)/i.test(path)) {
    throw new FlipkartError('response', `${MESSAGES.response} Details: ${label}; next page address ${hider([])(path) || 'not usable'}.`)
  }
  return api + path + query
}
const inQuery = (values) => `?${new URLSearchParams(values)}`

// Only what the Orders and Returns pages show. Anything else Flipkart sends, such as a buyer's comment, is dropped here.
const shipmentPage = z.object({
  hasMore: z.boolean().nullish(),
  nextPageUrl: z.string().nullish(),
  shipments: z.array(z.object({
    dispatchByDate: text,
    orderItems: z.array(z.object({
      orderItemId: id,
      orderId: optionalId,
      orderDate: text,
      cancellationDate: text,
      cancellationReason: text,
      sku: text,
      quantity: number,
      status: text,
      priceComponents: z.object({ sellingPrice: number, totalPrice: number }).nullish().catch(null),
    })),
  })),
})
const returnPage = z.object({
  hasMore: z.boolean().nullish(),
  nextUrl: z.string().nullish(),
  returnItems: z.array(z.object({
    returnId: id,
    orderId: optionalId,
    orderItemId: optionalId,
    trackingId: optionalId,
    courierName: text,
    quantity: number,
    status: text,
    shipmentStatus: text,
    reason: text,
    subReason: text,
    createdDate: text,
  })),
})

const CALLS = {
  // Keys -> access token (client_credentials, for a seller's own "self access" application).
  token: {
    label: 'sign-in',
    method: 'GET',
    path: '/oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api',
    timeoutMs: 15000,
    response: z.object({ access_token: z.string().min(1), expires_in: z.coerce.number().positive() }),
  },
  // Reads the IDs and SKUs of a seller's listings, up to 500 at a time. It changes nothing on Flipkart.
  // Don't use /listings/v3/product/search: it is in Flipkart's docs, but the live API answers 404 (December 2026).
  listingSearch: {
    label: 'reading listings',
    method: 'POST',
    path: '/sellers/listings/v3/search',
    timeoutMs: 15000,
    response: z.object({
      has_more: z.boolean().nullish(),
      next_page_id: z.string().nullish(),
      listings: z.array(z.object({ listing_id: z.string().nullish(), product_id: z.string().nullish(), sku_id: z.string().nullish() }).nullish()),
    }),
  },
  // Reads price, stock and status of up to 10 SKUs. It changes nothing on Flipkart.
  listingDetails: {
    label: 'reading listing details',
    method: 'POST',
    path: '/sellers/listings/v3/details',
    timeoutMs: 15000,
    // `available` is keyed by SKU. One odd field must not hide the rest of a listing, so it reads as empty.
    response: z.object({
      available: z
        .record(
          z.string(),
          z.object({
            product_id: text,
            title: text, // not in Flipkart's docs, shown when it is sent
            product_title: text,
            price: z.object({ mrp: number, selling_price: number, flipkart_selling_price: number }).nullish().catch(null),
            listing_status: text,
            archived_status: text,
            locations: z.array(z.object({ id: text, status: text, inventory: number, pending_inventory: number })).nullish().catch(null),
          }).nullish(),
        )
        .nullish(),
    }),
  },
  // Orders and returns. All five only read, and none of them asks for a buyer's name, address or phone number.
  // 20 shipments a page.
  orderSearch: { label: 'reading orders', method: 'POST', path: `${SHIPMENTS}/filter/`, timeoutMs: 15000, response: shipmentPage },
  orderNextPage: { label: 'reading more orders', method: 'GET', path: (next) => nextPage(next, 'reading more orders', '/sellers/v3', '/shipments/filter'), timeoutMs: 15000, response: shipmentPage },
  // Up to 100 order items.
  orderItems: { label: 'reading the SKUs of returns', method: 'GET', path: (ids) => `${SHIPMENTS}${inQuery({ orderItemIds: ids.join(',') })}`, timeoutMs: 15000, response: shipmentPage },
  // 25 returns a page.
  returnSearch: { label: 'reading returns', method: 'GET', path: (filter) => RETURNS + inQuery(filter), timeoutMs: 15000, response: returnPage },
  returnNextPage: { label: 'reading more returns', method: 'GET', path: (next) => nextPage(next, 'reading more returns', '/sellers/v2', '/returns'), timeoutMs: 15000, response: returnPage },
  // These two change live listings, up to 10 SKUs at a time. Only changes.service.js uses them, after the user confirmed.
  updatePrice: {
    label: 'changing prices',
    method: 'POST',
    path: '/sellers/listings/v3/update/price',
    timeoutMs: 15000,
    response: changeResults,
  },
  updateStock: {
    label: 'changing stock',
    method: 'POST',
    path: '/sellers/listings/v3/update/inventory',
    timeoutMs: 15000,
    response: changeResults,
  },
}

// Flipkart allows 1,000 requests in any hour per seller. Staying below it leaves room for other tools.
export const HOURLY_LIMIT = 900
const HOUR = 60 * 60 * 1000

// kind: auth | forbidden | rate | network | server | response
export class FlipkartError extends Error {
  constructor(kind, message) {
    super(message)
    this.kind = kind
  }
}

const MESSAGES = {
  auth: 'Flipkart did not accept the keys.',
  forbidden: 'Flipkart refused access.',
  rate: 'Flipkart says there were too many requests. Wait an hour and try again.',
  network: "Couldn't reach Flipkart. Check your internet connection and try again.",
  server: 'Flipkart has a problem right now. Try again in a few minutes.',
  response: 'Flipkart gave an answer the app does not understand.',
}
const fail = (kind) => new FlipkartError(kind, MESSAGES[kind])

// What may be shown of an answer the app can't use: field names, and Flipkart's own error code and text. The secrets
// of this request, and anything else long enough to be a key, are taken out.
function hider(secrets) {
  // Longest first: a token can contain the Application ID.
  const known = secrets.filter(Boolean).sort((a, b) => b.length - a.length)
  return (text) => {
    let safe = String(text)
    for (const secret of known) safe = safe.replaceAll(secret, '[hidden]')
    return safe.replace(/[A-Za-z0-9+/=_-]{24,}/g, '[hidden]').replace(/\s+/g, ' ').trim().slice(0, 160)
  }
}

// Field names only, never values: "{listings list of 20: {listing_id, sku_id}}"
function shapeOf(value, hide, depth = 0) {
  if (value === null) return 'empty'
  if (typeof value !== 'object') return typeof value
  if (depth > 3) return '...'
  if (Array.isArray(value)) return `list of ${value.length}${value.length ? `: ${shapeOf(value[0], hide, depth + 1)}` : ''}`
  const fields = Object.entries(value).slice(0, 15)
  return `{${fields.map(([name, v]) => hide(name) + (v && typeof v === 'object' ? ` ${shapeOf(v, hide, depth + 1)}` : '')).join(', ')}}`
}

function unexpected(call, res, json, problem, secrets) {
  const hide = hider(secrets)
  const parts = [call.label, `status ${res.status}`, hide((res.headers.get('content-type') || 'no content type').split(';')[0])]
  if (json === undefined) parts.push('not JSON')
  else {
    parts.push(`fields ${shapeOf(json, hide).slice(0, 400)}`)
    const error = [json?.errors].flat()[0] || json || {}
    const texts = [error.code, error.error, error.description, error.error_description, error.message].filter((t) => ['string', 'number'].includes(typeof t))
    if (texts.length) parts.push(`Flipkart says: ${texts.map(hide).join(', ')}`)
  }
  if (res.ok && json !== undefined && problem) parts.push(hide(`${problem.path.join('.') || 'answer'}: ${problem.message}`))
  return new FlipkartError('response', `${MESSAGES.response} Details: ${parts.join('; ')}.`)
}

/** How many requests this account sent in the last hour. */
export async function requestsLastHour(accountId) {
  const c = await FlipkartConnection.findOne({ account: accountId }).select('+requestTimes').lean()
  const since = Date.now() - HOUR
  return (c?.requestTimes || []).filter((t) => new Date(t).getTime() > since).length
}

// Counts the request before it is sent, in the database, so two computers sharing it share the limit too.
async function countRequest(accountId) {
  const now = new Date()
  await FlipkartConnection.updateOne({ account: accountId }, { $pull: { requestTimes: { $lte: new Date(now - HOUR) } } })
  const r = await FlipkartConnection.updateOne(
    { account: accountId, [`requestTimes.${HOURLY_LIMIT - 1}`]: { $exists: false } },
    { $push: { requestTimes: now } },
  )
  if (r.modifiedCount !== 1) {
    throw new FlipkartError('rate', `This account has used its ${HOURLY_LIMIT} requests for the hour. Try again later.`)
  }
}

// Never logs keys, tokens, request bodies or the values in Flipkart's answers.
function log(name, accountId, result, started) {
  if (process.env.NODE_ENV !== 'test') console.log(`[flipkart-api] ${name} account ${accountId}: ${result} (${Date.now() - started} ms)`)
}

/** Makes one call for one seller account. `authorization` is the header value; `body` is sent as JSON; `target` is what
 * a call with a path of its own needs, such as the next page;
 * `secrets` are never repeated in an error message. */
export async function callFlipkart(name, { accountId, authorization, body, target, secrets }) {
  const call = CALLS[name]
  if (!call) throw new Error(`Unknown Flipkart call: ${name}`)
  const path = typeof call.path === 'function' ? call.path(target) : call.path
  await countRequest(accountId)
  const started = Date.now()
  let res
  let text
  try {
    res = await fetch(HOST + path, {
      method: call.method,
      headers: { Authorization: authorization, ...(body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error', // the keys must never follow a redirect to another address
      signal: AbortSignal.timeout(call.timeoutMs),
    })
    text = await res.text()
  } catch {
    log(name, accountId, 'no answer', started)
    throw fail('network')
  }
  log(name, accountId, res.status, started)
  if (res.status === 401 || (name === 'token' && res.status === 400)) throw fail('auth')
  if (res.status === 403) throw fail('forbidden')
  if (res.status === 429) throw fail('rate')
  if (res.status >= 500) throw fail('server')
  let json
  try {
    json = JSON.parse(text)
  } catch {
    json = undefined
  }
  const answer = call.response.safeParse(json)
  if (!res.ok || !answer.success) {
    const err = unexpected(call, res, json, answer.error?.issues[0], [...secrets, authorization.split(' ')[1]])
    log(name, accountId, err.message, started)
    throw err
  }
  return answer.data
}
