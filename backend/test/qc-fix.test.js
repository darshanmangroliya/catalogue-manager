// Failed QC: any result file (Flipkart or Meesho, any account) is read, each refusal is explained, and Fix makes a
// corrected file on the same account's own template. The Flipkart and Meesho messages are copied from real files.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'
import { flipkartTemplate, flipkartAccountValues, flipkartCategoryValues, flipkartSaree } from './fixtures/flipkartTemplate.js'
import { meeshoTemplate, meeshoOnceValues, accountValues, categoryValues, saree } from './fixtures/meeshoTemplate.js'
import { openWorkbook, readSheet, writeCells } from '../src/services/xlsx.service.js'
import { contradictions, planRow, reasonType, splitReasons } from '../src/services/qcPlan.service.js'

const DUPLICATE = "1 error(s) found\n1. [errors]: [errors] The product you're trying to list matches an existing product of yours.\nFSN: SARHU8GKPXSTXSTG,  SKU: TS-JAQ-001\nListing duplicate products is not permitted, as it compromises customer experience.\n"
const DIMENSIONS = '1 error(s) found\n1. shipping.packages => Mandatory field(s) [dimensions] are missing in mp_package\n'
const GROUPING = '1 error(s) found\n1. Grouping Failed. This product has matching variant attributes with SKU(s): A 002,A 003\n'
const APPROVAL = '1 error(s) found\n1. You Are Not Approved To Sell In This Vertical/Brand. Please Check For Approvals In The ADD LISTINGS IN BULK PAGE\n'
const NO_ERROR = '0 error(s) found\n'
const CARE = 'Care(Warning)  detected in PRODUCT DESCRIPTION. Error keywords are not allowed, You can keep warning keywords except for brands / prohibited listings'

let app
let agent
before(async () => { app = await startTestApp() })
after(stopTestApp)
beforeEach(async () => {
  await clearDB()
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})

const binary = (res, cb) => {
  const chunks = []
  res.on('data', (c) => chunks.push(c))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}
const LUX = 'C_sari_c3496b2f539d4a81_2212-1046FK_REQAAA.xls'
const LUX_NEW = 'C_sari_c3496b2f539d4a81_2312-1000FK_REQBBB.xls'
const TREND = 'C_sari_3c3bf9d5294d42cd_2212-1000FK_REQCCC.xls'
const analyse = (file, name, accountId) => { const r = agent.post('/api/qc-fix/analyse').attach('file', file, name); return accountId ? r.field('accountId', accountId) : r }
const fix = (file, name, accountId, sarees) => agent.post('/api/qc-fix/fix').attach('file', file, name).field('accountId', accountId).field('plan', JSON.stringify({ sarees }))
const cellsOf = async (base64, sheet) => (await readSheet(await openWorkbook(Buffer.from(base64, 'base64')), sheet)).rows
const listing = async (account, sku) => (await import('../src/models/AccountCatalogue.js')).default.findOne({ account, sellerSkuKey: sku }).lean()

async function flipkart(rows) {
  const add = async (storeName, sellerId) => (await agent.post('/api/accounts').send({ marketplace: 'Flipkart', storeName, sellerId, email: `${sellerId}@example.com` })).body.account
  const luxaro = await add('Luxaro', 'c3496b2f539d4a81')
  const trend = await add('Trendsphere', '3c3bf9d5294d42cd')
  const template = (await agent.post('/api/templates').attach('file', await flipkartTemplate(), 'Flipkart-sari.xlsx')).body.template
  await agent.patch(`/api/templates/${template.id}`).send({ columns: [{ header: 'Stock', fixedValue: '10' }, { header: 'Weight (KG)', fixedValue: '0.5' }, { header: 'Sari Length', fixedValue: '5.5 m' }, { header: 'Blouse Piece Type', fixedValue: 'Unstitched' }] })
  await agent.put(`/api/templates/${template.id}/accounts/${trend.id}`).send({ values: flipkartAccountValues })
  await agent.put(`/api/templates/${template.id}/accounts/${luxaro.id}`).send({ values: { ...flipkartAccountValues, Brand: 'Luxaro Enterprise' } })
  await agent.put(`/api/templates/${template.id}/accounts/${luxaro.id}/file`).attach('file', await flipkartTemplate(), LUX)
  const category = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === 'Jamdani')
  await agent.put(`/api/templates/${template.id}/categories/${category.id}`).send({ values: { ...flipkartCategoryValues, 'Sari Purity': 'Blend' } })
  const made = await agent.post('/api/catalogue-builder/generate').send({ templateId: template.id, accountId: luxaro.id, categoryId: category.id, rows })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const file = (await agent.get(`/api/catalogue-builder/batches/${made.body.batch.id}/file`).buffer(true).parse(binary)).body
  return { luxaro, trend, template, batch: made.body.batch, file }
}
// results: { row: [status, reason, { column: value }] }
const flipkartResult = (file, results) => writeCells(file, 'sari', new Map(Object.entries(results).map(([r, [status, reason, more = {}]]) => [Number(r), new Map([['B', status], ['C', reason], ...Object.entries(more)])])))

