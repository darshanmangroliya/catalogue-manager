// Write with AI (New Catalogue, step 4). The AI services and Cloudinary are replaced by a pretend fetch(), so no key is needed and no
// free requests are used. What is checked: the free-limit and key messages, the backup provider, saved results being
// reused, the rules on claims, and that nothing outside its own collections changes.
import { test, before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import mongoose from 'mongoose'
import request from 'supertest'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'
import { TEXT } from '../src/aiListing/schemas.js'

const KEYS = ['AI_LOCAL_ONLY', 'AI_PROVIDER', 'AI_BACKUP_PROVIDER', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'GROQ_API_KEY', 'GROQ_MODEL', 'OLLAMA_URL', 'OLLAMA_MODEL']
const before_ = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]))
const realFetch = globalThis.fetch
const CLOUD = 'https://res.cloudinary.com/demo/image/upload/'
const photos = [{ url: `${CLOUD}v1/catalogue-manager/a.jpg`, role: 'front' }, { url: `${CLOUD}v1/catalogue-manager/b.jpg`, role: 'pallu' }]

let app
let agent
let calls // every request to an AI service: { url, headers, body }
let answer // what the AI service answers: (call) => Response

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers })
const gemini = (data) => json(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(data) }] } }] })
const saw = (value, clear = true) => ({ value, clear })
const analysis = (patch = {}) => ({
  isSaree: true, baseColour: saw('Blue'), secondaryColours: saw('Gold'), fabricLook: saw('Shiny'), print: saw('Small dots'), border: saw('Wide gold border'),
  pallu: saw('Peacock motif'), blouse: saw(''), decoration: saw('Gold thread-like shine'), style: saw('Festive'), occasions: saw('Wedding, festive', false), appeal: saw('Buyers who like contrast borders'), ...patch,
})
// An answer with every field that the request's schema asks for.
function fill(schema, path = '') {
  if (schema.type === 'object') return Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, fill(v, path ? `${path}.${k}` : k)]))
  if (schema.type === 'array') return ['blue saree', 'saree with gold border', 'festive saree', 'party saree', `${path} line`]
  return `Blue saree with gold border (${path})`
}
const writeAll = (call) => gemini(fill(call.body.generationConfig.responseJsonSchema))
const standard = (call) => (call.body.generationConfig.responseJsonSchema.properties.isSaree ? gemini(analysis()) : writeAll(call))

before(async () => { app = await startTestApp() })
after(async () => {
  for (const k of KEYS) if (before_[k] === undefined) delete process.env[k]; else process.env[k] = before_[k]
  await stopTestApp()
})
beforeEach(async () => {
  await clearDB()
  for (const k of KEYS) delete process.env[k]
  process.env.GEMINI_API_KEY = 'test-gemini-key'
  await mongoose.connection.collection('appsettings').insertOne({ _id: 'cloudinary', data: { cloudName: 'demo', apiKey: '1' } })
  calls = []
  answer = standard
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith(CLOUD)) { calls.photos = [...(calls.photos || []), String(url)]; return new Response(Buffer.from('jpg')) }
    const call = { url: String(url), headers: init.headers, body: JSON.parse(init.body) }
    calls.push(call)
    return answer(call)
  }
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})
afterEach(() => { globalThis.fetch = realFetch })

const analyse = (body = { photos }) => agent.post('/api/ai-listing/analyse').send(body)
const write = (l, targets = Object.keys(TEXT), patch = {}) => agent.post(`/api/ai-listing/${l.id}/generate`).send({ attributes: l.attributes, content: l.content, targets, ...patch })

test('ai: signed-in users only', async () => {
  assert.equal((await request(app).get('/api/ai-listing/status')).status, 401)
  assert.equal((await request(app).post('/api/ai-listing/analyse').send({ photos })).status, 401)
})

test('ai: without a key the page is told, nothing is sent, and the rest of the app works', async () => {
  delete process.env.GEMINI_API_KEY
  const { status } = (await agent.get('/api/ai-listing/status')).body
  assert.equal(status.configured, false)
  assert.match(status.message, /GEMINI_API_KEY/)
  const res = await analyse()
  assert.equal(res.status, 400)
  assert.match(res.body.error.message, /not set up/)
  assert.equal(calls.length, 0)
  assert.equal((await agent.get('/api/catalogue-drafts')).status, 200)
  process.env.AI_PROVIDER = 'something-else'
  assert.match((await agent.get('/api/ai-listing/status')).body.status.message, /gemini, groq, ollama/)
})

