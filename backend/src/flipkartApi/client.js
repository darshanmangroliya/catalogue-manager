import { z } from 'zod'
import FlipkartConnection from './models/FlipkartConnection.js'

// The only file that talks to Flipkart. It can make only the calls listed in CALLS, all of them official and free
// (API licence agreement, clause 11.1). Flipkart's Reports APIs are paid: never add them here.
// Docs: https://seller.flipkart.com/api-docs/

const HOST = 'https://api.flipkart.net'

const CALLS = {
  // Keys -> access token (client_credentials, for a seller's own "self access" application).
  token: {
    label: 'sign-in',
    method: 'GET',
    path: '/oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api',
    timeoutMs: 15000,
    response: z.object({ access_token: z.string().min(1), expires_in: z.coerce.number().positive() }),
  },
  // Reads listings, up to 20 at a time. It changes nothing on Flipkart.
  productSearch: {
    label: 'reading listings',
    method: 'POST',
    path: '/sellers/listings/v3/product/search',
    timeoutMs: 15000,
    // At least one of the two must be there. A store without listings can have the other one empty or missing.
    response: z
      .object({
        totalListingsCount: z.coerce.number().nonnegative().nullish(),
        listingData: z.array(z.object({ sellerId: z.union([z.string(), z.number()]).nullish() }).nullish()).nullish(),
      })
      .refine((r) => r.totalListingsCount != null || r.listingData != null),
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

// Field names only, never values: "{listingData list of 20: {sku, sellerId}}"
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

/** Makes one call for one seller account. `authorization` is the header value; `body` is sent as JSON;
 * `secrets` are never repeated in an error message. */
export async function callFlipkart(name, { accountId, authorization, body, secrets }) {
  const call = CALLS[name]
  if (!call) throw new Error(`Unknown Flipkart call: ${name}`)
  await countRequest(accountId)
  const started = Date.now()
  let res
  let text
  try {
    res = await fetch(HOST + call.path, {
      method: call.method,
      headers: { Authorization: authorization, ...(body ? { 'Content-Type': 'application/json' } : {}) },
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
  const parsed = call.response.safeParse(json)
  if (!res.ok || !parsed.success) {
    const err = unexpected(call, res, json, parsed.error?.issues[0], [...secrets, authorization.split(' ')[1]])
    log(name, accountId, err.message, started)
    throw err
  }
  return parsed.data
}