test('the real Flipkart and Meesho messages are recognised', () => {
  assert.deepEqual([DUPLICATE, DIMENSIONS, GROUPING, APPROVAL, CARE].map((m) => reasonType(splitReasons(m)[0])), ['duplicate', 'missing', 'group', 'approval', 'words'])
  assert.deepEqual(splitReasons(NO_ERROR), [])
  assert.equal(splitReasons('2 error(s) found\n1. HSN is mandatory\n2. Watermark on image\n').length, 2)
  assert.equal(reasonType('Image has a watermark'), 'image')
  assert.equal(reasonType('Something new'), 'other')
})

test('missing parcel size: taken from the saved settings, asked when nothing is saved', () => {
  const col = (header, patch = {}) => ({ header, source: 'fixed', options: [], required: true, ...patch })
  const template = { marketplace: 'Flipkart', columns: [col('Length (CM)'), col('Breadth (CM)'), col('Height (CM)'), col('Weight (KG)')] }
  const p = planRow({ template, values: { 'Weight (KG)': '0.5' }, reason: DIMENSIONS, configured: new Map([['Length (CM)', '38']]) })
  assert.deepEqual(p.changes.map((c) => [c.header, c.from, c.to]), [['Length (CM)', '', '38']])
  assert.deepEqual(p.asks.map((a) => a.header), ['Breadth (CM)', 'Height (CM)'])
  assert.equal(p.kind, 'ask')
})

test('a description that contradicts the columns is pointed out', () => {
  const columns = [{ header: 'Fabric' }, { header: 'Border Details' }, { header: 'Pattern' }]
  const values = { Fabric: 'Cotton Silk', 'Border Details': 'Zari::Self Design', Pattern: 'Zari Woven', Description: 'Nice. Fabric: Cotton. Border: No Border. Pattern: Woven Design, Floral.' }
  assert.equal(contradictions(columns, values).length, 2)
})