test('ai: the key goes in a header and is never sent to the browser', async () => {
  const res = await analyse()
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(calls[0].headers['x-goog-api-key'], 'test-gemini-key')
  assert.ok(!calls[0].url.includes('test-gemini-key'))
  const status = await agent.get('/api/ai-listing/status')
  assert.ok(!JSON.stringify([res.body, status.body]).includes('test-gemini-key'))
  assert.equal(status.body.status.usedToday, 1)
})

test('ai: analysis sends small copies of the photos, and unproven details start unconfirmed', async () => {
  const l = (await analyse()).body.listing
  assert.equal(calls[0].body.contents[0].parts.filter((p) => p.inlineData).length, 2)
  assert.ok(calls.photos.every((u) => u.includes('c_limit,w_1024')))
  assert.deepEqual(l.attributes.baseColour, { value: 'Blue', confirmed: true, source: 'photo' })
  assert.equal(l.attributes.occasions.confirmed, false) // the AI was not sure
  for (const k of ['fabricLook', 'decoration', 'blouse']) assert.equal(l.attributes[k].confirmed, false, k) // a photo can't prove these
})

test('ai: the same photos reuse the saved analysis; "fresh" looks again; your own details are kept', async () => {
  const l = (await analyse()).body.listing
  await analyse()
  assert.equal(calls.length, 1)
  await agent.put(`/api/ai-listing/${l.id}`).send({ attributes: { ...l.attributes, fabric: { value: 'Art silk', confirmed: true, source: 'you' } } })
  const again = (await analyse({ id: l.id, photos, fresh: true })).body.listing
  assert.equal(calls.length, 2)
  assert.equal(again.id, l.id)
  assert.equal(again.attributes.fabric.value, 'Art silk')
})

