// New Catalogue wizard: what each step needs before the next one opens, New or Existing per marketplace, and
// how an existing catalogue's saved sarees are audited.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blankDesign } from '../src/utils/designs.js'
import { formFields } from '../src/utils/platforms.js'
import {
  STEP, accountIssues, batchAsDesigns, batchMatches, designIssues, detailIssues, draftNameFor, hasWork, reachableStep, selectionOf, typeIssues, wizardFromSaved, workOf,
} from '../src/utils/wizard.js'

const ms1 = { id: 'm1', marketplace: 'Meesho', storeName: 'Kanchi Weaves' }
const ms2 = { id: 'm2', marketplace: 'Meesho', storeName: 'Silk Route' }
const fk1 = { id: 'f1', marketplace: 'Flipkart', storeName: 'Banaras House' }
const fk2 = { id: 'f2', marketplace: 'Flipkart', storeName: 'Saree Mahal' }
const accounts = [ms1, ms2, fk1, fk2]
const wiz = (over = {}) => ({ ...wizardFromSaved({}), ...over })

const meesho = {
  id: 'tm', marketplace: 'Meesho',
  columns: [
    { header: 'Product Name', source: 'row', rowField: 'productName', options: [] },
    { header: 'SKU ID', source: 'row', rowField: 'sku', options: [], maxLength: 12 },
    { header: 'Image 1', source: 'row', rowField: 'image1', options: [] },
    { header: 'Color', source: 'row', options: ['Blue', 'Red'], required: true },
    { header: 'Pattern', source: 'row', options: [], required: true },
    { header: 'Wrong/Defective Returns Price', source: 'row', options: [], required: true, hasFormula: true },
  ],
}
const flipkart = {
  id: 'tf', marketplace: 'Flipkart',
  columns: [
    { header: 'Seller SKU ID', source: 'row', rowField: 'sku', options: [] },
    { header: 'Color', source: 'row', options: ['Blue', 'Navy Blue'] },
  ],
}

test('step 1: a marketplace and, for each picked marketplace, at least one of its accounts', () => {
  assert.match(accountIssues(wiz(), [])[0].message, /Add a seller account/)
  assert.match(accountIssues(wiz(), accounts)[0].message, /Pick Meesho, Flipkart or both/)
  assert.deepEqual(accountIssues(wiz({ platforms: ['Meesho', 'Flipkart'], accountIds: ['m1'] }), accounts).map((x) => x.message), ['Pick at least one Flipkart account.'])
  assert.deepEqual(accountIssues(wiz({ platforms: ['Meesho'], accountIds: ['m1'] }), accounts), [])
  // An account of a marketplace that isn't picked never counts.
  const sel = selectionOf(wiz({ platforms: ['Meesho'], accountIds: ['m1', 'f1'] }), accounts)
  assert.deepEqual(sel.chosen.map((a) => a.id), ['m1'])
  assert.match(accountIssues(wiz({ platforms: ['Flipkart'] }), [ms1])[0].message, /no active Flipkart account/)
})

test('step 2: New or Existing for each marketplace on its own; an existing catalogue needs one account', () => {
  const w = wiz({ platforms: ['Meesho', 'Flipkart'], accountIds: ['m1', 'f1'], types: { Meesho: 'new', Flipkart: '' } })
  assert.deepEqual(typeIssues(w, accounts).map((x) => x.message), ['Choose New or Existing for Flipkart.'])
  const mixed = { ...w, types: { Meesho: 'new', Flipkart: 'existing' } }
  assert.deepEqual(typeIssues(mixed, accounts), [])
  const sel = selectionOf(mixed, accounts)
  assert.deepEqual([sel.newPlatforms, sel.existingPlatforms], [['Meesho'], ['Flipkart']])
  const two = { ...mixed, accountIds: ['m1', 'f1', 'f2'] }
  const [issue] = typeIssues(two, accounts)
  assert.equal(issue.step, STEP.accounts)
  assert.match(issue.message, /existing Flipkart catalogue belongs to one account/)
})