test('Flipkart: the account comes from the file name; a duplicate is left out and never sent again', async () => {
  const { luxaro, trend, template, batch, file } = await flipkart([flipkartSaree(2), flipkartSaree(3, { Color: 'Red' })])
  const failed = await flipkartResult(file, { 5: ['Failed', DUPLICATE], 6: ['Failed', NO_ERROR] })

  const a = await analyse(failed, LUX)
  assert.equal(a.status, 200, JSON.stringify(a.body))
  assert.equal(a.body.account.id, luxaro.id)
  assert.equal(a.body.account.sure, true)
  assert.match(a.body.template.problem, /only once/)
  const [dup, other] = a.body.sarees
  assert.equal(dup.kind, 'duplicate')
  assert.deepEqual([dup.live.sku, dup.live.fsn], ['TS-JAQ-001', 'SARHU8GKPXSTXSTG'])
  assert.equal(dup.asks.length + dup.changes.length, 0)
  assert.equal(dup.madeIn, batch.batchCode)
  assert.equal(other.kind, 'ready')
  assert.equal((await listing(luxaro.id, 'TS-JAQ-002')).status, 'Pending') // looking changes nothing

  // Never for another account.
  const wrong = await analyse(failed, LUX, trend.id)
  assert.equal(wrong.status, 400)
  assert.match(wrong.body.error.message, /only be fixed for Luxaro/)
  // Flipkart takes each downloaded template once.
  assert.equal((await fix(failed, LUX, luxaro.id, [{ row: 6 }])).body.error.code, 'FRESH_TEMPLATE')
  // The new template still has old sarees in it: none of their cells may reach the corrected file.
  const filled = await writeCells(await flipkartTemplate(), 'sari', new Map([[5, new Map([['G', 'OLD 1'], ['AO', '1 m'], ['AZ', 'https://x.test/old.jpg']])], [6, new Map([['G', 'OLD 2']])]]))
  await agent.put(`/api/templates/${template.id}/accounts/${luxaro.id}/file`).attach('file', filled, LUX_NEW)
  // The duplicate is refused even when it is asked for, reworded.
  const forced = await fix(failed, LUX, luxaro.id, [{ row: 5, values: { Description: 'Another text' }, confirmed: true }])
  assert.equal(forced.status, 409)
  assert.match(forced.body.error.message, /already listed on Luxaro as TS-JAQ-001/)

  const done = await fix(failed, LUX, luxaro.id, [{ row: 6 }])
  assert.equal(done.status, 200, JSON.stringify(done.body))
  assert.equal(done.body.file.name, LUX_NEW)
  assert.deepEqual(done.body.leftOut, [{ sku: 'TS-JAQ-002', duplicate: true }])
  const rows = await cellsOf(done.body.file.base64, 'sari')
  assert.deepEqual([...rows].filter(([r, c]) => r >= 5 && c.get('G')).map(([, c]) => [c.get('G').value, c.get('B')?.value ?? null, c.get('AH').value]), [['TS-JAQ-003', null, 'Luxaro Enterprise']])
  assert.equal(rows.get(5).get('AO')?.value ?? null, null)
  assert.match(rows.get(5).get('AZ').value, /fk3b/)
  // Upload History: the duplicate stays refused in the old file, the other saree is in the new one.
  const { batches } = (await agent.get('/api/catalogue-builder/uploads')).body
  const old = batches.find((b) => b.batchCode === batch.batchCode)
  assert.deepEqual(old.rows.map((r) => r.sku), ['TS-JAQ-002'])
  assert.match(old.rows[0].rejected, /matches an existing product/)
  assert.deepEqual(done.body.batch.rows.map((r) => r.sku), ['TS-JAQ-003'])
  assert.equal(done.body.batch.uploadStatus, 'Not uploaded')
  assert.equal((await listing(luxaro.id, 'TS-JAQ-002')).status, 'Rejected')
  assert.equal((await listing(luxaro.id, 'TS-JAQ-003')).status, 'Pending')

  // The old result file, read once more, doesn't touch the saree that moved on.
  const again = await fix(failed, LUX, luxaro.id, [])
  assert.equal(again.status, 200)
  assert.equal((await listing(luxaro.id, 'TS-JAQ-003')).status, 'Pending')
})

test('only duplicates: nothing to upload, the result is saved', async () => {
  const { luxaro, batch, file } = await flipkart([flipkartSaree(2)])
  const done = await fix(await flipkartResult(file, { 5: ['Failed', DUPLICATE] }), LUX, luxaro.id, [])
  assert.equal(done.status, 200, JSON.stringify(done.body))
  assert.equal(done.body.file, null)
  assert.deepEqual(done.body.recorded, [batch.batchCode])
  assert.equal((await listing(luxaro.id, 'TS-JAQ-002')).status, 'Rejected')
})

