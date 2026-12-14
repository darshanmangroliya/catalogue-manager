// Phase 5: the QC result file. The seller panel gives back the template with its result columns filled in
// (Flipkart: Catalog QC Status / Product Data Status / reasons / FSN; Meesho: ERROR STATUS / ERROR MESSAGE).
// The app reads it, marks each saree live or refused with the reason, lets you fix refused ones, and Retry
// makes a new file with only those.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'
import { meeshoTemplate, meeshoOnceValues, accountValues, categoryValues, saree } from './fixtures/meeshoTemplate.js'
import { flipkartTemplate } from './fixtures/flipkartTemplate.js'
import { openWorkbook, readSheet, writeCells } from '../src/services/xlsx.service.js'
import { classify, readQcResult } from '../src/services/qcResult.service.js'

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

async function setup(n = 3) {
  const a1 = (await agent.post('/api/accounts').send({ marketplace: 'Meesho', storeName: 'Meesho Store 1', sellerId: 'MS-1', email: 'ms1@example.com' })).body.account
  const t = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees-10003-MeeshoTemplate.xlsx')).body.template
  await agent.patch(`/api/templates/${t.id}`).send({ columns: Object.entries(meeshoOnceValues).map(([header, fixedValue]) => ({ header, fixedValue })) })
  await agent.put(`/api/templates/${t.id}/accounts/${a1.id}`).send({ values: accountValues })
  const cat = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === 'Jamdani')
  await agent.put(`/api/templates/${t.id}/categories/${cat.id}`).send({ values: categoryValues })
  const colours = ['Blue', 'Red']
  const rows = Array.from({ length: n }, (_, i) => saree(i + 1, { Color: colours[i % 2] }))
  const gen = await agent.post('/api/catalogue-builder/generate').send({ templateId: t.id, accountId: a1.id, categoryId: cat.id, rows })
  assert.equal(gen.status, 201, JSON.stringify(gen.body))
  return { a1, batch: gen.body.batch }
}

// The file the app made, with Meesho's result columns (B: ERROR STATUS, C: ERROR MESSAGE) filled in per SKU.
async function meeshoResult(batchId, results) {
  const file = (await agent.get(`/api/catalogue-builder/batches/${batchId}/file`).buffer(true).parse(binary)).body
  const { rows } = await readSheet(await openWorkbook(file), 'Sarees-Fill this')
  const writes = new Map()
  for (const [r, cells] of rows) {
    const sku = cells.get('AN')?.value || cells.get('AM')?.value
    if (r >= 5 && results[sku]) writes.set(r, new Map([['B', results[sku][0]], ['C', results[sku][1]]]))
  }
  assert.equal(writes.size, Object.keys(results).length, 'every SKU found in the made file')
  return writeCells(file, 'Sarees-Fill this', writes)
}

const listing = async (accountId, sku) => {
  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  return AccountCatalogue.findOne({ account: accountId, sellerSkuKey: sku.toUpperCase() }).lean()
}

test('result rows are read loosely: failed, disapproved or a reason → refused; passed, approved → live', () => {
  assert.equal(classify({ qcStatus: 'QC Failed', qcReason: 'Watermark on image' }).result, 'rejected')
  assert.equal(classify({ qcStatus: 'QC Failed', qcReason: 'Watermark on image' }).reason, 'Watermark on image')
  assert.equal(classify({ dataStatus: 'Disapproved', dataReason: 'Brand not approved' }).result, 'rejected')
  assert.equal(classify({ qcStatus: 'QC Passed', fsn: 'SARH7ZK3GQ' }).result, 'live')
  assert.equal(classify({ qcStatus: 'QC Passed', fsn: 'SARH7ZK3GQ' }).fsn, 'SARH7ZK3GQ')
  assert.equal(classify({ dataStatus: 'Approved' }).result, 'live')
  assert.equal(classify({ errorStatus: 'Error', errorMessage: 'Invalid HSN' }).result, 'rejected')
  assert.equal(classify({ errorMessage: 'Image resolution too low' }).result, 'rejected')
  assert.equal(classify({ errorStatus: 'No Error' }).result, 'live')
  assert.equal(classify({ qcStatus: 'In Progress' }).result, null)
  assert.equal(classify({}).result, null)
})

