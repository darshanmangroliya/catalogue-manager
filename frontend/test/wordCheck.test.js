// The blocked words check on New Catalogue: what is marked while typing, and which box a suggestion changes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applySuggestion, canApply, liveIssues, spotsOf } from '../src/utils/wordCheck.js'
import { compileRules } from '../../shared/wordCheck.js'
import { DEFAULT_WORD_RULES } from '../../shared/defaultWordRules.js'

const rules = Object.fromEntries(['Meesho', 'Flipkart'].map((marketplace) => [marketplace, compileRules(DEFAULT_WORD_RULES, { marketplace })]))
const col = (header, source = 'row', patch = {}) => ({ header, source, options: [], ...patch })
const used = {
  Meesho: { id: 'm', columns: [col('Product Name', 'row', { rowField: 'productName' }), col('SKU ID', 'row', { rowField: 'sku' }), col('Product Description')] },
  Flipkart: { id: 'f', columns: [col('Seller SKU ID', 'row', { rowField: 'sku' }), col('Description'), col('Search Keywords', 'category')] },
}
const headers = ['Product Description', 'Description']
const colour = (patch = {}) => ({ key: Math.random().toString(), sku: 'REPLICA 1', images: [], extra: {}, ...patch })
const design = (patch = {}) => ({ key: 'd', productName: 'Soft Saree', price: '1', mrp: '2', extra: {}, colours: [colour()], ...patch })
const described = (t) => ({ 'Product Description': t, Description: t })
const live = (designs, u = used) => liveIssues(designs, { used: u, category: null, rules })

test('one word in the shared description is one issue for both marketplaces, whatever number of colours', () => {
  const ds = [design(), design({ extra: described('A replica saree.'), colours: [colour(), colour()] })]
  const out = live(ds)
  assert.deepEqual(Object.keys(out), ['1'])
  assert.equal(out[1].length, 1)
  assert.deepEqual([out[1][0].found, out[1][0].marketplaces, out[1][0].rows], ['replica', ['Meesho', 'Flipkart'], [1, 2]])
})

test('switching the marketplace switches the rules: a price offer is critical on Flipkart only', () => {
  const ds = [design({ extra: described('Flat 50% off today.') })]
  assert.equal(live(ds, { Meesho: used.Meesho })[0][0].severity, 'high')
  assert.equal(live(ds, { Flipkart: used.Flipkart })[0][0].severity, 'critical')
  assert.equal(live(ds)[0][0].severity, 'critical')
})

test('a suggestion changes the box it is typed in, in both descriptions, and the word is gone at the next check', () => {
  const ds = [design({ productName: 'Best Quality Saree', extra: described('Best quality fabric.') })]
  const [name, text] = live(ds)[0].sort((a, b) => Number(b.name) - Number(a.name))
  assert.ok(canApply(ds, name, headers))
  const one = applySuggestion(ds, name, 'Elegant', headers)
  assert.equal(one[0].productName, 'Elegant Saree')
  assert.equal(one[0].extra.Description, 'Best quality fabric.')
  const two = applySuggestion(one, text, 'Soft', headers)
  assert.deepEqual(two[0].extra, described('Soft fabric.'))
  assert.deepEqual(live(two), {})
})

test('separate descriptions: only the one with the word changes', () => {
  const ds = [design({ dSame: false, extra: { 'Product Description': 'Soft saree.', Description: 'Replica saree.' } })]
  const [issue] = live(ds)[0]
  assert.deepEqual(issue.marketplaces, ['Flipkart'])
  assert.deepEqual(applySuggestion(ds, issue, '', headers)[0].extra, { 'Product Description': 'Soft saree.', Description: 'saree.' })
})

test("a colour's own text is changed in its own box", () => {
  const ds = [design({ colours: [colour({ extra: { Color: 'Red' } }), colour({ extra: { Color: 'Blue' }, text: { colour: 'Blue', productName: 'Fake Blue Saree' } })] })]
  const [issue] = live(ds)[0]
  assert.deepEqual(spotsOf(ds, issue, headers).map((s) => s.label), ['Design 1, colour 2: own product name'])
  const next = applySuggestion(ds, issue, '', headers)
  assert.equal(next[0].colours[1].text.productName, 'Blue Saree')
  assert.equal(next[0].productName, 'Soft Saree')
})

test('text saved on the category: keywords can be changed for this design, other fields only on Platform Templates', () => {
  const ds = [design()]
  const issue = { field: 'Search Keywords', from: 'category', text: 'replica saree::soft saree', found: 'replica', rows: [0], severity: 'critical' }
  assert.equal(applySuggestion(ds, issue, '', headers)[0].extra['Search Keywords'], 'saree::soft saree')
  assert.deepEqual(spotsOf(ds, { ...issue, field: 'Trend' }, headers), [])
})
