// New Catalogue with Meesho and Flipkart accounts together (generate-multi).
// The files must stay exactly what the separate flow (generate-all, one platform at a time) makes, because
// those files are known to upload on Meesho and Flipkart. So every test here makes the same catalogue both
// ways and compares the files part by part (every sheet, style and setting inside the .xlsx).
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import JSZip from 'jszip'
import { startTestApp, stopTestApp, clearDB, owner } from './helpers.js'
import { meeshoTemplate, meeshoOnceValues, accountValues, categoryValues, saree } from './fixtures/meeshoTemplate.js'
import { flipkartTemplate, flipkartAccountValues, flipkartCategoryValues } from './fixtures/flipkartTemplate.js'

let app
let agent
before(async () => { app = await startTestApp() })
after(stopTestApp)
beforeEach(async () => {
  await clearDB()
  agent = request.agent(app)
  await agent.post('/api/auth/setup').send(owner)
})

const account = (marketplace, n) => ({ marketplace, storeName: `${marketplace} Store ${n}`, sellerId: `${marketplace[0]}-${n}`, email: `${marketplace.toLowerCase()}${n}@example.com` })
const binary = (res, cb) => {
  const chunks = []
  res.on('data', (c) => chunks.push(c))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}

// Two Meesho accounts, two Flipkart accounts (the second with its own copy of the template, as Flipkart gives
// each seller a file with its seller ID in the name), both templates, and one category set up for both.
async function setup() {
  // One at a time, as a person adds them (each account gets the next account number).
  const made = []
  for (const a of [account('Meesho', 1), account('Meesho', 2), account('Flipkart', 1), account('Flipkart', 2)]) {
    const res = await agent.post('/api/accounts').send(a)
    assert.equal(res.status, 201, JSON.stringify(res.body))
    made.push(res.body.account)
  }
  const [m1, m2, f1, f2] = made
  const mt = (await agent.post('/api/templates').attach('file', await meeshoTemplate(), 'Sarees-10003-MeeshoTemplate.xlsx')).body.template
  await agent.patch(`/api/templates/${mt.id}`).send({ columns: Object.entries(meeshoOnceValues).map(([header, fixedValue]) => ({ header, fixedValue })) })
  for (const a of [m1, m2]) assert.equal((await agent.put(`/api/templates/${mt.id}/accounts/${a.id}`).send({ values: accountValues })).status, 200)

  const ft = (await agent.post('/api/templates').attach('file', await flipkartTemplate(), 'C_sari_aaaa1111_1012-1720FK_REQ1.xls')).body.template
  const fixed = { Stock: '5', 'Weight (KG)': '0.6', 'Sari Length': '5.5 m', 'Blouse Piece Type': 'Unstitched' }
  assert.equal((await agent.patch(`/api/templates/${ft.id}`).send({ columns: Object.entries(fixed).map(([header, fixedValue]) => ({ header, fixedValue })) })).status, 200)
  assert.equal((await agent.put(`/api/templates/${ft.id}/accounts/${f1.id}`).send({ values: flipkartAccountValues })).status, 200)
  assert.equal((await agent.put(`/api/templates/${ft.id}/accounts/${f2.id}`).send({ values: { ...flipkartAccountValues, Brand: 'Luxaro' } })).status, 200)
  assert.equal((await agent.put(`/api/templates/${ft.id}/accounts/${f2.id}/file`).attach('file', await flipkartTemplate(), 'C_sari_bbbb2222_1012-1730FK_REQ2.xls')).status, 200)

  const cat = (await agent.get('/api/saree-categories')).body.categories.find((c) => c.name === 'Jamdani')
  assert.equal((await agent.put(`/api/templates/${mt.id}/categories/${cat.id}`).send({ values: categoryValues })).status, 200)
  // Purity is per category: Jamdani is a blend.
  assert.equal((await agent.put(`/api/templates/${ft.id}/categories/${cat.id}`).send({ values: { ...flipkartCategoryValues, 'Sari Purity': 'Blend' } })).status, 200)
  return { m1, m2, f1, f2, mt, ft, cat }
}

// The same two sarees (two colours of one design) as each platform's rows: same SKUs and photos, the platform's own price.
const SKUS = ['JAM WEAVE - BLUE 001', 'JAM WEAVE - RED 001']
const photos = (i) => [`https://res.cloudinary.com/demo/image/upload/catalogue-manager/jam${i}a.jpg`, `https://res.cloudinary.com/demo/image/upload/catalogue-manager/jam${i}b.jpg`]
const meeshoRows = () => SKUS.map((sku, i) => ({ ...saree(i + 1, { Color: ['Blue', 'Red'][i], 'Product Description': `${['Blue', 'Red'][i]} jamdani saree.` }), sku, images: photos(i), group: SKUS[0], where: `design 1, colour ${i + 1}` }))
const flipkartRows = () => SKUS.map((sku, i) => ({ sku, productName: '', price: 949, mrp: 2499, images: photos(i), extra: { Color: ['Blue', 'Red'][i], Description: `${['Blue', 'Red'][i]} jamdani saree.` }, group: SKUS[0], where: `design 1, colour ${i + 1}` }))

async function filesOf(batches) {
  const out = {}
  for (const b of batches) {
    const res = await agent.get(`/api/catalogue-builder/batches/${b.id}/file`).buffer(true).parse(binary)
    assert.equal(res.status, 200)
    const zip = await JSZip.loadAsync(res.body)
    const parts = {}
    for (const name of Object.keys(zip.files).sort()) if (!zip.files[name].dir) parts[name] = await zip.files[name].async('string')
    out[b.account.id] = { parts, downloadName: b.downloadName, marketplace: b.marketplace, rows: b.rows, disposition: res.headers['content-disposition'] }
  }
  return out
}

async function removeAll(batches) {
  for (const b of batches) assert.equal((await agent.delete(`/api/catalogue-builder/batches/${b.id}`)).status, 200)
}

