import { test, before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { startTestApp, stopTestApp, clearDB, owner, modelPhoto, testImage } from './helpers.js'
import { meeshoTemplate, meeshoOnceValues, accountValues, categoryValues, saree } from './fixtures/meeshoTemplate.js'
import { flipkartTemplate } from './fixtures/flipkartTemplate.js'
import sharp from 'sharp'

let app
let agent
before(async () => { app = await startTestApp() })
after(stopTestApp)
beforeEach(async () => {
  await clearDB()
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})

const ms = (n) => ({ marketplace: 'Meesho', storeName: `Meesho Store ${n}`, sellerId: `MS-${n}`, email: `ms${n}@example.com` })
const fk = { marketplace: 'Flipkart', storeName: 'FK Store', sellerId: 'FK-1', email: 'fk@example.com' }

// Two Meesho accounts, a Flipkart account, the template and a category, all set up.
async function setup() {
  const a1 = (await agent.post('/api/accounts').send(ms(1))).body.account
  const a2 = (await agent.post('/api/accounts').send(ms(2))).body.account
  const f1 = (await agent.post('/api/accounts').send(fk)).body.account
  const up = await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees-10003-MeeshoTemplate.xlsx')
  assert.equal(up.status, 201, JSON.stringify(up.body))
  const t = up.body.template
  assert.equal((await agent.patch(`/api/templates/${t.id}`).send({ columns: Object.entries(meeshoOnceValues).map(([header, fixedValue]) => ({ header, fixedValue })) })).status, 200)
  for (const a of [a1, a2]) assert.equal((await agent.put(`/api/templates/${t.id}/accounts/${a.id}`).send({ values: accountValues })).status, 200)
  const cat = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === 'Jamdani')
  assert.equal((await agent.put(`/api/templates/${t.id}/categories/${cat.id}`).send({ values: categoryValues })).status, 200)
  return { a1, a2, f1, t, cat }
}

test('uploads a template, saves account and category values, and replaces the file keeping settings', async () => {
  const { a1, f1, t, cat } = await setup()
  assert.equal(t.marketplace, 'Meesho')
  assert.equal(t.maxRows, 8)
  assert.equal((await agent.get(`/api/accounts/${a1.id}`)).body.account.listingDefaults['Manufacturer Name'], 'Trend Weaves')
  const c = (await agent.get(`/api/saree-categories/${cat.id}`)).body.category
  assert.equal(c.presets[0].values['Saree Fabric'], 'Jacquard')

  // A Flipkart account can't take Meesho values; values for other kinds of fields are ignored.
  assert.equal((await agent.put(`/api/templates/${t.id}/accounts/${f1.id}`).send({ values: accountValues })).status, 400)
  await agent.put(`/api/templates/${t.id}/accounts/${a1.id}`).send({ values: { 'GST %': '18', 'Pkg. Size': 'x' } })
  assert.equal((await agent.get(`/api/accounts/${a1.id}`)).body.account.listingDefaults['GST %'], undefined)

  // Switch a field to "per saree", then upload the same template again: settings stay.
  await agent.patch(`/api/templates/${t.id}`).send({ columns: [{ header: 'Saree Fabric', source: 'row' }] })
  const again = await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'new.xlsx')
  assert.equal(again.body.replaced, true)
  assert.equal(again.body.template.id, t.id)
  assert.equal(again.body.template.columns.find((x) => x.header === 'Saree Fabric').source, 'row')
  assert.equal(again.body.template.columns.find((x) => x.header === 'Inventory').fixedValue, '10')

  // System and formula columns can't be moved.
  assert.equal((await agent.patch(`/api/templates/${t.id}`).send({ columns: [{ header: 'ERROR STATUS', source: 'row' }] })).status, 400)
  // Not a template.
  assert.equal((await agent.post('/api/templates').attach('file', Buffer.from('x'), 'x.xlsx')).status, 400)
  assert.equal((await agent.post('/api/templates').attach('file', Buffer.from('x'), 'x.csv')).status, 400)
  // The original file can be downloaded.
  const orig = await agent.get(`/api/templates/${t.id}/file`).buffer(true)
  assert.equal(orig.status, 200)
})

test('Save makes the file when everything is clear, and records the SKUs', async () => {
  const { a1, t, cat } = await setup()
  const body = { templateId: t.id, accountId: a1.id, categoryId: cat.id, rows: [saree(1), saree(2, { Color: 'Red' })] }
  const check = await agent.post('/api/catalogue-builder/check').send(body)
  assert.equal(check.status, 200)
  assert.equal(check.body.ok, true, JSON.stringify(check.body))

  const gen = await agent.post('/api/catalogue-builder/generate').send(body)
  assert.equal(gen.status, 201, JSON.stringify(gen.body))
  const b = gen.body.batch
  assert.match(b.batchCode, /^NC-\d+$/)
  assert.equal(b.rows.length, 2)
  assert.match(b.fileName, /\.xlsx$/)

  const file = await agent.get(`/api/catalogue-builder/batches/${b.id}/file`).buffer(true).parse((res, cb) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => cb(null, Buffer.concat(chunks)))
  })
  assert.equal(file.status, 200)
  assert.ok(file.body.length > 500)

  // The sarees count towards the category, which now can't be deleted.
  const listed = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.id === cat.id)
  assert.equal(listed.productCount, 2)
  assert.equal((await agent.delete(`/api/saree-categories/${cat.id}`)).status, 409)
  // Nor can the template.
  assert.equal((await agent.delete(`/api/templates/${t.id}`)).status, 409)
  assert.equal((await agent.get('/api/catalogue-builder/batches')).body.batches.length, 1)
})