test('Flipkart: wrong brand, wrong value and an unknown reason', async () => {
  const { luxaro, template, file } = await flipkart([flipkartSaree(2), flipkartSaree(3, { Color: 'Red' }), flipkartSaree(4, { Color: 'Gold' })])
  await agent.put(`/api/templates/${template.id}/accounts/${luxaro.id}/file`).attach('file', await flipkartTemplate(), LUX_NEW)
  const failed = await flipkartResult(file, {
    5: ['Failed', APPROVAL, { AH: 'Generic' }],
    6: ['Failed', '1 error(s) found\n1. Fabric has an invalid value\n', { AJ: 'Kotton' }],
    7: ['Failed', '1 error(s) found\n1. Seller profile on hold\n'],
  })
  const { sarees } = (await analyse(failed, LUX)).body
  assert.deepEqual(sarees[0].changes.map((c) => [c.header, c.from, c.to]), [['Brand', 'Generic', 'Luxaro Enterprise']])
  assert.equal(sarees[1].kind, 'ask')
  assert.deepEqual(sarees[1].asks[0].options, ['Jacquard', 'Silk Blend', 'Cotton'])
  assert.equal(sarees[2].kind, 'confirm')

  const early = await fix(failed, LUX, luxaro.id, [{ row: 5 }, { row: 6 }, { row: 7 }])
  assert.equal(early.status, 409)
  assert.deepEqual(early.body.problems.map((p) => p.row), [6, 7])
  assert.equal((await fix(failed, LUX, luxaro.id, [{ row: 6, values: { Fabric: 'Kottn' } }])).status, 409)
  assert.equal((await fix(failed, LUX, luxaro.id, [{ row: 5, values: { 'Seller SKU ID': 'X' } }])).status, 400)

  const done = await fix(failed, LUX, luxaro.id, [{ row: 5 }, { row: 6, values: { Fabric: 'Cotton' } }, { row: 7, confirmed: true }])
  assert.equal(done.status, 200, JSON.stringify(done.body))
  const rows = await cellsOf(done.body.file.base64, 'sari')
  assert.deepEqual([5, 6, 7].map((r) => [rows.get(r).get('G').value, rows.get(r).get('AH').value, rows.get(r).get('AJ').value]), [['TS-JAQ-002', 'Luxaro Enterprise', 'Jacquard'], ['TS-JAQ-003', 'Luxaro Enterprise', 'Cotton'], ['TS-JAQ-004', 'Luxaro Enterprise', 'Jacquard']])
  assert.deepEqual(done.body.settings, [{ header: 'Fabric', value: 'Cotton', where: 'Saree Categories' }])
  // Every saree moved, so the old file is gone and its history went along.
  const { batches } = (await agent.get('/api/catalogue-builder/uploads')).body
  assert.equal(batches.length, 1)
  assert.ok(batches[0].events.some((e) => e.type === 'qc-result'))
})

test('Flipkart: one colour twice in a group is split into two groups', async () => {
  const { luxaro, template, file } = await flipkart([flipkartSaree(2, { Color: 'Blue' }), flipkartSaree(3, { Color: 'Red' }), flipkartSaree(4, { Color: 'Blue' }), flipkartSaree(5, { Color: 'Red' })])
  await agent.put(`/api/templates/${template.id}/accounts/${luxaro.id}/file`).attach('file', await flipkartTemplate(), LUX_NEW)
  const failed = await flipkartResult(file, Object.fromEntries([5, 6, 7, 8].map((r) => [r, ['Failed', GROUPING, { H: 'G1' }]])))
  const done = await fix(failed, LUX, luxaro.id, [5, 6, 7, 8].map((row) => ({ row })))
  assert.equal(done.status, 200, JSON.stringify(done.body))
  const rows = await cellsOf(done.body.file.base64, 'sari')
  assert.deepEqual([5, 6, 7, 8].map((r) => rows.get(r).get('H').value), ['TS-JAQ-002', 'TS-JAQ-002', 'TS-JAQ-004', 'TS-JAQ-004'])
})

