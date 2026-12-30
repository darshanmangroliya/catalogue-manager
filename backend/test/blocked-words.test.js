// Blocked words: every text of a Meesho or Flipkart file is checked before the file is made, with the list from
// Settings → Listing words. The numbers are the scenarios of the feature's brief (docs/BLOCKED_WORDS.md).
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'
import { meeshoTemplate, meeshoOnceValues, accountValues, categoryValues, saree } from './fixtures/meeshoTemplate.js'
import { flipkartTemplate, flipkartAccountValues, flipkartCategoryValues } from './fixtures/flipkartTemplate.js'
import AppSetting from '../src/models/AppSetting.js'
import WordRule from '../src/models/WordRule.js'
import { compileRules, findIssues, replaceFound, safeAlternatives } from '../../shared/wordCheck.js'
import { DEFAULT_WORD_RULES } from '../../shared/defaultWordRules.js'

let app
let agent
before(async () => { app = await startTestApp() })
after(stopTestApp)
beforeEach(async () => {
  await clearDB()
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})

const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body }
const post = (url, body) => agent.post(url).send(body)

async function setup() {
  const account = async (marketplace) => ok(await post('/api/accounts', { marketplace, storeName: `${marketplace} Store`, sellerId: `${marketplace}-1`, email: `${marketplace.toLowerCase()}@example.com` }), 201).account
  const m = await account('Meesho')
  const f = await account('Flipkart')
  const mt = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees-10003-MeeshoTemplate.xlsx')).body.template
  ok(await agent.patch(`/api/templates/${mt.id}`).send({ columns: Object.entries(meeshoOnceValues).map(([header, fixedValue]) => ({ header, fixedValue })) }))
  ok(await agent.put(`/api/templates/${mt.id}/accounts/${m.id}`).send({ values: accountValues }))
  const ft = (await agent.post('/api/templates').attach('file', await flipkartTemplate(), 'C_sari_aaaa1111_1012-1720FK_REQ1.xls')).body.template
  ok(await agent.patch(`/api/templates/${ft.id}`).send({ columns: Object.entries({ Stock: '5', 'Weight (KG)': '0.6', 'Sari Length': '5.5 m', 'Blouse Piece Type': 'Unstitched' }).map(([header, fixedValue]) => ({ header, fixedValue })) }))
  ok(await agent.put(`/api/templates/${ft.id}/accounts/${f.id}`).send({ values: flipkartAccountValues }))
  const cat = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === 'Jamdani')
  ok(await agent.put(`/api/templates/${mt.id}/categories/${cat.id}`).send({ values: categoryValues }))
  ok(await agent.put(`/api/templates/${ft.id}/categories/${cat.id}`).send({ values: { ...flipkartCategoryValues, 'Sari Purity': 'Blend' } }))
  return { m, f, mt, ft, cat }
}

const row = (i, description, name) => ({ ...saree(i, { 'Product Description': description }), ...(name ? { productName: name } : {}) })
const meesho = ({ m, mt, cat }, rows) => ({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m.id], rows }] })

const both = (rules = DEFAULT_WORD_RULES, opts = {}) => ({ Meesho: compileRules(rules, { marketplace: 'Meesho', ...opts }), Flipkart: compileRules(rules, { marketplace: 'Flipkart', ...opts }) })
const words = (text, rules, details) => findIssues(text, rules, details).map((x) => [x.found, x.severity])

test('1, 2, 3, 7, 8: a clean saree makes its file; critical words stop it and are all reported; changed text passes', async () => {
  const s = await setup()
  const bad = [row(1, 'First copy of a Sabyasachi saree.'), row(2, 'Soft saree with a printed border.', '100% Pure Jamdani Saree')]
  const refused = await post('/api/catalogue-builder/generate-multi', meesho(s, bad))
  assert.equal(refused.status, 409)
  assert.match(refused.body.error.message, /blocked words/)
  const [report] = refused.body.wordReports
  assert.equal(report.marketplace, 'Meesho')
  assert.equal(report.critical, report.issues.filter((x) => x.severity === 'critical').length)
  const found = report.issues.map((x) => x.found.toLowerCase())
  for (const w of ['first copy', 'sabyasachi', '100% pure']) assert.ok(found.includes(w), `${w} in ${found}`)
  for (const x of report.issues) {
    assert.ok(x.reason && x.field && x.classification && x.verification && x.sentence.match, JSON.stringify(x))
    assert.ok(x.alternatives.length <= 5)
  }
  assert.deepEqual((await agent.get('/api/catalogue-builder/batches')).body.batches, [], 'nothing was made')

  const good = [row(1, 'Soft saree with a woven border.'), row(2, 'Soft saree with a printed border.')]
  assert.equal(ok(await post('/api/catalogue-builder/check-words', meesho(s, good))).wordReports[0].critical, 0)
  const made = await post('/api/catalogue-builder/generate-multi', meesho(s, good))
  assert.ok(made.status < 300, JSON.stringify(made.body))
  assert.equal(made.body.batches.length, 1)
})

