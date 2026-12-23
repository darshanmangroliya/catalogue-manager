import { z } from 'zod'
import FlipkartConnection from './models/FlipkartConnection.js'

// The only file that talks to Flipkart. It can make only the calls listed in CALLS, all of them official and free
// (API licence agreement, clause 11.1). Flipkart's Reports APIs are paid: never add them here.
// Docs: https://seller.flipkart.com/api-docs/

const HOST = 'https://api.flipkart.net'

const CALLS = {
  // Keys -> access token (client_credentials, for a seller's own "self access" application).
  token: {
    method: 'GET',
    path: '/oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api',
    timeoutMs: 15000,
    response: z.object({ access_token: z.string().min(1), expires_in: z.coerce.number().positive() }),
  },
  // Reads listings, up to 20 at a time. It changes nothing on Flipkart.
  productSearch: {
    method: 'POST',
    path: '/sellers/listings/v3/product/search',
    timeoutMs: 15000,
    response: z.object({
      totalListingsCount: z.coerce.number().nonnegative(),
      listingData: z.array(z.object({ sellerId: z.coerce.string().optional() })).nullish(),
    }),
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

// Never logs keys, tokens, request bodies or Flipkart's answers.
function log(name, accountId, result, started) {
  if (process.env.NODE_ENV !== 'test') console.log(`[flipkart-api] ${name} account ${accountId}: ${result} (${Date.now() - started} ms)`)
}

/** Makes one call for one seller account. `authorization` is the header value; `body` is sent as JSON. */
export async function callFlipkart(name, { accountId, authorization, body }) {
  const call = CALLS[name]
  if (!call) throw new Error(`Unknown Flipkart call: ${name}`)
  await countRequest(accountId)
  const started = Date.now()
  let res
  let text
  try {
    res = await fetch(HOST + call.path, {
      method: call.method,
      headers: { Authorization: authorization, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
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
  if (!res.ok) throw fail('response')
  let json
  try {
    json = JSON.parse(text)
  } catch {
    throw fail('response')
  }
  const parsed = call.response.safeParse(json)
  if (!parsed.success) throw fail('response')
  return parsed.data
}