test('ai: your description goes to the analysis and the text, and what it says starts confirmed', async () => {
  const notes = 'Soft art silk saree, 4 inch zari border.\nNo embroidery'
  const say = (value, fromSeller, clear = true) => ({ value, clear, fromSeller })
  const found = Object.fromEntries(Object.entries(analysis()).map(([k, v]) => [k, k === 'isSaree' ? v : { ...v, fromSeller: false }]))
  answer = (c) => {
    if (!c.body.generationConfig.responseJsonSchema.properties.isSaree) return writeAll(c)
    return gemini({ ...found, border: say('4 inch zari border', true, false), pallu: say('Banarasi pallu', false), print: say('Peacock', true, false), decoration: say('Embroidery', true), fabric: 'Soft art silk', work: 'Zari', facts: '' })
  }
  let l = (await analyse({ photos, notes })).body.listing
  assert.ok(calls[0].body.contents[0].parts.some((p) => p.text?.includes(notes)))
  assert.equal(l.analysedNotes, notes)
  assert.deepEqual(l.attributes.border, { value: '4 inch zari border', confirmed: true, source: 'notes' })
  assert.deepEqual(l.attributes.fabric, { value: 'Soft art silk', confirmed: true, source: 'notes' })
  assert.equal(l.attributes.baseColour.source, 'photo')
  assert.equal(l.attributes.pallu.confirmed, false) // "Banarasi" is not in the description
  assert.equal(l.attributes.print.confirmed, false) // the AI says it is in the description, but it isn't
  assert.equal(l.attributes.decoration.confirmed, false) // the description says "No embroidery"
  assert.equal(l.attributes.facts, undefined)

  l = (await write(l)).body.listing
  const prompt = calls[1].body.contents[0].parts[0].text
  assert.match(prompt.split('Not confirmed')[0], /the seller's own description: Soft art silk saree, 4 inch zari border\.; No embroidery/)
  const warn = async (title) => (await agent.put(`/api/ai-listing/${l.id}`).send({ content: { titles: { best: title } } })).body.listing.warnings.filter((w) => w.path === 'titles.best').length
  assert.equal(await warn('Art silk saree with zari border'), 0)
  assert.equal(await warn('Embroidery saree'), 1)

  // The same description again: the saved result. Another one: a new look, with the fabric from the new description.
  await analyse({ photos, notes })
  assert.equal(calls.length, 2)
  answer = () => gemini({ ...found, fabric: 'Cotton', work: '', facts: '' })
  l = (await analyse({ id: l.id, photos, notes: 'Cotton saree' })).body.listing
  assert.equal(calls.length, 3)
  assert.equal(l.attributes.fabric.value, 'Cotton')
  assert.equal(l.attributes.work, undefined)
  // Without a description the AI is not even asked for the fabric.
  answer = standard
  l = (await analyse({ id: l.id, photos })).body.listing
  assert.equal(calls[3].body.generationConfig.responseJsonSchema.properties.fabric, undefined)
  assert.equal(l.attributes.notes, undefined)
  assert.equal((await analyse({ photos, notes: 'x'.repeat(1001) })).status, 400)
})

test('ai: photos from other websites are refused', async () => {
  const res = await analyse({ photos: [{ url: 'https://example.com/a.jpg', role: 'front' }] })
  assert.equal(res.status, 400)
  assert.equal(calls.length, 0)
})

test('ai: a full request writes 10 titles and separate Flipkart and Meesho text, without sending photos again', async () => {
  const l = (await analyse()).body.listing
  const res = await write(l)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  const { content } = res.body.listing
  assert.equal(Object.keys(content.titles).length, 10)
  assert.equal(content.flipkart.keyFeatures.length, 5)
  assert.equal(content.meesho.highlights.length, 5)
  assert.notEqual(content.flipkart.description, content.meesho.description)
  assert.equal(calls.length, 2)
  assert.equal(calls[1].body.contents[0].parts.filter((p) => p.inlineData).length, 0)
  const prompt = calls[1].body.contents[0].parts[0].text
  const [confirmed, rest] = prompt.split('Not confirmed')
  assert.match(confirmed, /base colour: Blue/)
  assert.match(rest, /look of the cloth: Shiny/)
  assert.ok(!confirmed.includes('Shiny'))
  // Pressed again with nothing changed: the saved text, no new request. Changed details or "fresh": a new one.
  await write(res.body.listing)
  assert.equal(calls.length, 2)
  await write(res.body.listing, Object.keys(TEXT), { fresh: true })
  assert.equal(calls.length, 3)
})

test('ai: only the picked marketplace is written, and the other one can be added later', async () => {
  let l = (await analyse()).body.listing
  const some = ['titles', 'meesho', 'keywords', 'tips']
  l = (await write(l, some)).body.listing
  assert.equal(l.content.flipkart, undefined)
  await write(l, some) // nothing changed: the saved text
  assert.equal(calls.length, 2)
  const both = (await write(l, ['flipkart'])).body.listing
  assert.equal(calls.length, 3)
  assert.ok(both.content.flipkart.description)
  assert.deepEqual(both.content.meesho, l.content.meesho)
})

test('ai: one field or one section is written again; everything else, with your edits, stays', async () => {
  let l = (await analyse()).body.listing
  l = (await write(l)).body.listing
  l.content.meesho.productName = 'My own name'
  answer = (c) => { assert.deepEqual(Object.keys(c.body.generationConfig.responseJsonSchema.properties), ['flipkart']); return gemini({ flipkart: { title: 'A new title' } }) }
  const after_ = (await write(l, ['flipkart.title'])).body.listing
  assert.equal(after_.content.flipkart.title, 'A new title')
  assert.equal(after_.content.flipkart.description, l.content.flipkart.description)
  assert.equal(after_.content.meesho.productName, 'My own name')
  assert.equal((await write(l, ['flipkart.nothing'])).status, 400)
  assert.equal((await write(l, ['constructor'])).status, 400)
})

test('ai: two identical requests at the same moment use one AI request', async () => {
  const l = (await analyse()).body.listing
  answer = async (c) => { await new Promise((r) => setTimeout(r, 150)); return writeAll(c) }
  const [a, b] = await Promise.all([write(l), write(l)])
  assert.deepEqual([a.status, b.status], [200, 200])
  assert.equal(calls.length, 2) // 1 analysis + 1 text
})

test('ai: minute limit, daily limit, wrong key, wrong model and an outage each say what to do', async () => {
  const cases = [
    [json(429, { error: { status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] }, { retryDelay: '23s' }] } }), 429, /last minute.*24 seconds/],
    [json(429, { error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } }), 429, /today's free limit/],
    [json(429, { error: { code: 'quota_exceeded', message: 'Daily quota' } }), 429, /today's free limit/],
    [json(400, { error: { code: 400, status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }), 400, /did not accept the API key/],
    [json(401, { error: { code: 'authentication' } }), 400, /did not accept the API key/], // never 401: that would sign you out
    [json(404, { error: {} }), 400, /does not have the model/],
    [json(503, { error: {} }), 503, /not answering/],
    [json(200, { promptFeedback: { blockReason: 'SAFETY' } }), 422, /refused/],
    [json(200, { candidates: [{ content: { parts: [{ text: 'not json' }] } }] }), 422, /could not be read/],
    [gemini({ isSaree: true }), 422, /left out part/],
  ]
  for (const [response, status, message] of cases) {
    answer = () => response
    const res = await analyse()
    assert.equal(res.status, status, JSON.stringify(res.body))
    assert.match(res.body.error.message, message)
  }
  answer = () => { throw new TypeError('fetch failed') }
  assert.equal((await analyse()).status, 503)
})