test('a SKU in the ticked account always blocks; in any other account it blocks until it is confirmed as the same saree', async () => {
  const { a1, a2, f1, t, cat } = await setup()
  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  const flipkartName = /flipkart/i.test(f1.label) ? f1.label : `${f1.label} (Flipkart)`
  // SKU 2 is already listed on the Flipkart account, and SKU 3 on Meesho Store 2 (both from imported listings).
  await AccountCatalogue.create({ account: f1.id, marketplace: 'Flipkart', sellerSku: 'new morlo - blue 002', source: 'manual' })
  await AccountCatalogue.create({ account: a2.id, marketplace: 'Meesho', sellerSku: saree(3).sku, source: 'imported' })

  // To Meesho Store 2: SKU 3 is there already and SKU 2 is on Flipkart, so the whole batch is blocked and nothing is made.
  const body = { templateId: t.id, accountId: a2.id, categoryId: cat.id, rows: [saree(1), saree(2), saree(3)] }
  const res = await agent.post('/api/catalogue-builder/generate').send(body)
  assert.equal(res.status, 409)
  assert.deepEqual(res.body.duplicates.map((d) => [d.row, d.kind, d.accounts]), [[1, 'sku', [flipkartName]], [2, 'sku', ['Meesho Store 2']]])
  assert.deepEqual(res.body.duplicates.map((d) => d.confirm), [true, false])
  assert.equal((await agent.get('/api/catalogue-builder/batches')).body.batches.length, 0)
  assert.equal(await AccountCatalogue.countDocuments({ source: 'app' }), 0)

  // Saying "same saree" doesn't help in the account that has it.
  const said = await agent.post('/api/catalogue-builder/check').send({ ...body, sameSaree: [saree(2).sku, saree(3).sku] })
  assert.deepEqual(said.body.duplicates.map((d) => d.row), [2])

  // New Catalogue asks about the SKUs before its review step. Letter case and spaces don't matter.
  const ask = (skus, accountIds) => agent.post('/api/catalogue-builder/sku-check').send({ skus, accountIds })
  const answer = (await ask([saree(1).sku, ` ${saree(3).sku.toLowerCase()} `, ''], [a1.id])).body.taken
  assert.deepEqual(answer.map((x) => [x.sku, x.accounts, x.confirm]), [[saree(3).sku.toLowerCase(), ['Meesho Store 2'], true]])
  assert.match(answer[0].message, /already exists in Meesho Store 2\. Say if it is the same saree, or use a new SKU\.$/)
  assert.deepEqual((await ask([saree(3).sku], [a1.id, a2.id])).body.taken.map((x) => x.confirm), [false])
  assert.deepEqual((await ask([], [a1.id])).body, { taken: [] })
  assert.equal((await ask('SR', [a1.id])).status, 400)

  // To Meesho Store 1: SKU 2 (only on Flipkart) and SKU 3 (only on Meesho Store 2) are stopped, until confirmed.
  const unsure = await agent.post('/api/catalogue-builder/generate').send({ ...body, accountId: a1.id, sameSaree: [saree(3).sku] })
  assert.equal(unsure.status, 409)
  assert.deepEqual(unsure.body.duplicates.map((d) => [d.row, d.confirm]), [[1, true]])
  const made = await agent.post('/api/catalogue-builder/generate').send({ ...body, accountId: a1.id, sameSaree: [saree(2).sku.toLowerCase(), saree(3).sku] })
  assert.equal(made.status, 201, JSON.stringify(made.body))

  // Now on Meesho Store 1, the same sarees can't go to Meesho Store 1 again (same SKU, and so the same photo) ...
  const again = await agent.post('/api/catalogue-builder/check').send({ ...body, accountId: a1.id, rows: [saree(1)] })
  assert.equal(again.body.ok, false)
  assert.deepEqual(again.body.duplicates.map((d) => d.kind).sort(), ['photo', 'sku'])
  assert.ok(again.body.duplicates.every((d) => d.accounts.includes('Meesho Store 1')))
  // ... but SKU 1 may go to Meesho Store 2 with its own photos, confirmed as the same saree.
  const other = await agent.post('/api/catalogue-builder/check').send({ ...body, accountId: a2.id, rows: [saree(1)], sameSaree: [saree(1).sku] })
  assert.equal(other.body.ok, true, JSON.stringify(other.body))
  // Its main photo under ANOTHER SKU is still blocked in every account.
  const photo = await agent.post('/api/catalogue-builder/check').send({ ...body, accountId: a2.id, rows: [{ ...saree(6), images: saree(1).images }] })
  assert.deepEqual(photo.body.duplicates.map((d) => [d.row, d.kind, d.accounts]), [[0, 'photo', ['Meesho Store 1']]])

  // The same SKU twice in one batch.
  const twice = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [saree(7), { ...saree(7), images: [] }] })
  assert.ok(twice.body.duplicates.some((d) => d.row === 1 && d.kind === 'sku'))
})