test('Meesho and Flipkart together make exactly the files the separate flow makes, for every account', async () => {
  const { m1, m2, f1, f2, mt, ft, cat } = await setup()

  // Today's flow: Meesho first, then Flipkart, one platform at a time.
  const sepM = await agent.post('/api/catalogue-builder/generate-all').send({ templateId: mt.id, categoryId: cat.id, accountIds: [m1.id, m2.id], rows: meeshoRows() })
  assert.equal(sepM.status, 201, JSON.stringify(sepM.body))
  const sepF = await agent.post('/api/catalogue-builder/generate-all').send({ templateId: ft.id, categoryId: cat.id, accountIds: [f1.id, f2.id], rows: flipkartRows(), sameSaree: SKUS })
  assert.equal(sepF.status, 201, JSON.stringify(sepF.body))
  const separate = await filesOf([...sepM.body.batches, ...sepF.body.batches])
  // Deleting them (as if not uploaded) frees the SKUs and photos for the second run.
  await removeAll([...sepM.body.batches, ...sepF.body.batches])

  // The merged form: one Save for all four accounts.
  const body = { categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id, m2.id], rows: meeshoRows() }, { templateId: ft.id, accountIds: [f1.id, f2.id], rows: flipkartRows() }] }
  const check = await agent.post('/api/catalogue-builder/check-multi').send(body)
  assert.equal(check.body.ok, true, JSON.stringify(check.body))
  const multi = await agent.post('/api/catalogue-builder/generate-multi').send(body)
  assert.equal(multi.status, 201, JSON.stringify(multi.body))
  assert.deepEqual(multi.body.batches.map((b) => [b.marketplace, b.account.id]), [['Meesho', m1.id], ['Meesho', m2.id], ['Flipkart', f1.id], ['Flipkart', f2.id]])
  const merged = await filesOf(multi.body.batches)

  for (const a of [m1, m2, f1, f2]) {
    const was = separate[a.id]
    const now = merged[a.id]
    assert.ok(was && now, `a file for ${a.storeName}`)
    assert.deepEqual(Object.keys(now.parts), Object.keys(was.parts), `${a.storeName}: same parts in the .xlsx`)
    for (const part of Object.keys(was.parts)) assert.equal(now.parts[part], was.parts[part], `${a.storeName}: ${part} is identical`)
    // Only the catalogue number (NC-…) in a Meesho file's name is new; everything else is the same.
    const code = (s) => s.replace(/NC-\d+/g, 'NC-#')
    assert.equal(code(now.downloadName), code(was.downloadName), `${a.storeName}: same download name`)
    assert.equal(code(now.disposition), code(was.disposition), `${a.storeName}: downloads under the same name`)
    assert.deepEqual(now.rows, was.rows, `${a.storeName}: same rows saved`)
  }

  // Flipkart files still download under each account's own template name; Meesho keeps the app's name.
  assert.equal(merged[f1.id].downloadName, 'C_sari_aaaa1111_1012-1720FK_REQ1.xls')
  assert.equal(merged[f2.id].downloadName, 'C_sari_bbbb2222_1012-1730FK_REQ2.xls')
  assert.match(merged[m1.id].downloadName, /^NC-\d+-Meesho-Store-1-Jamdani\.xlsx$/)
  // Each Flipkart file has its own account's Brand, and the category's purity.
  const sheetOf = (id) => Object.entries(merged[id].parts).find(([n, x]) => n.startsWith('xl/worksheets/') && x.includes('JAM WEAVE - BLUE 001'))[1]
  assert.ok(sheetOf(f1.id).includes('>Trendsphere<'))
  assert.ok(sheetOf(f2.id).includes('>Luxaro<'))
  assert.ok(sheetOf(f2.id).includes('>Blend<'))

  // All four come down in one zip, each Flipkart file in its own folder under its template name.
  const zip = await agent.get(`/api/catalogue-builder/batches/zip?ids=${multi.body.batches.map((b) => b.id).join(',')}`).buffer(true).parse(binary)
  assert.equal(zip.status, 200)
  const names = Object.keys((await JSZip.loadAsync(zip.body)).files).filter((n) => !n.endsWith('/'))
  assert.equal(names.length, 4)
  assert.equal(names.filter((n) => n.endsWith('C_sari_aaaa1111_1012-1720FK_REQ1.xls')).length, 1)
  assert.equal(names.filter((n) => n.endsWith('C_sari_bbbb2222_1012-1730FK_REQ2.xls')).length, 1)

  // Afterwards the SKUs exist on both platforms: neither can make them again.
  const again = await agent.post('/api/catalogue-builder/check-multi').send(body)
  assert.equal(again.body.ok, false)
  assert.deepEqual([...new Set(again.body.duplicates.map((d) => d.marketplace))].sort(), ['Flipkart', 'Meesho'])
})

test('a problem on either platform blocks everything, and says which platform it is on', async () => {
  const { m1, f1, f2, mt, ft, cat } = await setup()
  const groups = (fRows) => [{ templateId: mt.id, accountIds: [m1.id], rows: meeshoRows() }, { templateId: ft.id, accountIds: [f1.id, f2.id], rows: fRows }]

  // A Flipkart price in paise (Flipkart takes whole rupees) blocks the Meesho file too.
  const bad = flipkartRows().map((r, i) => (i === 1 ? { ...r, price: 949.5 } : r))
  let res = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: groups(bad) })
  assert.equal(res.status, 409)
  assert.ok(res.body.problems.some((p) => p.row === 1 && p.marketplace === 'Flipkart' && p.message.startsWith('Flipkart: ')), JSON.stringify(res.body.problems))
  assert.equal((await agent.get('/api/catalogue-builder/batches')).body.batches.length, 0)

  // A missing account detail names the account, not the platform.
  await agent.put(`/api/templates/${ft.id}/accounts/${f2.id}`).send({ values: { Brand: '' } })
  res = await agent.post('/api/catalogue-builder/check-multi').send({ categoryId: cat.id, groups: groups(flipkartRows()) })
  assert.ok(res.body.problems.some((p) => p.message.startsWith('Flipkart Store 2: Brand')), JSON.stringify(res.body.problems))
  await agent.put(`/api/templates/${ft.id}/accounts/${f2.id}`).send({ values: { ...flipkartAccountValues, Brand: 'Luxaro' } })

  // The same SKU twice in the list is one clash, reported once (not once per platform).
  const twice = (rows) => rows.map((r) => ({ ...r, sku: SKUS[0] }))
  res = await agent.post('/api/catalogue-builder/check-multi').send({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id], rows: twice(meeshoRows()) }, { templateId: ft.id, accountIds: [f1.id], rows: twice(flipkartRows()) }] })
  assert.equal(res.body.duplicates.filter((d) => d.kind === 'sku').length, 1)

  // A SKU already imported on a ticked account blocks both platforms, reported once; confirming doesn't help.
  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  await AccountCatalogue.create({ account: f1.id, marketplace: 'Flipkart', sellerSku: SKUS[1], source: 'imported' })
  res = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: groups(flipkartRows()), sameSaree: SKUS })
  assert.equal(res.status, 409)
  assert.deepEqual(res.body.duplicates.filter((d) => d.kind === 'sku').map((d) => [d.row, d.confirm]), [[1, false]])
  assert.equal((await agent.get('/api/catalogue-builder/batches')).body.batches.length, 0)
})