test('ai: a reached limit keeps the edits that were sent with the request', async () => {
  const l = (await analyse()).body.listing
  answer = () => json(429, { error: { code: 'quota_exceeded' } })
  assert.equal((await write({ ...l, content: { meesho: { productName: 'Typed by me' } } })).status, 429)
  assert.equal((await agent.get(`/api/ai-listing/${l.id}`)).body.listing.content.meesho.productName, 'Typed by me')
})

test('ai: the backup is used when the main one is at its limit, but not for a wrong key', async () => {
  Object.assign(process.env, { AI_BACKUP_PROVIDER: 'groq', GROQ_API_KEY: 'test-groq-key' })
  const limited = json(429, { error: { code: 'quota_exceeded' } })
  answer = (c) => (c.url.includes('googleapis') ? limited.clone() : json(200, { choices: [{ message: { content: JSON.stringify(analysis()) } }] }))
  const more = [...photos, { url: `${CLOUD}v1/catalogue-manager/c.jpg`, role: 'border' }]
  const res = await analyse({ photos: more })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.listing.provider, 'Groq')
  const { body, headers } = calls[1]
  assert.equal(headers.Authorization, 'Bearer test-groq-key')
  assert.equal(body.messages[1].content.filter((p) => p.type === 'image_url').length, 2)
  assert.equal(body.response_format.json_schema.strict, true)

  calls.length = 0
  answer = () => json(400, { error: { details: [{ reason: 'API_KEY_INVALID' }] } })
  assert.equal((await analyse()).status, 400)
  assert.equal(calls.length, 1)
})

test('ai: Ollama on your own computer works without a key', async () => {
  Object.assign(process.env, { AI_PROVIDER: 'ollama', OLLAMA_URL: 'http://127.0.0.1:11434/' })
  answer = (c) => { assert.equal(c.url, 'http://127.0.0.1:11434/api/chat'); assert.equal(c.body.stream, false); return json(200, { message: { content: JSON.stringify(analysis()) } }) }
  assert.equal((await analyse()).body.listing.provider, 'Ollama')
})

test('ai: unconfirmed claims are flagged, and allowed once you confirm them', async () => {
  const l = (await analyse()).body.listing
  const content = { flipkart: { title: 'Blue silk saree with zari border', description: 'Best seller saree' }, meesho: { productName: 'Navy saree', description: 'Art silk saree' } }
  const save = async (attributes) => (await agent.put(`/api/ai-listing/${l.id}`).send({ attributes, content })).body.listing.warnings
  const at = (w, path) => w.filter((x) => x.path === path).map((x) => x.message).join(' ')
  let w = await save(l.attributes)
  assert.match(at(w, 'flipkart.title'), /“silk”.*“zari”/)
  assert.match(at(w, 'flipkart.description'), /promise/)
  assert.match(at(w, 'meesho.productName'), /Meesho refuses “navy”/i)
  // Art silk confirmed: "art silk" is fine, plain "silk" still is not.
  w = await save({ ...l.attributes, fabric: { value: 'Art silk with zari', confirmed: true, source: 'you' } })
  assert.equal(at(w, 'meesho.description'), '')
  assert.match(at(w, 'flipkart.title'), /“silk”/)
  assert.ok(!at(w, 'flipkart.title').includes('zari'))
})