test('missing details block the file and say where to fill them', async () => {
  const { a1, t, cat } = await setup()
  await agent.put(`/api/templates/${t.id}/categories/${cat.id}`).send({ values: { Blouse: 'Running Blouse' } })
  const res = await agent.post('/api/catalogue-builder/generate').send({ templateId: t.id, accountId: a1.id, categoryId: cat.id, rows: [saree(1, { Color: 'Pink' })] })
  assert.equal(res.status, 409)
  const fields = res.body.problems.map((p) => p.field)
  assert.ok(fields.includes('Saree Fabric'))
  assert.ok(fields.includes('Color'))
  assert.match(res.body.problems.find((p) => p.field === 'Saree Fabric').message, /category details/)

  const invalid = await agent.post('/api/catalogue-builder/generate').send({ templateId: t.id, accountId: a1.id, categoryId: cat.id, rows: [{ sku: '', productName: 'x', price: 'abc', mrp: 1 }] })
  assert.equal(invalid.status, 400)
  assert.ok(invalid.body.error.fields['rows.0.sku'])
})

test('deleting a made catalogue frees its SKUs', async () => {
  const { a1, a2, t, cat } = await setup()
  const body = { templateId: t.id, accountId: a1.id, categoryId: cat.id, rows: [saree(1)] }
  const b = (await agent.post('/api/catalogue-builder/generate').send(body)).body.batch
  assert.equal((await agent.post('/api/catalogue-builder/check').send(body)).body.ok, false)
  // In another account it only needs confirming.
  assert.deepEqual((await agent.post('/api/catalogue-builder/check').send({ ...body, accountId: a2.id })).body.duplicates.map((d) => [d.kind, d.confirm]), [['sku', true]])
  assert.equal((await agent.delete(`/api/catalogue-builder/batches/${b.id}`)).status, 200)
  assert.equal((await agent.post('/api/catalogue-builder/check').send(body)).body.ok, true)
})

test('photo hosting: keys are checked with Cloudinary, stored encrypted, and photos get stable links', async (t) => {
  const realFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts })
    if (String(url).endsWith('/usage')) {
      const auth = opts.headers?.Authorization || ''
      return new Response('{}', { status: auth.includes(Buffer.from('key:secret').toString('base64')) ? 200 : 401 })
    }
    const publicId = opts.body.get('public_id')
    return new Response(JSON.stringify({ secure_url: `https://res.cloudinary.com/demo/image/upload/${publicId}.jpg` }), { status: 200 })
  }
  t.after(() => { globalThis.fetch = realFetch })

  assert.equal((await agent.get('/api/settings/photo-hosting')).body.photoHosting.configured, false)
  assert.equal((await agent.post('/api/catalogue-builder/images').attach('images', await testImage(), 'a.jpg')).status, 400)
  assert.equal((await agent.put('/api/settings/photo-hosting').send({ cloudName: 'demo', apiKey: 'key', apiSecret: 'wrong' })).status, 400)
  const ok = await agent.put('/api/settings/photo-hosting').send({ cloudName: 'demo', apiKey: 'key', apiSecret: 'secret' })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.photoHosting.configured, true)
  assert.ok(!JSON.stringify(ok.body).includes('secret'))

  const img = await testImage()
  const r1 = await agent.post('/api/catalogue-builder/images').attach('images', img, 'a.jpg')
  assert.equal(r1.status, 200, JSON.stringify(r1.body))
  const r2 = await agent.post('/api/catalogue-builder/images').attach('images', img, 'copy.jpg')
  assert.equal(r1.body.images[0].url, r2.body.images[0].url) // same photo, same link
  const other = await agent.post('/api/catalogue-builder/images').attach('images', await testImage({ colour: 'navy' }), 'b.jpg')
  assert.notEqual(other.body.images[0].url, r1.body.images[0].url)
  const upload = calls.find((c) => c.url.endsWith('/image/upload'))
  assert.ok(upload.opts.body.get('signature'))
  assert.equal(upload.opts.body.get('api_secret'), null) // the secret itself is never sent
  // Filed in the catalogue-manager folder in both Cloudinary folder modes; links stay …/catalogue-manager/<fingerprint>.
  assert.equal(upload.opts.body.get('asset_folder'), 'catalogue-manager')
  assert.match(upload.opts.body.get('public_id'), /^catalogue-manager\/[0-9a-f]{32}$/)

  // An account in the older fixed-folders mode that refuses asset_folder: sent again without it.
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts })
    if (opts.body.get('asset_folder')) return new Response(JSON.stringify({ error: { message: 'Invalid parameter asset_folder' } }), { status: 400 })
    return new Response(JSON.stringify({ secure_url: `https://res.cloudinary.com/demo/image/upload/${opts.body.get('public_id')}.jpg` }), { status: 200 })
  }
  const fixed = await agent.post('/api/catalogue-builder/images').attach('images', await testImage({ colour: 'teal' }), 'c.jpg')
  assert.equal(fixed.status, 200, JSON.stringify(fixed.body))
  assert.match(fixed.body.images[0].url, /\/catalogue-manager\/[0-9a-f]{32}\.jpg$/)
})