test('the request must have one template per platform, and the same sarees for each', async () => {
  const { m1, m2, f1, mt, ft, cat } = await setup()
  // Two Meesho groups.
  assert.equal((await agent.post('/api/catalogue-builder/check-multi').send({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id], rows: meeshoRows() }, { templateId: mt.id, accountIds: [m2.id], rows: meeshoRows() }] })).status, 400)
  // A different number of sarees per platform.
  assert.equal((await agent.post('/api/catalogue-builder/check-multi').send({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id], rows: meeshoRows() }, { templateId: ft.id, accountIds: [f1.id], rows: flipkartRows().slice(0, 1) }] })).status, 400)
  // A Flipkart account in the Meesho group.
  assert.equal((await agent.post('/api/catalogue-builder/check-multi').send({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id, f1.id], rows: meeshoRows() }] })).status, 400)
  // One platform alone works like before.
  const one = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: [{ templateId: ft.id, accountIds: [f1.id], rows: flipkartRows() }] })
  assert.equal(one.status, 201, JSON.stringify(one.body))
  assert.equal(one.body.batches.length, 1)
})

test('a file Flipkart refused can be remade for that account alone, with its new template, without typing again', async () => {
  const { m1, f1, f2, mt, ft, cat } = await setup()
  const made = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id], rows: meeshoRows() }, { templateId: ft.id, accountIds: [f1.id, f2.id], rows: flipkartRows() }] })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const before = await filesOf(made.body.batches)
  const fb = made.body.batches.find((b) => b.account.id === f1.id)

  // Flipkart says "Feed is already present": a new template is downloaded and uploaded for this account.
  assert.equal((await agent.put(`/api/templates/${ft.id}/accounts/${f1.id}/file`).attach('file', await flipkartTemplate(), 'C_sari_cccc3333_1213-0900FK_REQ9.xls')).status, 200)
  const res = await agent.post(`/api/catalogue-builder/batches/${fb.id}/remake`)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.batch.batchCode, fb.batchCode)
  assert.equal(res.body.batch.downloadName, 'C_sari_cccc3333_1213-0900FK_REQ9.xls')

  const after = await filesOf((await agent.get('/api/catalogue-builder/batches')).body.batches)
  // Same sarees and cells in the remade file; the other accounts' catalogues are untouched.
  assert.deepEqual(after[f1.id].parts, before[f1.id].parts)
  assert.deepEqual(after[f1.id].rows, before[f1.id].rows)
  assert.match(after[f1.id].disposition, /C_sari_cccc3333_1213-0900FK_REQ9\.xls/)
  for (const id of [m1.id, f2.id]) assert.deepEqual(after[id], before[id])
  assert.equal(Object.keys(after).length, 3)

  // A detail missing now (e.g. the Brand was cleared) stops the remake and says why; the old file stays.
  await agent.put(`/api/templates/${ft.id}/accounts/${f1.id}`).send({ values: { Brand: '' } })
  const blocked = await agent.post(`/api/catalogue-builder/batches/${fb.id}/remake`)
  assert.equal(blocked.status, 409)
  assert.match(blocked.body.error.message, /Brand/)
})

test('Flipkart Group ID: listings of one design that repeat a colour are split so no group has a colour twice', async () => {
  const { variantGroups } = await import('../src/services/catalogueBuilder.service.js')
  const r = (sku, Color, group = 'DOT - MAROON 002') => ({ sku, extra: { Color }, group })
  // As Flipkart refused it: 4 photo listings of each colour, all in one group.
  const rows = ['MAROON', 'BLACK'].flatMap((c) => ['002', '003', '004'].map((n) => r(`DOT - ${c} ${n}`, c[0] + c.slice(1).toLowerCase())))
  assert.deepEqual(variantGroups(rows).map((x) => x.group), [
    'DOT - MAROON 002', 'DOT - MAROON 003', 'DOT - MAROON 004',
    'DOT - MAROON 002', 'DOT - MAROON 003', 'DOT - MAROON 004',
  ])
  // A colour with an extra listing that no other colour has: that listing stands alone, with no Group ID.
  assert.deepEqual(variantGroups([r('A1', 'Red'), r('A2', 'Red'), r('B1', 'Blue')]).map((x) => x.group), ['A1', '', 'A1'])
  // Groups whose colours all differ, and rows without a group, are left exactly as they were.
  const fine = [r('A1', 'Red', 'A1'), r('B1', 'Blue', 'A1'), r('C1', 'Red', '')]
  assert.deepEqual(variantGroups(fine), fine)
})