test('ai: keywords with an unconfirmed claim are dropped, and Meesho text gets the refused words replaced', async () => {
  const l = (await analyse()).body.listing
  answer = () => gemini({ keywords: { primary: ['blue saree', 'pure silk saree'], secondary: ['party saree'], longTail: ['blue saree with gold border'], phrases: ['blue saree with dots'], alternatives: ['blue sadi'] }, meesho: { description: 'A maroon saree.' } })
  const c = (await write(l, ['keywords', 'meesho.description'])).body.listing.content
  assert.deepEqual(c.keywords.primary, ['blue saree'])
  assert.equal(c.meesho.description, 'A deep red saree.')
})

test('ai: save notes where the text was used; an account of the other marketplace is refused', async () => {
  const l = (await analyse()).body.listing
  const acc = (await agent.post('/api/accounts').send({ marketplace: 'Meesho', storeName: 'S', sellerId: 'M-1', email: 'm@example.com' })).body.account
  const res = await agent.put(`/api/ai-listing/${l.id}`).send({ transfers: [{ marketplace: 'Meesho', accountId: acc.id }] })
  assert.equal(res.body.listing.transfers.length, 1)
  assert.equal(res.body.listing.transfers[0].accountId, acc.id)
  assert.equal((await agent.put(`/api/ai-listing/${l.id}`).send({ transfers: [{ marketplace: 'Flipkart', accountId: acc.id }] })).status, 400)
  assert.equal((await agent.get(`/api/ai-listing/${l.id}`)).body.listing.transfers.length, 1)
  assert.equal((await agent.get(`/api/ai-listing/${'a'.repeat(24)}`)).status, 404)
})

test('ai: only its own two collections are written', async () => {
  const count = async () => Object.fromEntries(await Promise.all((await mongoose.connection.db.listCollections().toArray()).map(async ({ name }) => [name, await mongoose.connection.collection(name).countDocuments()])))
  await agent.get('/api/word-rules') // the blocked words list fills itself once, whoever opens it first
  const start = await count()
  const l = (await analyse()).body.listing
  await write(l)
  const end = await count()
  const changed = Object.keys(end).filter((k) => end[k] !== (start[k] || 0)).sort()
  assert.deepEqual(changed, ['ailistings', 'aiusages'])
})

test('ai: "Without AI" writes a full listing with no service at all, even when online AI is switched off', async () => {
  Object.assign(process.env, { AI_LOCAL_ONLY: 'true' })
  const engine = 'basic'
  const notes = 'Soft art silk Banarasi saree, 4 inch zari border, contrast pallu, 0.8 m unstitched blouse piece. For wedding and party. No embroidery'
  const l = (await analyse({ photos, notes, engine })).body.listing
  const value = (k) => l.attributes[k]?.value
  assert.deepEqual([value('fabric'), value('type'), value('border'), value('blouse'), value('occasions')], ['Soft art silk', 'Banarasi', '4 inch zari border', '0.8 m unstitched blouse piece', 'wedding, party'])
  assert.equal(l.attributes.fabric.source, 'notes')
  assert.equal(value('work'), undefined) // "No embroidery"
  const attributes = { ...l.attributes, baseColour: { value: 'Blue', confirmed: true, source: 'form' } }
  const sevenColours = ['Red', 'Green', 'Pink', 'Rama', 'Maroon', 'Yellow'].map((name) => ({ name, languages: ['hi', 'gu', 'mr'] }))
  const all = [...Object.keys(TEXT), 'colours']
  const ask = (patch = {}) => write({ ...l, attributes }, all, { engine, colours: sevenColours, languages: ['hi', 'gu', 'mr'], limits: { Meesho: { name: 60, description: 300 } }, ...patch })
  const r = await ask()
  assert.equal(r.status, 200, JSON.stringify(r.body))
  const { content, warnings, provider } = r.body.listing
  assert.equal(provider, 'Without AI')
  assert.deepEqual(warnings, [])
  assert.equal(new Set(Object.values(content.titles)).size, 10)
  assert.ok(Object.values(content.titles).every((t) => t.length <= 100))
  assert.ok(content.meesho.productName.length <= 60 && content.meesho.description.length <= 300)
  assert.notEqual(content.meesho.description, content.flipkart.description)
  assert.ok(content.flipkart.description.length >= 250)
  for (const c of content.colours) assert.ok(c.keywords.length >= 25, `${c.name}: ${c.keywords.length}`)
  assert.equal(new Set(content.colours.map((c) => c.keywords[1])).size, 6)
  assert.ok(content.colours[0].keywords.includes('lal shaadi wali sadi'))
  assert.ok(!JSON.stringify(content.colours).includes('blue'))
  // Again: other words. And not one request to any AI service.
  const again = (await write({ ...l, attributes, content }, ['flipkart.description'], { engine })).body.listing.content
  assert.notEqual(again.flipkart.description, content.flipkart.description)
  assert.equal(calls.length, 0)
  // Picking Gemini while online AI is off is refused, not sent.
  assert.match((await analyse({ photos, engine: 'gemini' })).body.error.message, /switched off/)
  assert.equal(calls.length, 0)
  delete process.env.AI_LOCAL_ONLY
})