test('Meesho: the account comes from the details in the file; the refused word is replaced', async () => {
  const add = async (storeName, sellerId) => (await agent.post('/api/accounts').send({ marketplace: 'Meesho', storeName, sellerId, email: `${sellerId}@example.com` })).body.account
  const m1 = await add('Meesho One', 'MS-1')
  const m2 = await add('Meesho Two', 'MS-2')
  const t = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees.xlsx')).body.template
  await agent.patch(`/api/templates/${t.id}`).send({ columns: Object.entries(meeshoOnceValues).map(([header, fixedValue]) => ({ header, fixedValue })) })
  const key = Object.keys(accountValues)[0]
  await agent.put(`/api/templates/${t.id}/accounts/${m1.id}`).send({ values: { ...accountValues, [key]: 'Somebody else' } })
  await agent.put(`/api/templates/${t.id}/accounts/${m2.id}`).send({ values: accountValues })
  const cat = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === 'Jamdani')
  await agent.put(`/api/templates/${t.id}/categories/${cat.id}`).send({ values: categoryValues })
  const rows = [saree(1, { Color: 'Blue' }), saree(2, { Color: 'Red' })]
  const ids = {}
  for (const a of [m1, m2]) {
    const made = await agent.post('/api/catalogue-builder/generate').send({ templateId: t.id, accountId: a.id, categoryId: cat.id, rows, sameSaree: rows.map((r) => r.sku) })
    assert.equal(made.status, 201, JSON.stringify(made.body))
    ids[a.id] = made.body.batch
  }
  const sheet = 'Sarees-Fill this'
  const file = (await agent.get(`/api/catalogue-builder/batches/${ids[m2.id].id}/file`).buffer(true).parse(binary)).body
  const description = t.columns.find((c) => /description/i.test(c.header)).col
  const failed = await writeCells(file, sheet, new Map([
    [5, new Map([['B', 'INVALID'], ['C', CARE], [description, 'Soft saree. Care: cold water wash only.']])],
    [6, new Map([['B', 'VALID'], ['C', '']])],
  ]))
  const a = await analyse(failed, 'result.xlsx')
  assert.equal(a.status, 200, JSON.stringify(a.body))
  assert.equal(a.body.account.id, m2.id)
  assert.equal(a.body.account.sure, false)
  assert.equal(a.body.sarees.length, 1)
  assert.match(a.body.sarees[0].changes[0].to, /Washing: cold water wash only/)

  const done = await fix(failed, 'result.xlsx', m2.id, [{ row: 5 }])
  assert.equal(done.status, 200, JSON.stringify(done.body))
  const out = await cellsOf(done.body.file.base64, sheet)
  assert.match(out.get(5).get(description).value, /Washing: cold water wash only/)
  assert.equal(out.get(5).get('B')?.value ?? null, null)
  assert.equal([...out].filter(([r, c]) => r >= 5 && (c.get('AN') || c.get('AM'))?.value).length, 1)
  assert.equal(done.body.batch.account.id, m2.id)
  // Text corrected in Excel first: nothing left to replace, so a tick is enough. "Carefully" isn't "Care".
  const edited = await writeCells(failed, sheet, new Map([[5, new Map([[description, 'Soft saree. Wash carefully in cold water.']])]]))
  const again = (await analyse(edited, 'result.xlsx', m2.id)).body.sarees[0]
  assert.ok(again.asks.length && again.asks.every((x) => x.mayKeep))
  assert.equal((await fix(edited, 'result.xlsx', m2.id, [{ row: 5 }])).status, 409)
  const kept = await fix(edited, 'result.xlsx', m2.id, [{ row: 5, confirmed: true }])
  assert.equal(kept.status, 200, JSON.stringify(kept.body))
  assert.equal((await cellsOf(kept.body.file.base64, sheet)).get(5).get(description).value, 'Soft saree. Wash carefully in cold water.')
  // The other account's file is untouched.
  assert.equal((await listing(m1.id, rows[0].sku.toUpperCase())).status, 'Pending')
})