test('hidden fields: Included Components is hidden with a fixed value; older templates get it hidden once', async () => {
  const { t } = await setup()
  const ic = t.columns.find((c) => c.header === 'Included Components')
  assert.deepEqual([ic.source, ic.fixedValue, ic.hidden], ['fixed', 'Saree with Blouse Piece', true])

  // It can be shown again, and a required field can't be hidden without a fixed value.
  let res = await agent.patch(`/api/templates/${t.id}`).send({ columns: [{ header: 'Included Components', hidden: false }] })
  assert.equal(res.body.template.columns.find((c) => c.header === 'Included Components').hidden, false)
  res = await agent.patch(`/api/templates/${t.id}`).send({ columns: [{ header: 'Inventory', fixedValue: '', hidden: true }] })
  assert.equal(res.status, 400)

  // A template saved before hiding existed: the start-up step hides it once, and not again after you show it.
  const PlatformTemplate = (await import('../src/models/PlatformTemplate.js')).default
  await PlatformTemplate.updateOne({ _id: t.id, 'columns.header': 'Included Components' }, { $set: { 'columns.$.source': 'category', 'columns.$.fixedValue': '', 'columns.$.hidden': false } })
  assert.equal(await PlatformTemplate.applyHiddenDefaults(), 1)
  const after = (await agent.get(`/api/templates/${t.id}`)).body.template.columns.find((c) => c.header === 'Included Components')
  assert.deepEqual([after.source, after.fixedValue, after.hidden], ['fixed', 'Saree with Blouse Piece', true])
  await agent.patch(`/api/templates/${t.id}`).send({ columns: [{ header: 'Included Components', hidden: false }] })
  assert.equal(await PlatformTemplate.applyHiddenDefaults(), 0)
})

test('Wrong/Defective Returns Price is typed per saree; older templates switch to it once', async () => {
  const { a1, t, cat } = await setup()
  assert.equal(t.columns.find((c) => c.header === 'Wrong/Defective Returns Price').source, 'row')
  const body = { templateId: t.id, accountId: a1.id, categoryId: cat.id, rows: [saree(1, { 'Wrong/Defective Returns Price': '999' })] }
  const res = await agent.post('/api/catalogue-builder/check').send(body)
  assert.equal(res.body.ok, false)
  assert.match(res.body.problems[0].message, /not be more than the selling price/)
  assert.equal((await agent.post('/api/catalogue-builder/generate').send({ ...body, rows: [saree(1, { 'Wrong/Defective Returns Price': '760' })] })).status, 201)

  const PlatformTemplate = (await import('../src/models/PlatformTemplate.js')).default
  await PlatformTemplate.updateOne({ _id: t.id, 'columns.header': 'Wrong/Defective Returns Price' }, { $set: { 'columns.$.source': 'formula' } })
  assert.equal(await PlatformTemplate.applyRowFormulaDefaults(), 1)
  assert.equal((await agent.get(`/api/templates/${t.id}`)).body.template.columns.find((c) => c.header === 'Wrong/Defective Returns Price').source, 'row')
  assert.equal(await PlatformTemplate.applyRowFormulaDefaults(), 0)
})

test('several accounts at once: one list of sarees, same SKUs in every chosen account, one file per account', async () => {
  const { a1, a2, f1, t, cat } = await setup()
  const base = { templateId: t.id, categoryId: cat.id, accountIds: [a1.id, a2.id] }

  // The same saree going to both chosen accounts is not a clash.
  let res = await agent.post('/api/catalogue-builder/check-all').send({ ...base, rows: [saree(1), saree(2)] })
  assert.equal(res.body.ok, true, JSON.stringify(res.body))

  // A SKU in an account that isn't ticked (here the Flipkart one) needs confirming; in a ticked one it blocks everything.
  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  await AccountCatalogue.create({ account: f1.id, marketplace: 'Flipkart', sellerSku: saree(2).sku, source: 'imported' })
  res = await agent.post('/api/catalogue-builder/check-all').send({ ...base, rows: [saree(1), saree(2)] })
  assert.deepEqual(res.body.duplicates.map((d) => [d.row, d.kind, d.confirm]), [[1, 'sku', true]])
  res = await agent.post('/api/catalogue-builder/check-all').send({ ...base, rows: [saree(1), saree(2)], sameSaree: [saree(2).sku] })
  assert.equal(res.body.ok, true, JSON.stringify(res.body))
  await AccountCatalogue.create({ account: a2.id, marketplace: 'Meesho', sellerSku: saree(2).sku, source: 'imported' })
  res = await agent.post('/api/catalogue-builder/generate-all').send({ ...base, rows: [saree(1), saree(2)] })
  assert.equal(res.status, 409)
  assert.deepEqual(res.body.duplicates.map((d) => [d.row, d.kind, d.accounts]), [[1, 'sku', ['Meesho Store 2']]])
  assert.equal((await agent.get('/api/catalogue-builder/batches')).body.batches.length, 0)

  // Repeats inside the list are clashes; a missing account detail names the account.
  await agent.put(`/api/templates/${t.id}/accounts/${a2.id}`).send({ values: { 'Manufacturer Name': '' } })
  res = await agent.post('/api/catalogue-builder/check-all').send({ ...base, rows: [saree(3), { ...saree(3), images: saree(4).images }, { ...saree(5), images: saree(3).images }] })
  const kinds = res.body.duplicates.map((d) => `${d.row}:${d.kind}`)
  assert.ok(kinds.includes('1:sku'))
  assert.ok(kinds.includes('2:photo'))
  assert.ok(res.body.problems.some((p) => p.message.startsWith('Meesho Store 2: Manufacturer Name')))
  await agent.put(`/api/templates/${t.id}/accounts/${a2.id}`).send({ values: accountValues })

  // An account chosen twice, or a Flipkart account with a Meesho template, is refused.
  assert.equal((await agent.post('/api/catalogue-builder/check-all').send({ ...base, accountIds: [a1.id, a1.id], rows: [saree(1)] })).status, 400)
  assert.equal((await agent.post('/api/catalogue-builder/check-all').send({ ...base, accountIds: [a1.id, f1.id], rows: [saree(1)] })).status, 400)

  // All clear: one file per account with the same sarees, and both as one zip.
  res = await agent.post('/api/catalogue-builder/generate-all').send({ ...base, rows: [saree(1), saree(3)] })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  assert.deepEqual(res.body.batches.map((b) => b.account.id), [a1.id, a2.id])
  assert.deepEqual(res.body.batches.map((b) => b.rows.map((r) => r.sku)), [[saree(1).sku, saree(3).sku], [saree(1).sku, saree(3).sku]])
  const zip = await agent.get(`/api/catalogue-builder/batches/zip?ids=${res.body.batches.map((b) => b.id).join(',')}`).buffer(true).parse((r, cb) => {
    const chunks = []
    r.on('data', (c) => chunks.push(c))
    r.on('end', () => cb(null, Buffer.concat(chunks)))
  })
  assert.equal(zip.status, 200)
  const JSZip = (await import('jszip')).default
  assert.equal(Object.keys((await JSZip.loadAsync(zip.body)).files).length, 2)

  // Afterwards those SKUs exist in both accounts, so a new catalogue can't use them there.
  res = await agent.post('/api/catalogue-builder/check-all').send({ ...base, accountIds: [a2.id], rows: [{ ...saree(1), images: ['https://x.test/new.jpg'] }] })
  assert.equal(res.body.ok, false)
})