test('step 3: category and template for New, and an existing catalogue of that same account', () => {
  const w = wiz({ platforms: ['Meesho', 'Flipkart'], accountIds: ['m1', 'f1'], types: { Meesho: 'new', Flipkart: 'existing' } })
  const sel = selectionOf(w, accounts)
  const theirs = { id: 'b1', marketplace: 'Flipkart', batchCode: 'NC-3001', account: { id: 'f1' }, rows: [] }
  const other = { id: 'b2', marketplace: 'Flipkart', batchCode: 'NC-3002', account: { id: 'f2' }, rows: [] }
  const msgs = (x) => detailIssues(x, { sel, category: null, used: { Meesho: null, Flipkart: null }, batches: [theirs, other] }).map((i) => i.message)
  assert.deepEqual(msgs(w), ['Choose the saree category.', 'There is no Meesho template yet. Upload it on Platform Templates.', 'Pick the existing Flipkart catalogue to work on.'])
  // A catalogue of another account is never accepted, even if its id is in the state.
  assert.match(msgs({ ...w, existing: { Meesho: '', Flipkart: 'b2' } })[2], /not in Banaras House/)
  assert.deepEqual(detailIssues({ ...w, existing: { Meesho: '', Flipkart: 'b1' } }, { sel, category: { id: 'c' }, used: { Meesho: meesho, Flipkart: null }, batches: [theirs] }), [])
  // A Flipkart template file already used blocks a New Flipkart catalogue.
  const fkNew = wiz({ platforms: ['Flipkart'], accountIds: ['f1'], types: { Flipkart: 'new' } })
  const r = detailIssues(fkNew, { sel: selectionOf(fkNew, accounts), category: { id: 'c' }, used: { Flipkart: flipkart }, reusedFiles: [[fk1, theirs]] })
  assert.match(r[0].message, /already used for NC-3001/)
})

