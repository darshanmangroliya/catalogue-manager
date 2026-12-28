import ApiError from '../../utils/ApiError.js'

// A problem with the AI service, with a message the seller can act on. `kind` decides whether the backup provider is
// tried: a reached limit or a service that is down, but not a wrong key or a refused request.
// The HTTP status is never 401: the website reads 401 as "signed out".
const STATUS = { minute: 429, day: 429, unavailable: 503, key: 400, setup: 400, refused: 422, answer: 422 }

export class AiError extends ApiError {
  constructor(kind, message) {
    super(STATUS[kind] || 503, message)
    this.kind = kind
  }

  get tryBackup() {
    return ['minute', 'day', 'unavailable'].includes(this.kind)
  }
}

const SAVED = 'Your work is saved.'

export const minuteLimit = (label, seconds) =>
  new AiError('minute', `${label}: too many requests in the last minute. Wait ${seconds ? `about ${seconds} seconds` : 'a minute'}, then try again. ${SAVED}`)
export const dayLimit = (label, hint = '') =>
  new AiError('day', `${label}: today's free limit is used up.${hint ? ` ${hint}` : ''} ${SAVED} You can go on without AI.`)
export const badKey = (label, where) => new AiError('key', `${label} did not accept the API key. Check ${where} in backend/.env, then restart the app.`)
// A paid project without credit answers 402. The app is meant to run on the free plan only.
export const paidPlan = (label) => new AiError('key', `${label} asked for payment, so this key belongs to a paid project. Nothing was written. Use a key from a project without billing.`)
export const badModel = (label, model, where) => new AiError('setup', `${label} does not have the model “${model}”. Check ${where} in backend/.env, then restart the app.`)
export const unavailable = (label) => new AiError('unavailable', `${label} is not answering right now. Try again in a few minutes. ${SAVED}`)
export const refused = (label) => new AiError('refused', `${label} refused this request. Try other photos, or change the details, then try again.`)
export const badAnswer = (label) => new AiError('answer', `${label} gave an answer that could not be read. Press the button again.`)

/** POSTs JSON; network problems and timeouts become "not answering". Returns { status, body, headers }. */
export async function postJson(label, url, { headers = {}, body, timeout = 90000 }) {
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
      redirect: 'error', // the key and photos go to this address only, never on to another one
    })
  } catch {
    throw unavailable(label)
  }
  return { status: res.status, headers: res.headers, body: await res.json().catch(() => ({})) }
}

/** The JSON object in an answer (some models wrap it in a ``` block). */
export function parseJson(label, text) {
  const t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try {
    const out = JSON.parse(t)
    if (out && typeof out === 'object') return out
  } catch { /* handled below */ }
  throw badAnswer(label)
}