test('Meesho refuses "navy" (a brand name): its file gets "dark blue" instead, Flipkart\'s keeps the text; the list can be changed', async () => {
  const { m1, f1, mt, ft, cat } = await setup()
  const text = 'Maroon saree with a navy blue blouse piece. Navy border.'
  const mRows = meeshoRows().map((x) => ({ ...x, productName: 'Navy Kolam Saree', extra: { ...x.extra, 'Product Description': text } }))
  const fRows = flipkartRows().map((x) => ({ ...x, extra: { ...x.extra, Description: text } }))
  const body = { categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id], rows: mRows }, { templateId: ft.id, accountIds: [f1.id], rows: fRows }] }
  assert.equal((await agent.post('/api/catalogue-builder/check-multi').send(body)).body.ok, true)
  const made = await agent.post('/api/catalogue-builder/generate-multi').send(body)
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const files = await filesOf(made.body.batches)
  const sheetText = (id) => Object.entries(files[id].parts).filter(([n]) => n.startsWith('xl/worksheets/')).map(([, x]) => x).join('')
  assert.ok(sheetText(m1.id).includes('Deep red saree with a dark blue blouse piece. Dark blue border.'))
  assert.ok(sheetText(m1.id).includes('Dark blue Kolam Saree'))
  assert.ok(!/navy/i.test(sheetText(m1.id)))
  assert.equal(files[f1.id].rows[0].extra.Description, text) // Flipkart's sarees are untouched
  // The saved sarees keep what was typed.
  assert.equal(files[m1.id].rows[0].extra['Product Description'], text)

  // The list is in Settings: starts with the defaults, and can be changed.
  const { replaceWords } = await import('../src/services/catalogueBuilder.service.js')
  assert.deepEqual((await agent.get('/api/settings/meesho-words')).body.words.map((w) => w.word), ['navy blue', 'navy', 'maroon', 'an', 'desi', 'real', 'chocolate brown', 'chocolate', 'honey', 'care', 'next to', 'next', 'aqua blue', 'aqua', 'elegant accessories'])
  // "Care(Warning) detected in PRODUCT DESCRIPTION" made every row INVALID.
  assert.equal(replaceWords('Care: cold water wash only.', (await agent.get('/api/settings/meesho-words')).body.words), 'Washing: cold water wash only.')
  // "next(Warning) detected in PRODUCT DESCRIPTION" did too. NEXT is a brand.
  assert.equal(replaceWords('Get ready for your next party. Next to the border.', (await agent.get('/api/settings/meesho-words')).body.words), 'Get ready for your upcoming party. Beside the border.')
  // "Aqua(Warning) detected in PRODUCT NAME": also flagged in the description.
  assert.equal(replaceWords('Aqua Blue Saree. This aqua blue saree', (await agent.get('/api/settings/meesho-words')).body.words), 'Rama Saree. This rama saree')
  // As on Meesho's QC report: "maroon" and "an" also made the rows INVALID.
  const real = 'This maroon saree comes with an unstitched navy blue blouse piece. Banarasi weave.'
  assert.equal(replaceWords(real, (await agent.get('/api/settings/meesho-words')).body.words), 'This deep red saree comes with one unstitched dark blue blouse piece. Banarasi weave.')
  assert.equal(replaceWords('Maroon Kolam Saree', (await agent.get('/api/settings/meesho-words')).body.words), 'Deep red Kolam Saree')
  const saved = await agent.put('/api/settings/meesho-words').send({ words: [{ word: 'Kolam', instead: 'rangoli' }] })
  assert.equal(saved.status, 200, JSON.stringify(saved.body))
  assert.equal((await agent.put('/api/settings/meesho-words').send({ words: [{ word: '', instead: 'x' }] })).status, 400)
  assert.equal(replaceWords('Kolam design, kolamwork', saved.body.words), 'Rangoli design, kolamwork')
})

test('titles of listings that sell well are kept for Best seller style', async () => {
  const url = '/api/settings/best-seller-titles'
  assert.deepEqual((await agent.get(url)).body.titles, [])
  const saved = await agent.put(url).send({ titles: [' Soft Silk Saree with Zari Border ', 'Soft Silk Saree with Zari Border'] })
  assert.deepEqual(saved.body.titles, ['Soft Silk Saree with Zari Border'])
  assert.deepEqual((await agent.get(url)).body.titles, saved.body.titles)
  assert.equal((await agent.put(url).send({ titles: [''] })).status, 400)
})

test('a word added to the defaults later ("care") joins a list saved before, once', async () => {
  const { default: AppSetting } = await import('../src/models/AppSetting.js')
  // A list saved by an older version of the app (no record of later words).
  await AppSetting.create({ _id: 'meeshoWords', data: { words: [{ word: 'navy', instead: 'dark blue' }] } })
  assert.deepEqual((await agent.get('/api/settings/meesho-words')).body.words.map((w) => w.word), ['navy', 'care', 'next to', 'next', 'aqua blue', 'aqua', 'elegant accessories'])
  // Deleted by the seller afterwards: it stays deleted.
  await agent.put('/api/settings/meesho-words').send({ words: [{ word: 'navy', instead: 'dark blue' }] })
  assert.deepEqual((await agent.get('/api/settings/meesho-words')).body.words.map((w) => w.word), ['navy'])
  // A list saved when only "care" had been added gets the newer words, and a deleted "care" does not come back.
  await AppSetting.updateOne({ _id: 'meeshoWords' }, { $set: { 'data.added': ['care'] } })
  assert.deepEqual((await agent.get('/api/settings/meesho-words')).body.words.map((w) => w.word), ['navy', 'next to', 'next', 'aqua blue', 'aqua', 'elegant accessories'])
  // A list that got "aqua" first gets "aqua blue" too, and the longer one wins: "Rama", not "Rama Blue".
  await AppSetting.updateOne({ _id: 'meeshoWords' }, { $set: { 'data.words': [{ word: 'aqua', instead: 'rama' }], 'data.added': ['care', 'next to', 'next', 'aqua'] } })
  const { words } = (await agent.get('/api/settings/meesho-words')).body
  assert.deepEqual(words.map((w) => w.word), ['aqua', 'aqua blue', 'elegant accessories'])
  const { replaceWords } = await import('../src/services/catalogueBuilder.service.js')
  assert.equal(replaceWords('Aqua Blue Saree in aqua', words), 'Rama Saree in rama')
})