test('step 4: SKU, prices, photos, required fields and their own value per marketplace, each in its place', () => {
  const fields = formFields({ Meesho: meesho, Flipkart: null })
  const d = { ...blankDesign(), colours: [{ key: 'a', sku: '', images: [], extra: {} }] }
  const msgs = designIssues([d], { fields, askName: true, skuLimit: 12 }).map((x) => x.message)
  assert.deepEqual(msgs, [
    'The design: type the product name.',
    'The design: enter the selling price.',
    'The design: enter the MRP.',
    'The design: fill Pattern.',
    'The design: type the SKU.',
    'The design: add at least one photo (the first is the main photo).',
    'The design: pick Color.',
  ])
  const good = { ...blankDesign(), productName: 'Peacock', price: '899', mrp: '2499', extra: { Pattern: 'Woven' }, colours: [{ key: 'a', sku: 'PEA-1', images: ['https://x/1.jpg'], extra: { Color: 'Blue' } }] }
  assert.deepEqual(designIssues([good], { fields, askName: true, skuLimit: 12 }), [])
  // Price above MRP, a SKU too long, and the same SKU twice.
  const bad = { ...good, price: '3000', colours: [good.colours[0], { key: 'b', sku: 'pea-1', images: ['https://x/2.jpg'], extra: { Color: 'Red' } }, { key: 'c', sku: 'A-VERY-LONG-SKU-1', images: ['https://x/3.jpg'], extra: { Color: 'Red' } }] }
  const out = designIssues([bad], { fields, askName: true, skuLimit: 12 })
  assert.deepEqual(out.map((x) => [x.d, x.c, x.field]), [[0, undefined, 'price'], [0, 1, 'sku'], [0, 2, 'sku']])
  assert.match(out[0].message, /more than the MRP/)
  assert.match(out[1].message, /also used by the design, colour 1/)
  // A colour typed once for both marketplaces that Flipkart's list doesn't have needs Flipkart's own value.
  const both = formFields({ Meesho: meesho, Flipkart: flipkart })
  const red = { ...good, colours: [{ ...good.colours[0], extra: { Color: 'Red' } }] }
  assert.match(designIssues([red], { fields: both, askName: true })[0].message, /not in Flipkart's list for Color/)
  assert.deepEqual(designIssues([{ ...red, colours: [{ ...red.colours[0], extra: { Color: 'Red', '@Flipkart/Color': 'Navy Blue' } }] }], { fields: both, askName: true }), [])
  // Flipkart's own price is checked when it is typed separately.
  const fk = { ...good, fSame: false, fPrice: '999', fMrp: '' }
  assert.match(designIssues([fk], { fields, askName: true, separatePrice: true, hasFlipkart: true })[0].message, /enter the Flipkart MRP/)
})

test('a later step opens only when every step before it is complete', () => {
  assert.equal(reachableStep(4, [[], [], [], [], []]), 4)
  assert.equal(reachableStep(4, [[], [{ message: 'x' }], [], [], []]), 1)
  assert.equal(reachableStep(1, [[], [{ message: 'x' }]]), 1)
})

test('an older saved copy (one page, no marketplaces) opens as New on the marketplaces of its accounts', () => {
  const w = wizardFromSaved({ accountIds: ['m1', 'f1'], categoryId: 'c1', designs: [{ ...blankDesign(), productName: 'Old' }] }, accounts)
  assert.deepEqual(w.platforms, ['Meesho', 'Flipkart'])
  assert.deepEqual(w.types, { Meesho: 'new', Flipkart: 'new' })
  assert.equal(w.designs[0].productName, 'Old')
  assert.equal(w.step, 0)
  const back = wizardFromSaved({ platforms: ['Flipkart'], accountIds: ['f1'], types: { Flipkart: 'existing', Meesho: 'weird' }, existing: { Flipkart: 'b1' }, step: 9 }, accounts)
  assert.deepEqual([back.types, back.existing.Flipkart, back.step], [{ Meesho: '', Flipkart: 'existing' }, 'b1', 4])
})

test('unsaved work: moving between steps is not a change, typing is', () => {
  const w = wiz({ platforms: ['Meesho'] })
  assert.equal(hasWork(w), false)
  assert.equal(workOf(w), workOf({ ...w, step: 3, furthest: 3 }))
  const typed = { ...w, designs: [{ ...w.designs[0], productName: 'Peacock' }] }
  assert.equal(hasWork(typed), true)
  assert.notEqual(workOf(w), workOf(typed))
  assert.equal(draftNameFor(typed), 'Peacock')
  assert.match(draftNameFor(w, new Date('2026-12-21T08:00:00Z')), /^Catalogue /)
})

test('an existing catalogue becomes designs for the listing check: colours by group, colour fields per saree', () => {
  const batch = {
    batchCode: 'NC-3001', category: { name: 'Silk' }, uploadStatus: 'Live',
    rows: [
      { sku: 'PEA-BLUE', productName: 'Peacock Blue', price: 899, mrp: 2499, images: ['1'], extra: { Color: 'Blue', Fabric: 'Silk' }, group: 'PEA-BLUE', live: true },
      { sku: 'PEA-RED', productName: 'Peacock Red', price: 899, mrp: 2499, images: ['2'], extra: { Color: 'Red', Fabric: 'Silk' }, group: 'PEA-BLUE' },
      { sku: 'SOLO', productName: 'Solo', price: 500, mrp: 900, images: [], extra: { Color: 'Pink' }, group: '' },
    ],
  }
  const ds = batchAsDesigns(batch)
  assert.equal(ds.length, 2)
  assert.deepEqual(ds[0].extra, { Fabric: 'Silk' })
  assert.deepEqual(ds[0].colours.map((c) => [c.sku, c.extra.Color, c.live]), [['PEA-BLUE', 'Blue', true], ['PEA-RED', 'Red', false]])
  assert.equal(ds[0].price, '899')
  assert.equal(batchMatches(batch, 'pea-red'), true)
  assert.equal(batchMatches(batch, 'silk'), true)
  assert.equal(batchMatches(batch, 'cotton'), false)
})