test('warnings do not stop the file', async () => {
  const s = await setup()
  const body = meesho(s, [row(1, 'Best quality saree for a festive day.')])
  const [report] = ok(await post('/api/catalogue-builder/check-words', body)).wordReports
  assert.equal(report.critical, 0)
  assert.ok(report.warnings > 0)
  assert.ok((await post('/api/catalogue-builder/generate-multi', body)).status < 300)
})

test('15: no other way of making a file gets past the check', async () => {
  const s = await setup()
  const rows = [row(1, 'Replica of a designer saree.')]
  const one = { templateId: s.mt.id, categoryId: s.cat.id, rows }
  assert.equal((await post('/api/catalogue-builder/generate', { ...one, accountId: s.m.id })).status, 409)
  assert.equal((await post('/api/catalogue-builder/generate-all', { ...one, accountIds: [s.m.id] })).status, 409)
  // A catalogue made before the word was blocked can't be made again with it.
  const [b] = ok(await post('/api/catalogue-builder/generate-multi', meesho(s, [row(1, 'Soft Kolam saree.')])), 201).batches
  ok(await post('/api/word-rules', { word: 'kolam', marketplace: 'Meesho', severity: 'critical' }), 201)
  const again = await post(`/api/catalogue-builder/batches/${b.id}/remake`, {})
  assert.equal(again.status, 409)
  assert.match(again.body.error.message, /Kolam/)
  // Even a caller that skips every check: buildFile itself refuses, with the app's own list when it is given none.
  const { buildFile } = await import('../src/services/catalogueBuilder.service.js')
  const template = { marketplace: 'Meesho', columns: [{ header: 'Product Description', source: 'row', options: [] }] }
  await assert.rejects(async () => buildFile({ firstDataRow: 5, lastDataRow: 9, ...template }, Buffer.alloc(0), {}, [{ sku: 'X', extra: { 'Product Description': 'fake saree' } }]), /fake/)
})

test('4, 5, 9: each marketplace has its own words', async () => {
  const s = await setup()
  ok(await post('/api/word-rules', { word: 'zigzag', marketplace: 'Meesho', severity: 'critical' }), 201)
  ok(await post('/api/word-rules', { word: 'ripple', marketplace: 'Flipkart', severity: 'critical' }), 201)
  const critical = async (body) => ok(await post('/api/catalogue-builder/check-words', body)).wordReports.map((r) => [r.marketplace, r.issues.filter((x) => x.severity === 'critical').map((x) => x.word)])
  assert.deepEqual(await critical(meesho(s, [row(1, 'Zigzag and ripple saree.')])), [['Meesho', ['zigzag']]])
  const { rulesFor } = await import('../src/services/wordRules.service.js')
  const text = 'Zigzag and ripple saree. Flat 50% off.'
  const of = async (marketplace) => words(text, await rulesFor({ marketplace })).filter(([, sev]) => sev === 'critical').map(([w]) => w)
  assert.deepEqual(await of('Meesho'), ['Zigzag'])
  assert.deepEqual(await of('Flipkart'), ['ripple', 'Flat 50% off'])
})

test('text saved on the category or the template is checked too, codes and dropdowns are not', async () => {
  const { rowIssues } = await import('../src/services/wordCheck.service.js')
  const col = (header, source, patch) => ({ header, source, options: [], ...patch })
  const template = { marketplace: 'Flipkart', columns: [
    col('Key Features', 'category'), col('Search Keywords', 'fixed', { fixedValue: 'replica saree::silk saree' }), col('Seller SKU ID', 'row', { rowField: 'sku' }),
    col('Manufacturer Details', 'row'), col('Color', 'row', { options: ['Fake Blue'] }), col('Pattern', 'row'),
  ] }
  const out = rowIssues(template, { categoryValues: { 'Key Features': 'First copy' } }, { sku: 'REPLICA 1', extra: { 'Manufacturer Details': 'Fake Street 1', Color: 'Fake Blue', Pattern: 'Dupe pattern' } })
  assert.deepEqual(out.map((x) => [x.field, x.from, x.found]), [['Key Features', 'category', 'First copy'], ['Search Keywords', 'fixed', 'replica'], ['Pattern', 'row', 'Dupe']])
})