test('copies and other brands\' names are refused on both platforms', async () => {
  const { m1, f1, mt, ft, cat } = await setup()
  const withText = (rows, key, t) => rows.map((x) => ({ ...x, extra: { ...x.extra, [key]: t } }))
  const check = async (t) => (await agent.post('/api/catalogue-builder/check-multi').send({ categoryId: cat.id, groups: [
    { templateId: mt.id, accountIds: [m1.id], rows: withText(meeshoRows(), 'Product Description', t) },
    { templateId: ft.id, accountIds: [f1.id], rows: withText(flipkartRows(), 'Description', t) },
  ] })).body
  for (const [t, word] of [['Sabyasachi inspired by bridal saree', 'Sabyasachi'], ['Replica of a designer saree', 'replica'], ['A FIRST COPY saree', 'first copy']]) {
    const res = await check(t)
    assert.equal(res.ok, false, t)
    assert.ok(res.problems.some((p) => p.message.startsWith('Meesho') && p.message.toLowerCase().includes(word.toLowerCase())), JSON.stringify(res.problems))
  }
  // Flipkart's real file has a Description column (the test template has none): the same check runs there.
  const { checkRows } = await import('../src/services/catalogueBuilder.service.js')
  const fk = { marketplace: 'Flipkart', columns: [{ header: 'Description', source: 'row', options: [], required: false }] }
  const fkProblems = checkRows(fk, {}, [{ sku: 'X1', extra: { Description: 'Manish Malhotra style lookalike saree' } }])
  assert.deepEqual(fkProblems.map((p) => [p.field, p.blockedWord]), [['Description', true], ['Description', true]])
  assert.ok(fkProblems[0].message.includes('Manish Malhotra') && fkProblems[1].message.includes('lookalike'), JSON.stringify(fkProblems))
  // Whole words only: "copyright" and "fakeer" are not "copy of" / "fake".
  assert.equal((await check('Soft silk saree with zari border, fakeer motif.')).ok, true)
})

test('contact details and links in a name or description are refused before any file is made', async () => {
  const { m1, mt, cat } = await setup()
  const withText = (t) => meeshoRows().map((x) => ({ ...x, extra: { ...x.extra, 'Product Description': t } }))
  const check = async (t) => (await agent.post('/api/catalogue-builder/check-multi').send({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id], rows: withText(t) }] })).body
  for (const [t, what] of [['Order on WhatsApp 98765 43210', 'phone number'], ['See www.luxaro.in for more', 'web link'], ['Mail sales@luxaro.in', 'email address']]) {
    const res = await check(t)
    assert.equal(res.ok, false, t)
    assert.ok(res.problems.some((p) => p.message.includes(what)), JSON.stringify(res.problems))
  }
  // Ordinary text with numbers (sizes, years) is fine.
  assert.equal((await check('5.5 m saree with a 0.8 m blouse piece, made in 2026.')).ok, true)
})

test('photo listings (the same colour again) go to Flipkart only; Meesho gets the first listing of each colour', async () => {
  const { m1, f1, mt, ft, cat } = await setup()
  const { listingsFor } = await import('../src/services/catalogueBuilder.service.js')
  // Blue 001, its photo listing Blue 002 (same colour, other photo first), and Red 001: one design.
  const extra = (rows) => [...rows, { ...rows[0], sku: 'JAM WEAVE - BLUE 002', images: [...rows[0].images].reverse(), where: 'design 1, colour 3' }]
  const mRows = extra(meeshoRows())
  const fRows = extra(flipkartRows())
  assert.deepEqual(listingsFor('Meesho', mRows).map((r) => r.sku), [SKUS[0], SKUS[1]])
  assert.equal(listingsFor('Flipkart', fRows).length, 3)
  // A saree on its own (no design code) is always kept.
  assert.equal(listingsFor('Meesho', [{ sku: 'A', group: '', extra: { Color: 'Red' } }, { sku: 'B', group: '', extra: { Color: 'Red' } }]).length, 2)

  const made = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id], rows: mRows }, { templateId: ft.id, accountIds: [f1.id], rows: fRows }] })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const by = Object.fromEntries(made.body.batches.map((b) => [b.marketplace, b]))
  assert.deepEqual(by.Meesho.rows.map((r) => r.sku), [SKUS[0], SKUS[1]])
  assert.deepEqual(by.Flipkart.rows.map((r) => r.sku), [SKUS[0], SKUS[1], 'JAM WEAVE - BLUE 002'])
  const files = await filesOf(made.body.batches)
  const sheets = (id) => Object.entries(files[id].parts).filter(([n]) => n.startsWith('xl/worksheets/')).map(([, x]) => x).join('')
  assert.ok(!sheets(m1.id).includes('JAM WEAVE - BLUE 002'))
  assert.ok(sheets(f1.id).includes('JAM WEAVE - BLUE 002'))

  // A Meesho catalogue made before this still holds its photo listing: Remake takes it out and frees that SKU there.
  const CatalogueBatch = (await import('../src/models/CatalogueBatch.js')).default
  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  const old = await CatalogueBatch.findById(by.Meesho.id)
  old.rows.push({ ...old.rows[0].toObject(), sku: 'JAM WEAVE - BLUE 002', skuKey: 'JAM WEAVE - BLUE 002' })
  await old.save()
  await AccountCatalogue.create({ account: m1.id, marketplace: 'Meesho', sellerSku: 'JAM WEAVE - BLUE 002', sellerSkuKey: 'JAM WEAVE - BLUE 002', source: 'app', status: 'Pending' })
  // Remake never drops them unasked: it says to switch photo listings on for the account.
  const refused = await agent.post(`/api/catalogue-builder/batches/${by.Meesho.id}/remake`)
  assert.equal(refused.status, 409)
  assert.equal(refused.body.error.code, 'PHOTO_LISTINGS')
  assert.equal((await CatalogueBatch.findById(by.Meesho.id)).rows.length, 3)
  const re = await agent.post(`/api/catalogue-builder/batches/${by.Meesho.id}/remake`).send({ dropPhotoListings: true })
  assert.equal(re.status, 200, JSON.stringify(re.body))
  assert.deepEqual(re.body.batch.rows.map((r) => r.sku), [SKUS[0], SKUS[1]])
  assert.equal(await AccountCatalogue.countDocuments({ account: m1.id, sellerSkuKey: 'JAM WEAVE - BLUE 002' }), 0)
  assert.equal(await AccountCatalogue.countDocuments({ account: f1.id, sellerSkuKey: 'JAM WEAVE - BLUE 002' }), 1)
})