test('one SKU across platforms: a saree made here for Meesho may be made for Flipkart with the same SKU and photos', async () => {
  const { a1, f1, t, cat } = await setup()
  const made = await agent.post('/api/catalogue-builder/generate-all').send({ templateId: t.id, categoryId: cat.id, accountIds: [a1.id], rows: [saree(1)] })
  assert.equal(made.status, 201)
  const { findDuplicates } = await import('../src/services/catalogueBuilder.service.js')

  // For Flipkart: same SKU and same photo are fine once confirmed as the same saree.
  const forFlipkart = { marketplace: 'Flipkart', accountIds: [f1.id] }
  assert.deepEqual((await findDuplicates([saree(1)], forFlipkart)).map((d) => [d.kind, d.confirm]), [['sku', true]])
  assert.deepEqual(await findDuplicates([saree(1)], { ...forFlipkart, sameSaree: [saree(1).sku] }), [])
  // For Meesho again: blocked (SKU and photo).
  const again = await findDuplicates([saree(1)], { marketplace: 'Meesho' })
  assert.deepEqual(again.map((d) => d.kind).sort(), ['photo', 'sku'])
  // Its photo under a different SKU is still blocked, even on Flipkart.
  assert.deepEqual((await findDuplicates([{ ...saree(9), images: saree(1).images }], { marketplace: 'Flipkart' })).map((d) => d.kind), ['photo'])

  // Imported listings always block, whatever the platform.
  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  await AccountCatalogue.create({ account: f1.id, marketplace: 'Flipkart', sellerSku: saree(2).sku, source: 'imported' })
  assert.equal((await findDuplicates([saree(2)], { marketplace: 'Meesho' })).length, 1)
  assert.equal((await findDuplicates([saree(2)], { marketplace: 'Flipkart' })).length, 1)
})

const photoLink = (name) => `https://res.cloudinary.com/demo/image/upload/catalogue-manager/${name}.jpg`

test('only the main (first) photo counts: the same photos in another order with a new SKU are fine', async () => {
  const { a1, t, cat } = await setup()
  const body = { templateId: t.id, accountId: a1.id, categoryId: cat.id }
  const P = (n) => photoLink(`set${n}`)
  assert.equal((await agent.post('/api/catalogue-builder/generate').send({ ...body, rows: [{ ...saree(1), images: [P(1), P(2), P(3), P(4)] }] })).status, 201)

  // One colour listed again in the same account: new SKU, same 4 photos, another photo first. Allowed.
  let res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...saree(2), images: [P(2), P(1), P(3), P(4)] }, { ...saree(3), images: [P(3), P(4), P(1), P(2)] }] })
  assert.equal(res.body.ok, true, JSON.stringify(res.body))

  // The same first photo under a new SKU is a duplicate.
  res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...saree(4), images: [P(1), P(4)] }] })
  assert.deepEqual(res.body.duplicates.map((d) => [d.row, d.kind, d.accounts]), [[0, 'photo', ['Meesho Store 1']]])
  assert.match(res.body.duplicates[0].message, /main \(first\) photo of SKU .* is the same as the main photo of SKU/)

  // Two sarees in this list with the same first photo: the second one is a duplicate.
  res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...saree(5), images: [P(5), P(1)] }, { ...saree(6), images: [P(5), P(2)] }] })
  assert.deepEqual(res.body.duplicates.map((d) => [d.row, d.kind]), [[1, 'photo']])
})