test('6: true and ordinary saree words are not marked', () => {
  const rules = both()
  const plain = 'Traditional Kanjivaram-style saree with a contrast pallu, floral border and unstitched blouse piece. Printed, embellished festive wear, party wear, wedding wear and ethnic wear. Free size, wrinkle-free, best suited for weddings.'
  for (const m of ['Meesho', 'Flipkart']) assert.deepEqual(words(plain, rules[m]), [], m)
  // "Pure cotton" is fine on a cotton saree and not on another one.
  const cotton = DEFAULT_WORD_RULES.find((r) => /cotton/i.test(r.word) && r.unlessField)
  const field = cotton.unlessField.split(',')[0].trim()
  const value = cotton.unlessValue.split(',')[0].trim()
  const mine = rules[cotton.marketplace]
  assert.equal(words(`A ${cotton.word} saree`, mine, { [field]: value }).length, 0)
  assert.equal(words(`A ${cotton.word} saree`, mine, { [field]: 'Polyester' }).length, 1)
})

test('spellings, plurals, Hindi, and words that only look alike', () => {
  const { Meesho } = both()
  const has = (t) => words(t, Meesho).map(([w]) => w)
  assert.deepEqual(has('FIRST-COPY'), ['FIRST-COPY'])
  assert.deepEqual(has('firstcopy and 1st  copy'), ['firstcopy', '1st  copy'])
  assert.deepEqual(has('two replicas'), ['replicas'])
  // A plural is not another word: "cod" (cash on delivery) must not stop "colour codes".
  assert.deepEqual(has('Colour codes match the photos.'), [])
  assert.deepEqual(has('COD available'), ['COD available'])
  assert.deepEqual(has('यह नकली साड़ी है'), ['नकली'])
  assert.deepEqual(has('copyright fakeer nextdoor'), [])
})

test('no suggestion of the starting list is a blocked word itself, and nothing unverified is called official', () => {
  for (const [m, rules] of Object.entries(both())) {
    for (const r of DEFAULT_WORD_RULES.filter((x) => x.marketplace === m)) {
      assert.deepEqual(safeAlternatives(rules, r), r.alternatives || [], `${m}: ${r.word}`)
      if (r.classification === 'official') assert.ok(r.verification === 'verified' && r.source, r.word)
    }
  }
  const risky = [{ word: 'fancy', marketplace: 'Meesho', severity: 'high', alternatives: ['Replica look', 'Navy style', 'Elegant'] }, ...DEFAULT_WORD_RULES]
  const [issue] = findIssues('A fancy saree', compileRules(risky, { marketplace: 'Meesho', avoid: ['navy'] }))
  assert.deepEqual(issue.alternatives, ['Elegant'])
})

test('a replacement keeps capitals; taking a word out tidies the sentence', () => {
  assert.equal(replaceFound('BEST QUALITY saree, best quality fabric', 'best quality', 'elegant'), 'ELEGANT saree, elegant fabric')
  assert.equal(replaceFound('Soft saree, replica, with border.', 'replica'), 'Soft saree, with border.')
})

test('the sentence shown is the whole sentence around the word', () => {
  const at = (t) => { const { before, match, after } = findIssues(t, both().Meesho)[0].sentence; return before + match + after }
  assert.equal(at('This is a replica saree. Soft.'), 'This is a replica saree.')
  assert.equal(at('Soft. A replica saree'), 'A replica saree')
  assert.equal(at('Replica saree'), 'Replica saree')
})

test('10: the check needs no AI', async () => {
  const s = await setup()
  const real = globalThis.fetch
  globalThis.fetch = () => { throw new Error('no network') }
  try {
    assert.equal(ok(await post('/api/catalogue-builder/check-words', meesho(s, [row(1, 'Replica saree.')]))).wordReports[0].critical, 1)
  } finally { globalThis.fetch = real }
})

test('11: when the list can\'t be read nothing is made, and the answer says why', async (t) => {
  const s = await setup()
  t.mock.method(console, 'error', () => {})
  t.mock.method(WordRule, 'find', () => { throw new Error('database is down') })
  for (const url of ['check-words', 'check-multi', 'generate-multi']) {
    const res = await post(`/api/catalogue-builder/${url}`, meesho(s, [row(1, 'Soft saree.')]))
    assert.equal(res.status, 503, url)
    assert.match(res.body.error.message, /not checked and nothing was made/)
  }
})

test('12: a large catalogue is checked quickly', () => {
  const rules = compileRules(DEFAULT_WORD_RULES, { marketplace: 'Flipkart' })
  const started = performance.now()
  let n = 0
  for (let i = 0; i < 2000; i++) n += findIssues(`Saree ${i}. ${'Soft printed saree with a floral border and blouse piece. '.repeat(15)} Best quality.`, rules).length
  assert.equal(n, 2000)
  assert.ok(performance.now() - started < 5000)
})