test('a Meesho account with photo listings switched on gets them in its file; the others keep the first listing only', async () => {
  const { m1, m2, mt, cat } = await setup()
  assert.equal(m1.meeshoPhotoListings, false) // off unless switched on
  const on = await agent.patch(`/api/accounts/${m1.id}`).send({ meeshoPhotoListings: true })
  assert.equal(on.status, 200, JSON.stringify(on.body))
  assert.equal(on.body.account.meeshoPhotoListings, true)

  // Maroon 001 (photos 1-2-3), Maroon 002 (photo 2 first), Maroon 003 (photo 3 first): the order the screen makes.
  const base = meeshoRows()[0]
  const p = [...base.images, base.images[0].replace(/\.(\w+)$/, '-3.$1')]
  const rows = [
    { ...base, sku: 'KOLAM - MAROON 001', productName: 'Maroon Kolam Saree', images: [...p] },
    { ...base, sku: 'KOLAM - MAROON 002', productName: 'Maroon Kolam Saree', images: [p[1], p[0], p[2]] },
    { ...base, sku: 'KOLAM - MAROON 003', productName: 'Maroon Kolam Saree', images: [p[2], p[0], p[1]] },
  ].map((r, i) => ({ ...r, group: 'KOLAM', where: `design 1, colour ${i + 1}` }))
  const made = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id, m2.id], rows }] })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const by = Object.fromEntries(made.body.batches.map((b) => [b.account.id, b]))
  assert.deepEqual(by[m1.id].rows.map((r) => r.sku), rows.map((r) => r.sku))
  assert.deepEqual(by[m2.id].rows.map((r) => r.sku), ['KOLAM - MAROON 001'])
  const files = await filesOf(made.body.batches)
  const sheet = Object.entries(files[m1.id].parts).filter(([n]) => n.startsWith('xl/worksheets/')).map(([, x]) => x).join('')
  for (const r of rows) assert.ok(sheet.includes(r.sku), r.sku)
  // Each has its own photo first, and the word fixes still apply.
  assert.ok(sheet.includes('Deep red Kolam Saree') && !/maroon/i.test(sheet.replace(/KOLAM - MAROON 00\d/g, '')))
  assert.deepEqual(files[m1.id].rows.map((r) => r.images[0]), [p[0], p[1], p[2]])

  // Remake keeps them while the switch is on.
  const re = await agent.post(`/api/catalogue-builder/batches/${by[m1.id].id}/remake`)
  assert.equal(re.status, 200, JSON.stringify(re.body))
  assert.equal(re.body.batch.rows.length, 3)
})

test('a Flipkart template file already used blocks the next catalogue for that account until a fresh one is added', async () => {
  const { f1, f2, ft, cat } = await setup()
  const first = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: [{ templateId: ft.id, accountIds: [f1.id, f2.id], rows: flipkartRows() }] })
  assert.equal(first.status, 201, JSON.stringify(first.body))
  // New sarees, same template files: Flipkart would answer "Feed is already present".
  const next = flipkartRows().map((r, i) => ({ ...r, sku: `NEW DESIGN - ${['BLUE', 'RED'][i]} 001`, group: 'NEW DESIGN', images: r.images.map((u) => u.replace('.jpg', '-new.jpg')) }))
  const body = { categoryId: cat.id, groups: [{ templateId: ft.id, accountIds: [f1.id, f2.id], rows: next }] }
  const blocked = await agent.post('/api/catalogue-builder/generate-multi').send(body)
  assert.equal(blocked.status, 409, JSON.stringify(blocked.body))
  assert.deepEqual(blocked.body.accountProblems.map((p) => p.accountId).sort(), [f1.id, f2.id].sort())
  assert.match(blocked.body.accountProblems.find((p) => p.accountId === f2.id).message, /\(C_sari_bbbb2222_1012-1730FK_REQ2\.xlsx?\) was already used for NC-\d+/)
  assert.equal((await agent.post('/api/catalogue-builder/check-multi').send(body)).body.ok, false)

  // A fresh download for each account (a new name from Flipkart) clears it.
  for (const [a, name] of [[f1, 'C_sari_aaaa1111_1212-0900FK_REQ1.xls'], [f2, 'C_sari_bbbb2222_1212-0905FK_REQ2.xls']]) {
    assert.equal((await agent.put(`/api/templates/${ft.id}/accounts/${a.id}/file`).attach('file', await flipkartTemplate(), name)).status, 200)
  }
  const ok = await agent.post('/api/catalogue-builder/generate-multi').send(body)
  assert.equal(ok.status, 201, JSON.stringify(ok.body))
  assert.deepEqual(ok.body.batches.map((b) => b.downloadName).sort(), ['C_sari_aaaa1111_1212-0900FK_REQ1.xls', 'C_sari_bbbb2222_1212-0905FK_REQ2.xls'])
  // The Meesho box refuses a Flipkart file before changing anything.
  const wrong = await agent.post('/api/templates?marketplace=Meesho').attach('file', await flipkartTemplate(), 'C_sari_x.xls')
  assert.equal(wrong.status, 400)
  assert.match(wrong.body.error.message, /not a Meesho one/)
})

test('Remake with Meesho\'s newer template leaves the Return Discount empty without asking', async () => {
  const { m1, mt, cat } = await setup()
  const made = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id], rows: meeshoRows() }] })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const id = made.body.batches[0].id
  // Meesho's new file (Return Discount instead of Returns Price) replaces the template; settings are kept.
  const up = await agent.post('/api/templates?marketplace=Meesho').attach('file', await meeshoTemplate({ returnDiscount: true }), 'Sarees-10003-MeeshoTemplate.xlsx')
  assert.equal(up.status, 200, JSON.stringify(up.body))
  const re = await agent.post(`/api/catalogue-builder/batches/${id}/remake`)
  assert.equal(re.status, 200, JSON.stringify(re.body))
  const files = await filesOf([re.body.batch])
  const sheet = Object.entries(files[m1.id].parts).filter(([n]) => n.startsWith('xl/worksheets/')).map(([, x]) => x).join('')
  // The cell stays (for its style) but holds nothing: no value, no formula.
  assert.doesNotMatch(sheet, /<c r="G5"[^>]*[^/]>/)
})