test('a Flipkart result file: Product Data Status and the FSN are read by column name', async () => {
  const file = await writeCells(await flipkartTemplate(), 'sari', new Map([
    [5, new Map([['A', 'SARH7ZK3GQ'], ['E', 'Approved'], ['G', 'KOLAM - RED 001']])],
    [6, new Map([['E', 'Disapproved'], ['G', 'KOLAM - BLUE 001']])],
    [7, new Map([['E', 'Approved'], ['G', 'SOMEONE ELSE 9']])],
  ]))
  const r = await readQcResult(file, { wantedKeys: ['KOLAM - RED 001', 'KOLAM - BLUE 001'] })
  assert.equal(r.marketplace, 'Flipkart')
  assert.deepEqual(r.found.get('KOLAM - RED 001'), { sku: 'KOLAM - RED 001', result: 'live', reason: '', fsn: 'SARH7ZK3GQ' })
  assert.equal(r.found.get('KOLAM - BLUE 001').result, 'rejected')
  assert.equal(r.unmatched, 1)
  // A file without result columns says what to upload.
  await assert.rejects(readQcResult(Buffer.from('nope')), /Excel/)
})

test('Meesho QC result: preview, then apply marks live and refused with the reason', async () => {
  const { a1, batch } = await setup()
  const [s1, s2, s3] = batch.rows.map((r) => r.sku)
  const file = await meeshoResult(batch.id, { [s1]: ['Error', 'Image has a watermark'], [s2]: ['No Error', ''] })

  const preview = await agent.post(`/api/catalogue-builder/batches/${batch.id}/qc-result?dryRun=true`).attach('file', file, 'result.xlsx')
  assert.equal(preview.status, 200, JSON.stringify(preview.body))
  assert.deepEqual(preview.body.summary.rejected, [{ sku: s1, reason: 'Image has a watermark' }])
  assert.deepEqual(preview.body.summary.live.map((x) => x.sku), [s2])
  assert.deepEqual(preview.body.summary.noResult, [s3])
  assert.equal(preview.body.batch, undefined)
  assert.equal((await listing(a1.id, s1)).status, 'Pending') // nothing changed yet

  const applied = await agent.post(`/api/catalogue-builder/batches/${batch.id}/qc-result`).attach('file', file, 'result.xlsx')
  assert.equal(applied.status, 200, JSON.stringify(applied.body))
  const b = applied.body.batch
  assert.equal(b.uploadStatus, 'Needs fixing')
  assert.ok(b.uploadedAt, 'a file with a QC result counts as uploaded')
  assert.deepEqual(b.rows.map((r) => [r.live, r.rejected]), [[false, 'Image has a watermark'], [true, null], [false, null]])
  assert.equal((await listing(a1.id, s1)).status, 'Rejected')
  assert.equal((await listing(a1.id, s2)).status, 'Uploaded')
  assert.equal(b.events.at(-1).type, 'qc-result')
  assert.equal((await agent.get('/api/catalogue-builder/uploads')).body.counts['Needs fixing'], 1)

  // Ticking a refused saree live (e.g. it passed on appeal) clears its refusal.
  const live = await agent.post(`/api/catalogue-builder/batches/${batch.id}/live`).send({ skus: [s1, s2] })
  assert.equal(live.body.batch.rows[0].rejected, null)
  assert.equal(live.body.batch.uploadStatus, 'Partly live')
})

test('a result file for another file, another marketplace or without results is refused', async () => {
  const { batch } = await setup(1)
  const other = await writeCells(await flipkartTemplate(), 'sari', new Map([[5, new Map([['E', 'Approved'], ['G', batch.rows[0].sku]])]]))
  const wrongMarket = await agent.post(`/api/catalogue-builder/batches/${batch.id}/qc-result`).attach('file', other, 'fk.xlsx')
  assert.equal(wrongMarket.status, 400)
  assert.match(wrongMarket.body.error.message, /Flipkart result file/)
  const blank = await agent.post(`/api/catalogue-builder/batches/${batch.id}/qc-result`).attach('file', await meeshoTemplate(), 'blank.xlsx')
  assert.equal(blank.status, 400)
  assert.match(blank.body.error.message, /None of the 1 SKUs/)
  const notExcel = await agent.post(`/api/catalogue-builder/batches/${batch.id}/qc-result`).attach('file', Buffer.from('x'), 'x.csv')
  assert.equal(notExcel.status, 400)
})