test('Settings: add, edit, switch off and delete; each counts at the next check without a restart', async () => {
  const s = await setup()
  const critical = async () => ok(await post('/api/catalogue-builder/check-words', meesho(s, [row(1, 'Soft Kolam saree.')]))).wordReports[0].critical
  assert.equal(await critical(), 0)
  const { rule } = ok(await post('/api/word-rules', { word: 'Kolam', marketplace: 'Meesho', severity: 'critical', alternatives: ['Printed'] }), 201)
  assert.equal(await critical(), 1)
  ok(await agent.patch(`/api/word-rules/${rule.id}`).send({ isActive: false }))
  assert.equal(await critical(), 0)
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = rule
  ok(await agent.put(`/api/word-rules/${rule.id}`).send({ ...rest, isActive: true, severity: 'low' }))
  assert.equal(await critical(), 0)
  // The same word in another spelling is a double; for Flipkart it is another entry.
  assert.equal((await post('/api/word-rules', { word: 'KOLAM', marketplace: 'Meesho' })).status, 409)
  ok(await post('/api/word-rules', { word: 'KOLAM', marketplace: 'Flipkart' }), 201)
  ok(await agent.delete(`/api/word-rules/${rule.id}`))
  assert.equal((await agent.delete(`/api/word-rules/${rule.id}`)).status, 404)
  assert.equal((await agent.delete('/api/word-rules/nope')).status, 404)
  const { rules } = ok(await agent.get('/api/word-rules?marketplace=Flipkart&q=kolam'))
  assert.deepEqual(rules.map((r) => [r.word, r.marketplace]), [['KOLAM', 'Flipkart']])
  // Wrong entries are refused with the field named.
  const wrong = await post('/api/word-rules', { word: 'x', marketplace: 'Meesho', classification: 'official' })
  assert.equal(wrong.status, 400)
  assert.ok(wrong.body.error.fields.classification)
  assert.equal((await post('/api/word-rules', { word: 'y', marketplace: 'Meesho', sourceUrl: 'javascript:alert(1)' })).status, 400)
  assert.equal((await request(app).get('/api/word-rules')).status, 401)
})

test('a starting word that was deleted stays deleted', async () => {
  const find = async () => ok(await agent.get('/api/word-rules?marketplace=Meesho&q=replica')).rules.filter((r) => r.word === 'replica')
  const [r] = await find()
  ok(await agent.delete(`/api/word-rules/${r.id}`))
  assert.deepEqual(await find(), [])
})

test('the list from before this feature moves over: own words kept, deleted words stay out, old list untouched', async () => {
  const data = { words: ['replica', 'Kolam'] }
  await AppSetting.create({ _id: 'blockedWords', data })
  const { rules } = ok(await agent.get('/api/word-rules'))
  const of = (w) => rules.filter((r) => r.word.toLowerCase() === w).map((r) => [r.marketplace, r.severity]).sort()
  assert.deepEqual(of('kolam'), [['Flipkart', 'critical'], ['Meesho', 'critical']])
  assert.equal(of('replica').length, 2)
  assert.equal(of('sabyasachi').length, 0)
  assert.ok(of('best quality').length, 'new kinds of words are added')
  assert.deepEqual((await AppSetting.findById('blockedWords').lean()).data, data)
})

test('export and import, as Excel and as CSV, with Hindi; wrong rows are reported and left out', async () => {
  const binary = (res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))) }
  const all = ok(await agent.get('/api/word-rules')).rules
  const plain = (rs) => rs.map(({ id: _i, createdAt: _c, updatedAt: _u, ...r }) => r)
  for (const format of ['xlsx', 'csv']) {
    const file = await agent.get(`/api/word-rules/export?format=${format}`).buffer(true).parse(binary)
    assert.equal(file.status, 200)
    await WordRule.deleteMany({})
    const res = ok(await agent.post('/api/word-rules/import').attach('file', file.body, `blocked-words.${format}`))
    assert.deepEqual([res.added, res.updated, res.errorCount], [all.length, 0, 0], JSON.stringify(res.errors))
    assert.deepEqual(plain(ok(await agent.get('/api/word-rules')).rules), plain(all), format)
  }
  const csv = 'Word or phrase,Marketplace,Severity\nchamkila,meesho,Critical\nbad,Amazon,High\n'
  const res = ok(await agent.post('/api/word-rules/import').attach('file', Buffer.from(csv), 'mine.csv'))
  assert.deepEqual([res.added, res.errorCount, res.errors[0].line], [1, 1, 3])
  assert.equal((await agent.post('/api/word-rules/import').attach('file', Buffer.from('a,b\n1,2'), 'x.csv')).status, 400)
  assert.equal((await agent.post('/api/word-rules/import').attach('file', Buffer.from('x'), 'x.pdf')).status, 400)
})