test('sarees already live can be marked: Remake leaves them out and their SKUs stay taken on the account', async () => {
  const { m1, mt, cat } = await setup()
  await agent.patch(`/api/accounts/${m1.id}`).send({ meeshoPhotoListings: true })
  const base = meeshoRows()[0]
  const p = [...base.images, base.images[0].replace(/\.(\w+)$/, '-3.$1')]
  const orders = [[0, 1, 2], [1, 0, 2], [2, 0, 1]]
  const rows = ['001', '002', '003'].map((n, i) => ({ ...base, sku: `KOLAM - BLUE ${n}`, images: orders[i].map((k) => p[k]), group: 'KOLAM', where: `design 1, colour ${i + 1}` }))
  const made = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: [{ templateId: mt.id, accountIds: [m1.id], rows }] })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const id = made.body.batches[0].id

  assert.equal((await agent.post(`/api/catalogue-builder/batches/${id}/live`).send({ skus: ['NOPE 1'] })).status, 400)
  const marked = await agent.post(`/api/catalogue-builder/batches/${id}/live`).send({ skus: ['kolam - blue 002'] })
  assert.equal(marked.status, 200, JSON.stringify(marked.body))
  assert.deepEqual(marked.body.batch.rows.map((r) => r.live), [false, true, false])

  const re = await agent.post(`/api/catalogue-builder/batches/${id}/remake`)
  assert.equal(re.status, 200, JSON.stringify(re.body))
  assert.equal(re.body.batch.rows.length, 3) // the catalogue still lists all three …
  const files = await filesOf([re.body.batch])
  const sheet = Object.entries(files[m1.id].parts).filter(([n]) => n.startsWith('xl/worksheets/')).map(([, x]) => x).join('')
  assert.ok(sheet.includes('KOLAM - BLUE 001') && sheet.includes('KOLAM - BLUE 003'))
  assert.ok(!sheet.includes('KOLAM - BLUE 002')) // … but the file leaves the live one out

  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  assert.equal((await AccountCatalogue.findOne({ account: m1.id, sellerSkuKey: 'KOLAM - BLUE 002' })).status, 'Uploaded')
  // Deleting the catalogue keeps the live SKU on the account, so it can't be listed there again.
  assert.equal((await agent.delete(`/api/catalogue-builder/batches/${id}`)).status, 200)
  assert.deepEqual((await AccountCatalogue.find({ account: m1.id, sellerSkuKey: /^KOLAM/ })).map((x) => x.sellerSkuKey), ['KOLAM - BLUE 002'])
})

test('a photo listing whose main photo only looks close to another is a warning: leave it out or save anyway', async () => {
  const { f1, ft, cat } = await setup()
  const PhotoFingerprint = (await import('../src/models/PhotoFingerprint.js')).default
  const url = (n) => `https://res.cloudinary.com/demo/image/upload/catalogue-manager/mustard-${n}.jpg`
  const flat = { colour: '80'.repeat(48), tones: '80'.repeat(93) }
  await PhotoFingerprint.insertMany([
    { url: url('front'), phash: '0000000000000000', ...flat },
    { url: url('pallu'), phash: 'ffffffff00000000', ...flat }, // a different view: 32 of 64 bits apart
    { url: url('front2'), phash: 'ffff000000000000', ...flat }, // a near shot of the front: 16 bits apart
  ])
  const base = flipkartRows()[0]
  const sku = (n) => `DOT SQUARE - BLUE 00${n}`
  const rows = [['front', 'pallu', 'front2'], ['pallu', 'front', 'front2'], ['front2', 'front', 'pallu']].map((o, i) => ({
    ...base, sku: sku(i + 1), images: o.map(url), extra: { ...base.extra, Color: 'Blue' }, group: 'DOT SQUARE', where: `design 1, colour ${i + 1}`,
  }))
  const body = { categoryId: cat.id, groups: [{ templateId: ft.id, accountIds: [f1.id], rows }] }
  const warned = await agent.post('/api/catalogue-builder/generate-multi').send(body)
  assert.equal(warned.status, 409, JSON.stringify(warned.body))
  assert.equal(warned.body.error.code, 'LOOKALIKE', JSON.stringify(warned.body))
  assert.deepEqual(warned.body.warnings.map((w) => [w.row, w.sku, w.like]), [[2, sku(3), sku(1)]])
  assert.match(warned.body.warnings[0].message, /Flipkart may refuse it as the same product, which fails its whole colour group/)

  const made = await agent.post('/api/catalogue-builder/generate-multi').send({ ...body, acceptWarnings: true })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const id = made.body.batches[0].id

  // Remake warns too; "leave it out" takes that saree out of the catalogue and frees its SKU.
  const fresh = await agent.put(`/api/templates/${ft.id}/accounts/${f1.id}/file`).attach('file', await flipkartTemplate(), 'C_sari_aaaa1111_1312-1148FK_REQ9.xls')
  assert.equal(fresh.status, 200)
  const again = await agent.post(`/api/catalogue-builder/batches/${id}/remake`)
  assert.equal(again.status, 409)
  assert.equal(again.body.error.code, 'LOOKALIKE')
  const left = await agent.post(`/api/catalogue-builder/batches/${id}/remake`).send({ leaveOut: [sku(3)] })
  assert.equal(left.status, 200, JSON.stringify(left.body))
  assert.deepEqual(left.body.batch.rows.map((r) => r.sku), [sku(1), sku(2)])
  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  assert.equal(await AccountCatalogue.countDocuments({ account: f1.id, sellerSkuKey: sku(3) }), 0)
})