test('fix a refused saree, then Retry moves only the refused ones into a new file', async () => {
  const { a1, batch } = await setup()
  const [s1, s2, s3] = batch.rows.map((r) => r.sku)
  const file = await meeshoResult(batch.id, { [s1]: ['Error', 'Image has a watermark'], [s2]: ['No Error', ''] })
  await agent.post(`/api/catalogue-builder/batches/${batch.id}/qc-result`).attach('file', file, 'result.xlsx')

  const row = batch.rows[0]
  const newMain = 'https://res.cloudinary.com/demo/image/upload/catalogue-manager/clean-front.jpg'
  // The price can't be above the MRP; a main photo can't be another saree's main photo; a live saree can't be edited.
  assert.equal((await agent.patch(`/api/catalogue-builder/batches/${batch.id}/rows`).send({ ...row, price: row.mrp + 1 })).status, 400)
  const clash = await agent.patch(`/api/catalogue-builder/batches/${batch.id}/rows`).send({ ...row, images: [batch.rows[2].images[0]] })
  assert.equal(clash.status, 400)
  assert.match(clash.body.error.message, /already the main photo of/)
  assert.equal((await agent.patch(`/api/catalogue-builder/batches/${batch.id}/rows`).send({ ...batch.rows[1] })).status, 400)
  const fixed = await agent.patch(`/api/catalogue-builder/batches/${batch.id}/rows`).send({ ...row, productName: 'Royal Peacock Jacquard Saree', images: [newMain, ...row.images.slice(1)] })
  assert.equal(fixed.status, 200, JSON.stringify(fixed.body))
  assert.equal(fixed.body.batch.rows[0].images[0], newMain)
  assert.match(fixed.body.batch.events.at(-1).text, /name, photos/)

  const retry = await agent.post(`/api/catalogue-builder/batches/${batch.id}/retry`).send({})
  assert.equal(retry.status, 201, JSON.stringify(retry.body))
  assert.deepEqual(retry.body.batch.rows.map((r) => r.sku), [s1])
  assert.equal(retry.body.batch.rows[0].productName, 'Royal Peacock Jacquard Saree')
  assert.equal(retry.body.batch.uploadStatus, 'Not uploaded')
  assert.match(retry.body.batch.events[0].text, new RegExp(`Retry of ${batch.batchCode}`))
  // The old file keeps the rest and its record: one live, one still waiting for QC.
  assert.deepEqual(retry.body.from.rows.map((r) => r.sku), [s2, s3])
  assert.equal(retry.body.from.uploadStatus, 'Partly live')
  assert.equal((await listing(a1.id, s1)).status, 'Pending')
  // Nothing left to retry.
  assert.equal((await agent.post(`/api/catalogue-builder/batches/${batch.id}/retry`).send({})).status, 400)
  // The new file holds only the retried saree.
  const sheet = (await agent.get(`/api/catalogue-builder/batches/${retry.body.batch.id}/file`).buffer(true).parse(binary)).body
  const { rows } = await readSheet(await openWorkbook(sheet), 'Sarees-Fill this')
  const skus = [...rows].filter(([r]) => r >= 5).map(([, c]) => c.get('AN')?.value || c.get('AM')?.value).filter(Boolean)
  assert.deepEqual([...new Set(skus)], [s1])
})

test('when every saree was refused, Retry makes the same file again', async () => {
  const { a1, batch } = await setup(2)
  const [s1, s2] = batch.rows.map((r) => r.sku)
  const file = await meeshoResult(batch.id, { [s1]: ['Error', 'Blurry photo'], [s2]: ['Error', 'Blurry photo'] })
  await agent.post(`/api/catalogue-builder/batches/${batch.id}/qc-result`).attach('file', file, 'result.xlsx')
  const retry = await agent.post(`/api/catalogue-builder/batches/${batch.id}/retry`).send({})
  assert.equal(retry.status, 200, JSON.stringify(retry.body))
  assert.equal(retry.body.batch.id, batch.id)
  assert.equal(retry.body.batch.uploadStatus, 'Not uploaded')
  assert.deepEqual(retry.body.batch.rows.map((r) => r.rejected), [null, null])
  assert.match(retry.body.batch.events.at(-1).text, /2 refused at QC before/)
  assert.equal((await listing(a1.id, s1)).status, 'Pending')
})