test('main photo: the same picture under another link is caught, the same pose in another colour is not', async (t) => {
  const { a1, t: tpl, cat } = await setup()
  const body = { templateId: tpl.id, accountId: a1.id, categoryId: cat.id }
  const { rememberPhoto, setPhotoDownloader } = await import('../src/services/photoMatch.service.js')
  const red = await testImage({ colour: 'maroon' })
  await rememberPhoto(photoLink('red'), red)
  assert.equal((await agent.post('/api/catalogue-builder/generate').send({ ...body, rows: [{ ...saree(1), images: [photoLink('red')] }] })).status, 201)

  // The same photo made smaller and saved again, uploaded through the app (its look is saved on upload).
  await rememberPhoto(photoLink('red-again'), await sharp(red).resize(600).jpeg({ quality: 70 }).toBuffer())
  let res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...saree(2), images: [photoLink('red-again')] }] })
  assert.deepEqual(res.body.duplicates.map((d) => d.kind), ['photo'])

  // Links typed in by hand are downloaded once to see what they show.
  const files = {
    'https://photos.example.com/red-copy.png': await sharp(red).png().toBuffer(),
    'https://photos.example.com/pink.jpg': await testImage({ colour: 'deeppink' }),
    'https://photos.example.com/side.jpg': await testImage({ colour: 'maroon', shape: 1 }),
  }
  const asked = []
  setPhotoDownloader(async (url) => (asked.push(url), files[url] ?? null))
  t.after(() => setPhotoDownloader(async () => null))
  res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...saree(3), images: ['https://photos.example.com/red-copy.png'] }] })
  assert.deepEqual(res.body.duplicates.map((d) => d.kind), ['photo'])
  res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...saree(4), images: ['https://photos.example.com/pink.jpg'] }, { ...saree(5), images: ['https://photos.example.com/side.jpg'] }] })
  assert.equal(res.body.ok, true, JSON.stringify(res.body))
  // Each link was downloaded only once; links that aren't public https are never downloaded.
  await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...saree(4), images: ['https://photos.example.com/pink.jpg'] }, { ...saree(6), images: ['http://127.0.0.1/x.jpg'] }] })
  assert.equal(asked.filter((u) => u.endsWith('pink.jpg')).length, 1)
  assert.ok(!asked.some((u) => u.includes('127.0.0.1')))
})

test('main photo: colours of one design on the same model and pose never block each other', async () => {
  const { a1, t: tpl, cat } = await setup()
  const body = { templateId: tpl.id, accountId: a1.id, categoryId: cat.id }
  const { rememberPhoto } = await import('../src/services/photoMatch.service.js')
  const navy = await modelPhoto({ saree: '#1c2547' })
  const black = await modelPhoto({ saree: '#18181a' })
  await rememberPhoto(photoLink('dot-navy'), navy)
  await rememberPhoto(photoLink('dot-black'), black)
  // The test template's Color list has only Blue and Red: Blue stands for navy blue, Red for black.
  const navyRow = { ...saree(1, { Color: 'Blue' }), sku: 'DOT SQUARE - NAVY BLUE 005', images: [photoLink('dot-navy')] }
  const blackRow = { ...saree(2, { Color: 'Red' }), sku: 'DOT SQUARE - BLACK 005', images: [photoLink('dot-black')], group: 'DOT SQUARE - NAVY BLUE 005' }

  // Both colours in one catalogue: no clash, and not even when the colour names are left empty (the photos differ).
  let res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [navyRow, blackRow] })
  assert.equal(res.body.ok, true, JSON.stringify(res.body))
  res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...navyRow, extra: {} }, { ...blackRow, extra: {} }] })
  assert.deepEqual(res.body.duplicates, [])

  // Black made earlier in this account, navy now: no clash either.
  assert.equal((await agent.post('/api/catalogue-builder/generate').send({ ...body, rows: [blackRow] })).status, 201)
  res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [navyRow] })
  assert.equal(res.body.ok, true, JSON.stringify(res.body))

  // Typed as different colours, two photos that look alike (here a re-saved copy) don't clash: they are two colours.
  await rememberPhoto(photoLink('dot-black-again'), await sharp(black).resize(600).jpeg({ quality: 70 }).toBuffer())
  res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...navyRow, images: [photoLink('dot-black-again')] }] })
  assert.equal(res.body.ok, true, JSON.stringify(res.body))

  // But a re-upload of the same black photo for black again is still caught, and so is the very same photo link
  // under another colour name.
  res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...blackRow, sku: 'DOT SQUARE - BLACK 006', images: [photoLink('dot-black-again')] }] })
  assert.deepEqual(res.body.duplicates.map((d) => d.kind), ['photo'])
  res = await agent.post('/api/catalogue-builder/check').send({ ...body, rows: [{ ...navyRow, images: [photoLink('dot-black')] }] })
  assert.deepEqual(res.body.duplicates.map((d) => d.kind), ['photo'])
})