test('a saree can be left out of a catalogue without remaking; its SKU is freed', async () => {
  const { f1, ft, cat } = await setup()
  const made = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: [{ templateId: ft.id, accountIds: [f1.id], rows: flipkartRows() }] })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const id = made.body.batches[0].id
  assert.equal((await agent.post(`/api/catalogue-builder/batches/${id}/leave-out`).send({ skus: [] })).status, 400)
  assert.equal((await agent.post(`/api/catalogue-builder/batches/${id}/leave-out`).send({ skus: SKUS })).status, 400) // nothing would be left
  const left = await agent.post(`/api/catalogue-builder/batches/${id}/leave-out`).send({ skus: [SKUS[1]] })
  assert.equal(left.status, 200, JSON.stringify(left.body))
  assert.deepEqual(left.body.batch.rows.map((r) => r.sku), [SKUS[0]])
  const AccountCatalogue = (await import('../src/models/AccountCatalogue.js')).default
  assert.equal(await AccountCatalogue.countDocuments({ account: f1.id, sellerSkuKey: SKUS[1] }), 0)
})

// Flipkart: "Please upload the same file that was downloaded from the seller portal from your account".
// The seller key in a template's name (C_sari_<key>_…) is the account that downloaded it.
test('a Flipkart account is never filled from another account\'s template', async () => {
  const { f1, f2, ft, cat } = await setup()
  const made = await agent.post('/api/catalogue-builder/generate-multi').send({ categoryId: cat.id, groups: [{ templateId: ft.id, accountIds: [f1.id], rows: flipkartRows() }] })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.equal(made.body.batches[0].downloadName, 'C_sari_aaaa1111_1012-1720FK_REQ1.xls')

  // Without its own copy, Flipkart Store 2 would get Flipkart Store 1's shared file: stopped, nothing made.
  assert.equal((await agent.delete(`/api/templates/${ft.id}/accounts/${f2.id}/file`)).status, 200)
  const body = { categoryId: cat.id, groups: [{ templateId: ft.id, accountIds: [f2.id], rows: flipkartRows() }], sameSaree: SKUS }
  const blocked = await agent.post('/api/catalogue-builder/generate-multi').send(body)
  assert.equal(blocked.status, 409, JSON.stringify(blocked.body))
  assert.match(blocked.body.accountProblems.find((p) => p.accountId === f2.id).message, /no Flipkart template of its own yet.*downloaded on Flipkart Store 1's Flipkart account \(seller aaaa1111\)/)
  assert.equal((await agent.get('/api/catalogue-builder/batches')).body.batches.length, 1)

  // Flipkart Store 1's file dropped in Flipkart Store 2's box is refused too.
  const wrong = await agent.put(`/api/templates/${ft.id}/accounts/${f2.id}/file`).attach('file', await flipkartTemplate(), 'C_sari_aaaa1111_1312-1148FK_REQ7.xls')
  assert.equal(wrong.status, 400)
  assert.match(wrong.body.error.message, /This template \(C_sari_aaaa1111_1312-1148FK_REQ7\.xls\) was downloaded on Flipkart Store 1's/)

  // Its own file works.
  assert.equal((await agent.put(`/api/templates/${ft.id}/accounts/${f2.id}/file`).attach('file', await flipkartTemplate(), 'C_sari_bbbb2222_1312-1150FK_REQ8.xls')).status, 200)
  const ok = await agent.post('/api/catalogue-builder/generate-multi').send(body)
  assert.equal(ok.status, 201, JSON.stringify(ok.body))
  assert.equal(ok.body.batches[0].downloadName, 'C_sari_bbbb2222_1312-1150FK_REQ8.xls')
})

test('a refused word never reaches the Meesho file, wherever the text was typed', async () => {
  const { checkRows, replaceWords, valuesFor } = await import('../src/services/catalogueBuilder.service.js')
  const template = { marketplace: 'Meesho', columns: [
    { header: 'Product Name', source: 'row', rowField: 'productName', options: [] },
    { header: 'Product Description', source: 'category', options: [] },
  ] }
  const meeshoWords = [{ word: 'next', instead: 'real' }, { word: 'real', instead: 'genuine' }, { word: 'desi', instead: '' }]
  const text = 'Your NEXT desi saree, for the next party.\nReal weave'
  const values = valuesFor(template, { categoryValues: { 'Product Description': text }, meeshoWords }, { productName: 'Desi , next saree' })
  // The replacement of a word can be refused itself, and a word taken out leaves no gap.
  assert.equal(values.get('Product Description'), 'Your GENUINE saree, for the genuine party.\nGenuine weave')
  assert.equal(values.get('Product Name'), ', genuine saree')
  assert.deepEqual(checkRows(template, { categoryValues: { 'Product Description': text }, meeshoWords }, [{ productName: 'Next saree' }]), [])
  // Two words that bring each other back can't be replaced: the file is not made.
  const loop = [{ word: 'next', instead: 'real' }, { word: 'real', instead: 'next' }]
  assert.match(checkRows(template, { meeshoWords: loop }, [{ productName: 'Next saree' }])[0].message, /Product Name would still have “real”, which Meesho refuses/)
  assert.equal(replaceWords('nothing  to  change', meeshoWords), 'nothing  to  change')
})

test('"Elegant_Accessories", as Meesho writes it, is found however the phrase is typed', async () => {
  const { DEFAULT_MEESHO_WORDS, findWords, replaceWords } = await import('../src/services/catalogueBuilder.service.js')
  const { newRefusedWords } = await import('../src/services/qcPlan.service.js')
  const typed = 'Pair with elegant accessories. Elegant-Accessories, elegant_accessories, elegant\naccessories. An elegant saree; accessories not included.'
  const want = 'Pair with matching accessories. Matching accessories, matching accessories, matching accessories. An elegant saree; accessories not included.'
  for (const words of [DEFAULT_MEESHO_WORDS.filter((w) => w.word === 'elegant accessories'), [{ word: 'Elegant_Accessories', instead: 'matching accessories' }]]) {
    assert.equal(replaceWords(typed, words), want)
    assert.deepEqual(findWords(want, words.map((w) => w.word)), [])
    assert.equal(findWords(typed, words.map((w) => w.word)).length, 1)
  }
  const said = ['Elegant_Accessories(Warning) detected in PRODUCT DESCRIPTION']
  assert.deepEqual(newRefusedWords(said), ['elegant accessories'])
  assert.deepEqual(newRefusedWords(said, DEFAULT_MEESHO_WORDS), [])
})