test('Meesho: a warned word, and the full file with the sarees that had no problem', async () => {
  const acc = (await agent.post('/api/accounts').send({ marketplace: 'Meesho', storeName: 'Meesho One', sellerId: 'MS-1', email: 'm@example.com' })).body.account
  const t = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees.xlsx')).body.template
  await agent.patch(`/api/templates/${t.id}`).send({ columns: Object.entries(meeshoOnceValues).map(([header, fixedValue]) => ({ header, fixedValue })) })
  await agent.put(`/api/templates/${t.id}/accounts/${acc.id}`).send({ values: accountValues })
  const cat = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === 'Jamdani')
  await agent.put(`/api/templates/${t.id}/categories/${cat.id}`).send({ values: categoryValues })
  const made = await agent.post('/api/catalogue-builder/generate').send({ templateId: t.id, accountId: acc.id, categoryId: cat.id, rows: [saree(1, { Color: 'Blue' }), saree(2, { Color: 'Red' }), saree(3)] })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const sheet = 'Sarees-Fill this'
  const file = (await agent.get(`/api/catalogue-builder/batches/${made.body.batch.id}/file`).buffer(true).parse(binary)).body
  const col = (re) => t.columns.find((c) => re.test(c.header)).col
  const [name, sku] = [col(/^product name$/i), col(/^sku id$/i)]
  const TULIP = CARE.replace('Care', 'Tulip').replace('DESCRIPTION', 'NAME')
  const failed = await writeCells(file, sheet, new Map([[6, new Map([['B', 'INVALID'], ['C', TULIP], [name, 'Saree Cream & Tulip Blue']])]]))
  const a = (await analyse(failed, 'r.xlsx')).body
  assert.equal(a.rest.length, 2)
  assert.match(a.sarees[0].issues[0].title, /warning for the word “Tulip”/)
  assert.deepEqual(a.newWords, ['tulip']) // offered for Settings → Listing words
  assert.deepEqual(a.sarees[0].asks.map((x) => [x.header, x.mayKeepWord]), [['Product Name', true]])
  assert.equal((await fix(failed, 'r.xlsx', acc.id, [{ row: 6 }])).status, 409)

  const names = async (res) => [...await cellsOf(res.body.file.base64, sheet)].filter(([r, c]) => r >= 5 && c.get(sku)?.value).map(([, c]) => c.get(name).value)
  const before = [...(await readSheet(await openWorkbook(file), sheet)).rows].filter(([r]) => r >= 5 && r <= 7).map(([, c]) => c.get(name).value)
  const send = (plan) => agent.post('/api/qc-fix/fix').attach('file', failed, 'r.xlsx').field('accountId', acc.id).field('plan', JSON.stringify(plan))
  // Nothing corrected: no full file either.
  assert.equal((await send({ sarees: [], full: true })).body.file, null)
  const done = await send({ sarees: [{ row: 6, values: { 'Product Name': 'Saree Cream & Teal' } }], full: true })
  assert.equal(done.status, 200, JSON.stringify(done.body))
  assert.deepEqual(await names(done), [before[0], 'Saree Cream & Teal', before[2]])
  assert.equal([...await cellsOf(done.body.file.base64, sheet)].filter(([r, c]) => r >= 5 && c.get('B')?.value).length, 0)
  // The whole old file is replaced by the new one on Upload History.
  const { batches } = (await agent.get('/api/catalogue-builder/uploads')).body
  assert.deepEqual(batches.map((b) => [b.batchCode, b.rows.length]), [[done.body.batch.batchCode, 3]])
  // A saree that is live already never goes along; "only the corrected" and keeping a warned word work too.
  const { default: AccountCatalogue } = await import('../src/models/AccountCatalogue.js')
  await AccountCatalogue.updateOne({ account: acc.id, sellerSkuKey: made.body.batch.rows[2].sku.toUpperCase() }, { $set: { status: 'Uploaded' } })
  assert.equal((await analyse(failed, 'r.xlsx')).body.rest.length, 1)
  const only = await send({ sarees: [{ row: 6, confirmed: true }] })
  assert.equal(only.status, 200, JSON.stringify(only.body))
  assert.deepEqual(await names(only), ['Saree Cream & Tulip Blue'])
  // Once added, it is no longer new and Fix replaces it.
  const { words } = (await agent.get('/api/settings/meesho-words')).body
  await agent.put('/api/settings/meesho-words').send({ words: [...words, { word: 'tulip', instead: 'light' }] })
  const known = (await analyse(failed, 'r.xlsx')).body
  assert.deepEqual(known.newWords, [])
  assert.deepEqual(known.sarees[0].changes.map((x) => x.to), ['Saree Cream & Light Blue'])
})

test('files that are not a QC result are explained', async () => {
  await agent.post('/api/accounts').send({ marketplace: 'Flipkart', storeName: 'Luxaro', sellerId: 'x1', email: 'x1@example.com' })
  assert.match((await analyse(Buffer.from('nope'), 'x.xlsx')).body.error.message, /not a QC result file/)
  assert.match((await analyse(await flipkartTemplate(), LUX)).body.error.message, /no sarees in this file/)
  assert.match((await analyse(await writeCells(await flipkartTemplate(), 'sari', new Map([[5, new Map([['G', 'A']])]])), LUX)).body.error.message, /no QC result yet/)
  assert.equal((await request(app).post('/api/qc-fix/analyse')).status, 401)
})