test('ai: "Without AI" states nothing that is not confirmed', async () => {
  const l = (await analyse({ photos, engine: 'basic' })).body.listing
  const no = (value) => ({ value, confirmed: false, source: 'check' })
  const attributes = { baseColour: { value: 'Rama', confirmed: true, source: 'form' }, fabric: no('Silk'), border: no('Zari border'), pallu: no('Peacock'), occasions: no('Wedding') }
  const { titles, flipkart, meesho } = (await write({ ...l, attributes }, ['titles', 'flipkart', 'meesho'], { engine: 'basic' })).body.listing.content
  assert.ok(!/silk|zari|peacock|wedding|shaadi/i.test(JSON.stringify([titles, flipkart, meesho])))
  assert.ok(flipkart.confirm.includes('Fabric'))
})

test('ai: the status lists the ways to write, and Ollama says what is missing', async () => {
  delete process.env.GEMINI_API_KEY
  let tags = null
  const inner = globalThis.fetch
  globalThis.fetch = async (url, init) => (String(url).endsWith('/api/tags') ? (tags ? json(200, { models: tags.map((name) => ({ name })) }) : Promise.reject(new TypeError('refused'))) : inner(url, init))
  const engines = async () => Object.fromEntries((await agent.get('/api/ai-listing/status')).body.status.engines.map((e) => [e.id, e]))
  let e = await engines()
  assert.deepEqual(Object.keys(e), ['gemini', 'ollama', 'basic'])
  assert.deepEqual([e.gemini.ready, e.ollama.ready, e.basic.ready], [false, false, true])
  assert.match(e.ollama.message, /not running/)
  tags = ['other:1b']
  assert.match((await engines()).ollama.message, /ollama pull qwen3-vl:2b/)
  tags = ['qwen3-vl:2b']
  e = await engines()
  assert.equal(e.ollama.ready, true)

  // The small model looks at the photos and rewrites one text; the full listing is written by the rules.
  answer = (c) => json(200, { message: { content: JSON.stringify(c.body.format.properties.isSaree ? analysis() : fill(c.body.format)) } })
  const l = (await analyse({ photos, engine: 'ollama' })).body.listing
  assert.equal(calls.length, 1)
  assert.equal((await write(l, ['titles', 'meesho'], { engine: 'ollama' })).body.listing.provider, 'Without AI')
  assert.equal(calls.length, 1)
  assert.equal((await write(l, ['meesho.description'], { engine: 'ollama' })).body.listing.provider, 'Ollama')
  assert.equal(calls.length, 2)
  assert.ok(calls.every((c) => c.url.startsWith('http://127.0.0.1:11434/')))
})