test('older Flipkart templates move the saree/blouse length and blouse type to "same for every listing" once; purity stays per category', async () => {
  const t = (await agent.post('/api/templates').attach('file', await flipkartTemplate(), 'sari.xlsx')).body.template
  const sizes = ['Sari Length', 'Blouse Piece Length', 'Sari Purity', 'Blouse Piece Type']
  // Sari Purity (Pure, Blend or Art) depends on the fabric, so it is a category detail.
  assert.deepEqual(t.columns.filter((c) => sizes.includes(c.header)).map((c) => c.source), ['fixed', 'fixed', 'category', 'fixed'])
  // As an older version had them: per category, with values saved for two categories.
  await agent.patch(`/api/templates/${t.id}`).send({ columns: sizes.map((header) => ({ header, source: 'category' })) })
  const cats = (await agent.get('/api/saree-categories')).body.categories.slice(0, 2)
  await agent.put(`/api/templates/${t.id}/categories/${cats[0].id}`).send({ values: { 'Sari Length': '5.5 m', 'Blouse Piece Length': '0.8 m', 'Sari Purity': 'Pure' } })
  await agent.put(`/api/templates/${t.id}/categories/${cats[1].id}`).send({ values: { 'Sari Length': '5.5 m', 'Blouse Piece Length': '1 m', 'Sari Purity': 'Pure' } })

  const PlatformTemplate = (await import('../src/models/PlatformTemplate.js')).default
  assert.equal(await PlatformTemplate.applyOnceDefaults(), 1)
  const after = (await agent.get(`/api/templates/${t.id}`)).body.template.columns
  const c = (h) => after.find((x) => x.header === h)
  assert.deepEqual([c('Sari Length').source, c('Sari Length').fixedValue], ['fixed', '5.5 m']) // all categories agree
  assert.equal(c('Sari Purity').source, 'category') // not moved: each category keeps its own purity
  const cat0 = (await agent.get('/api/saree-categories')).body.categories.find((x) => x.id === cats[0].id)
  assert.equal(cat0.presets.find((p) => p.template === t.id).values['Sari Purity'], 'Pure')
  assert.deepEqual([c('Blouse Piece Type').source, c('Blouse Piece Type').fixedValue], ['fixed', ''])
  assert.deepEqual([c('Blouse Piece Length').source, c('Blouse Piece Length').fixedValue], ['fixed', '']) // they differ: left to fill once
  assert.equal(await PlatformTemplate.applyOnceDefaults(), 0) // only once
})

test('older templates move HSN, net weight and Sari Purity to the category once, keeping the old value as the default', async () => {
  const t = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees.xlsx')).body.template
  // As an older version had them: the same for every listing.
  await agent.patch(`/api/templates/${t.id}`).send({ columns: [{ header: 'HSN ID', source: 'fixed', fixedValue: '5407' }, { header: 'Net Weight (gms)', source: 'fixed', fixedValue: '495' }] })
  const Counter = (await import('../src/models/Counter.js')).default
  await Counter.deleteOne({ _id: 'migration:fabric-fields-per-category-v1' })

  const PlatformTemplate = (await import('../src/models/PlatformTemplate.js')).default
  assert.ok((await PlatformTemplate.applyFabricDefaults()) >= 1)
  const after = (await agent.get(`/api/templates/${t.id}`)).body.template.columns
  const c = (h) => after.find((x) => x.header === h)
  assert.deepEqual([c('HSN ID').source, c('HSN ID').defaultValue, c('HSN ID').fabric], ['category', '5407', true])
  assert.deepEqual([c('Net Weight (gms)').source, c('Net Weight (gms)').defaultValue], ['category', '495'])
  assert.equal(await PlatformTemplate.applyFabricDefaults(), 0) // only once
})

test('older Meesho templates move Transparency, Blouse Length Size and Saree Length Size to "same for every listing" once', async () => {
  const t = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees.xlsx')).body.template
  const once = ['Transparency', 'Blouse Length Size', 'Saree Length Size']
  await agent.patch(`/api/templates/${t.id}`).send({ columns: once.map((header) => ({ header, source: 'category' })) })
  const cat = (await agent.get('/api/saree-categories')).body.categories[0]
  await agent.put(`/api/templates/${t.id}/categories/${cat.id}`).send({ values: { Transparency: 'No', 'Saree Length Size': '6.3' } })

  const PlatformTemplate = (await import('../src/models/PlatformTemplate.js')).default
  assert.equal(await PlatformTemplate.applyOnceDefaults(), 1)
  const after = (await agent.get(`/api/templates/${t.id}`)).body.template.columns.filter((c) => once.includes(c.header))
  assert.deepEqual(after.map((c) => [c.header, c.source, c.fixedValue]), [['Transparency', 'fixed', 'No'], ['Blouse Length Size', 'fixed', ''], ['Saree Length Size', 'fixed', '6.3']])
})