test('ai: "on this computer" never goes online: not by a backup, another address or a cloud model', async () => {
  Object.assign(process.env, { AI_BACKUP_PROVIDER: 'gemini' })
  answer = () => json(500, {})
  assert.equal((await analyse({ photos, engine: 'ollama' })).status, 503)
  assert.deepEqual(calls.map((c) => new URL(c.url).hostname), ['127.0.0.1'])

  calls.length = 0
  for (const url of ['https://example.com', 'http://127.0.0.1.example.com', 'http://localhost@example.com', 'nonsense']) {
    process.env.OLLAMA_URL = url
    const res = await analyse({ photos, engine: 'ollama' })
    assert.equal(res.status, 400, url)
    assert.match(res.body.error.message, /must be on this computer/)
  }
  delete process.env.OLLAMA_URL
  for (const model of ['qwen3-vl:235b-cloud', 'glm-5:cloud']) {
    process.env.OLLAMA_MODEL = model
    assert.match((await analyse({ photos, engine: 'ollama' })).body.error.message, /Ollama's servers/)
  }
  assert.equal(calls.length, 0)
})

test('ai: photo links can not lead out of your own Cloudinary account, and no request follows a redirect', async () => {
  for (const path of ['../../../other/image/upload/a.jpg', '%2e%2e/%2e%2e/%2e%2e/other/image/upload/a.jpg', 'v1/a.jpg?x=1']) {
    assert.equal((await analyse({ photos: [{ url: CLOUD + path, role: 'front' }] })).status, 400, path)
  }
  assert.equal(calls.photos, undefined)
  const inner = globalThis.fetch
  const modes = []
  globalThis.fetch = async (url, init) => { modes.push(init.redirect); return inner(url, init) }
  const res = await analyse()
  assert.equal(res.status, 200)
  assert.ok(modes.length >= 2 && modes.every((m) => m === 'error'))
  // The key goes to Google in a header only, and never comes back to the page.
  const key = process.env.GEMINI_API_KEY
  assert.ok(new URL(calls[0].url).hostname === 'generativelanguage.googleapis.com' && !calls[0].url.includes(key) && !JSON.stringify(calls[0].body).includes(key))
  assert.ok(!JSON.stringify([res.body, (await agent.get('/api/ai-listing/status')).body]).includes(key))
})

test('ai: a key of a paid project is refused with a clear message, and the backup is not tried', async () => {
  Object.assign(process.env, { AI_BACKUP_PROVIDER: 'groq', GROQ_API_KEY: 'k' })
  answer = () => json(402, { error: {} })
  const res = await analyse()
  assert.equal(res.status, 400)
  assert.match(res.body.error.message, /asked for payment/)
  assert.equal(calls.length, 1)
})

test('ai: a word used twice in a title is flagged; length limits are in the request', async () => {
  const l = (await analyse()).body.listing
  const w = (await agent.put(`/api/ai-listing/${l.id}`).send({ content: { titles: { best: 'Blue Saree with Border, Festive Saree' } } })).body.listing.warnings
  assert.match(w.find((x) => x.path === 'titles.best').message, /“saree” twice/)
  await write(l, ['meesho'], { limits: { Meesho: { name: 75 } } })
  assert.match(calls.at(-1).body.contents[0].parts[0].text, /Meesho product name: 75 characters/)
})

const colours = [{ name: 'Red', languages: ['hi', 'mr'] }, { name: 'Deep Green', languages: ['ta'] }]

test('ai: every colour gets its own keywords in one request, and one colour can be written again', async () => {
  let l = (await analyse()).body.listing
  const set = (n) => ({ keywords: ['soft saree', `${n} saree`, `${n} silk saree`, `${n} party saree`, `${n} sadi`], productName: `${n} maroon saree`, line: `Yeh ${n} saree`, flipkartLine: `A maroon ${n} saree` })
  answer = (c) => {
    const { colours: asked, ...others } = c.body.generationConfig.responseJsonSchema.properties
    return gemini({ ...fill({ type: 'object', properties: others }), ...(asked && { colours: Object.fromEntries(Object.entries(asked.properties).map(([k, v]) => [k, set(v.description.split('colour ')[1])])) }) })
  }
  l = (await write(l, [...Object.keys(TEXT), 'colours'], { colours, languages: ['hi', 'gu'] })).body.listing
  assert.equal(calls.length, 2) // 1 analysis + 1 for all the text
  assert.deepEqual(l.content.colours.map((c) => c.name), ['Red', 'Deep Green'])
  assert.deepEqual(l.content.colours[0].keywords, ['soft saree', 'Red saree', 'Red party saree', 'Red sadi']) // "silk" is not confirmed
  assert.equal(l.content.colours[0].productName, 'Red deep red saree') // Meesho refuses "maroon"
  assert.equal(l.content.colours[0].flipkartLine, 'A maroon Red saree') // only Meesho refuses it
  // Each set is told its own languages, and only the words of those languages are sent.
  const prompt = calls[1].body.contents[0].parts[0].text
  assert.match(prompt, /colour1: Red\. Local languages: Hindi and Marathi/)
  assert.match(prompt, /colour2: Deep Green\. Local languages: Tamil/)
  assert.match(prompt, /main colour: Hindi and Gujarati/)
  assert.match(prompt, /pudavai/)
  assert.ok(!prompt.includes('Bengali'))
  await write(l, [...Object.keys(TEXT), 'colours'], { colours, languages: ['hi', 'gu'] }) // nothing changed
  assert.equal(calls.length, 2)

  l.content.colours[1].productName = 'My green saree'
  const many = Array.from({ length: 35 }, (_, i) => `red saree ${i}`)
  answer = () => gemini({ colours: { colour1: { ...set('Red'), keywords: many } } })
  const again = (await write(l, ['colours'], { colours: colours.slice(0, 1) })).body.listing.content
  assert.deepEqual(Object.keys(calls[2].body.generationConfig.responseJsonSchema.properties), ['colours'])
  assert.equal(again.colours.find((c) => c.name === 'Deep Green').productName, 'My green saree')
  assert.equal(again.colours.length, 2)
  assert.equal(again.colours.find((x) => x.name === 'Red').keywords.length, 30)
  assert.equal((await write(l, ['colours'])).status, 400) // no colours named
  assert.equal((await write(l, ['colours'], { colours: [{ name: 'Red', languages: ['fr'] }] })).status, 400)
})

test('ai: local words for silk, zari and so on are claims too, also in the text of a colour', async () => {
  const l = (await analyse()).body.listing
  const content = { colours: [{ name: 'Red', keywords: ['lal reshmi sadi'], productName: 'Red saree', line: 'Jari border wali sadi' }] }
  const save = async (attributes) => (await agent.put(`/api/ai-listing/${l.id}`).send({ attributes, content })).body.listing.warnings.map((w) => w.path)
  assert.deepEqual(await save(l.attributes), ['colours.Red.keywords', 'colours.Red.line'])
  assert.deepEqual(await save({ ...l.attributes, fabric: { value: 'Silk with zari', confirmed: true, source: 'you' } }), [])
})

test('ai: another AI by copy and paste: works at the limit or without a key, with the same checks', async () => {
  delete process.env.GEMINI_API_KEY
  const post = (path, body) => agent.post(`/api/ai-listing/${path}`).send(body)
  const first = (await post('analyse/prompt', { photos })).body.prompt
  assert.match(first, /one JSON object only/)
  assert.match(first, /"baseColour"/)
  const res = await analyse({ photos, answer: `Sure! Here it is:\n\`\`\`json\n${JSON.stringify(analysis())}\n\`\`\`\nAnything else?` })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  const l = res.body.listing
  assert.equal(l.attributes.baseColour.value, 'Blue')
  assert.equal(l.provider, 'Another AI')

  const body = { attributes: l.attributes, content: { flipkart: { title: 'Mine' } }, targets: ['meesho.description', 'colours'], colours }
  assert.match((await post(`${l.id}/generate/prompt`, body)).body.prompt, /colour2: Deep Green/)
  const set = { keywords: ['red saree', 'pure silk saree'], productName: 'Red saree', line: 'Nice for a pooja.', flipkartLine: 'Nice.' }
  const pasted = (await write(l, body.targets, { ...body, answer: JSON.stringify({ meesho: { description: 'A maroon saree.' }, colours: { colour1: set, colour2: set } }) })).body.listing.content
  assert.equal(pasted.meesho.description, 'A deep red saree.')
  assert.deepEqual(pasted.colours[0].keywords, ['red saree'])
  assert.equal(pasted.flipkart.title, 'Mine')

  for (const [text, message] of [['I cannot do that', /could not be read/], ['{"meesho": {"descr', /could not be read/], ['{"meesho": {}}', /Part of the answer is missing/]]) {
    const bad = await write(l, body.targets, { ...body, answer: text })
    assert.equal(bad.status, 422)
    assert.match(bad.body.error.message, message)
  }
  assert.equal(calls.length, 0)
})

test('ai: .env.example holds no key', () => {
  const text = fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8')
  for (const k of ['GEMINI_API_KEY', 'GROQ_API_KEY']) assert.match(text, new RegExp(`^${k}=$`, 'm'))
})