test('colours of one design: saved with their design code, and a repeated SKU names the design and colour', async () => {
  const { a1, t, cat } = await setup()
  const blue = { ...saree(1), group: saree(1).sku, where: 'design 1, colour 1' }
  const red = { ...saree(2, { Color: 'Red' }), group: saree(1).sku, where: 'design 1, colour 2' }
  const same = await agent.post('/api/catalogue-builder/generate-all').send({ templateId: t.id, categoryId: cat.id, accountIds: [a1.id], rows: [blue, { ...red, sku: blue.sku }] })
  assert.equal(same.status, 409)
  assert.equal(same.body.duplicates[0].row, 1)
  assert.match(same.body.duplicates[0].message, /used twice in this catalogue \(also design 1, colour 1\)/)

  const made = await agent.post('/api/catalogue-builder/generate-all').send({ templateId: t.id, categoryId: cat.id, accountIds: [a1.id], rows: [blue, red] })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.deepEqual(made.body.batches[0].rows.map((r) => r.group), [blue.sku, blue.sku])
  // The SKUs are taken now, colour by colour.
  const again = await agent.post('/api/catalogue-builder/check-all').send({ templateId: t.id, categoryId: cat.id, accountIds: [a1.id], rows: [{ ...saree(3), sku: red.sku }] })
  assert.equal(again.body.ok, false)
  assert.match(again.body.duplicates[0].message, /already exists/)
})

test('older templates move the description from the category to "per saree" once', async () => {
  const t = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees.xlsx')).body.template
  assert.equal(t.columns.find((c) => c.header === 'Product Description').source, 'row')
  await agent.patch(`/api/templates/${t.id}`).send({ columns: [{ header: 'Product Description', source: 'category' }] })
  const PlatformTemplate = (await import('../src/models/PlatformTemplate.js')).default
  assert.equal(await PlatformTemplate.applyDescriptionDefaults(), 1)
  const after = (await agent.get(`/api/templates/${t.id}`)).body.template.columns.find((c) => c.header === 'Product Description')
  assert.equal(after.source, 'row')
  assert.equal(await PlatformTemplate.applyDescriptionDefaults(), 0) // only once
})

test('Flipkart files download under the template file name that Flipkart gave', async () => {
  const { marketplaceFileName } = await import('../src/controllers/catalogueBuilder.controller.js')
  assert.equal(marketplaceFileName('Flipkart', 'sari_8f3a1c2b.xlsx', 'NC-3003-Luxaro-Jacquard.xlsx'), 'sari_8f3a1c2b.xlsx')
  // A " (1)" added by the browser on a second download is taken off; Flipkart's own .xls name is kept as it is.
  assert.equal(marketplaceFileName('Flipkart', 'sari_8f3a1c2b (1).xlsx', 'x.xlsx'), 'sari_8f3a1c2b.xlsx')
  assert.equal(marketplaceFileName('Flipkart', 'C_sari_c3496b2f539d4a81_1012-1720FK_REQ8L2FXI3L66 (1).xls', 'x.xlsx'), 'C_sari_c3496b2f539d4a81_1012-1720FK_REQ8L2FXI3L66.xls')
  // Meesho keeps the app's own name.
  assert.equal(marketplaceFileName('Meesho', 'Sarees-10003-MeeshoTemplate.xlsx', 'NC-3001-A-B.xlsx'), 'NC-3001-A-B.xlsx')
})

test('a Flipkart account can keep its own copy of the template (Flipkart puts the seller ID in its name)', async () => {
  const { flipkartTemplate } = await import('./fixtures/flipkartTemplate.js')
  const f1 = (await agent.post('/api/accounts').send(fk)).body.account
  const f2 = (await agent.post('/api/accounts').send({ ...fk, storeName: 'FK Store 2', sellerId: 'FK-2', email: 'fk2@example.com' })).body.account
  // Flipkart's .xls name with .xlsx contents is taken as it is.
  const up = await agent.post('/api/templates').attach('file', await flipkartTemplate(), 'C_sari_aaaa1111_1012-1720FK_REQ1.xls')
  assert.equal(up.status, 201, JSON.stringify(up.body))
  const t = up.body.template
  assert.equal(t.fileName, 'C_sari_aaaa1111_1012-1720FK_REQ1.xls')

  const own = await agent.put(`/api/templates/${t.id}/accounts/${f2.id}/file`).attach('file', await flipkartTemplate(), 'C_sari_bbbb2222_1012-1730FK_REQ2.xls')
  assert.equal(own.status, 200, JSON.stringify(own.body))
  assert.equal(own.body.fileName, 'C_sari_bbbb2222_1012-1730FK_REQ2.xls')
  const files = (await agent.get(`/api/templates/${t.id}/account-files`)).body.files
  assert.deepEqual(files.map((f) => [f.accountId, f.fileName]), [[f2.id, 'C_sari_bbbb2222_1012-1730FK_REQ2.xls']])

  // A Meesho template, or a Meesho account, is refused.
  assert.equal((await agent.put(`/api/templates/${t.id}/accounts/${f1.id}/file`).attach('file', await meeshoTemplate(), 'meesho.xlsx')).status, 400)
  const ms1 = (await agent.post('/api/accounts').send(ms(1))).body.account
  assert.equal((await agent.put(`/api/templates/${t.id}/accounts/${ms1.id}/file`).attach('file', await flipkartTemplate(), 'x.xls')).status, 400)

  // Back to the main file.
  assert.equal((await agent.delete(`/api/templates/${t.id}/accounts/${f2.id}/file`)).status, 200)
  assert.deepEqual((await agent.get(`/api/templates/${t.id}/account-files`)).body.files, [])
})
