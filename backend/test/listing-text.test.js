// Flipkart listing text (Search Keywords, Other Details) written per design on New Catalogue. No database needed.
import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { valuesFor } from '../src/services/catalogueBuilder.service.js'

const template = {
  marketplace: 'Flipkart',
  columns: [
    { header: 'Seller SKU ID', source: 'row', rowField: 'sku' },
    { header: 'Search Keywords', source: 'category' },
    { header: 'Other Details', source: 'fixed', fixedValue: 'Saved point' },
    { header: 'Occasion', source: 'category' },
  ],
}
const categoryValues = { 'Search Keywords': 'saved saree', Occasion: 'Wedding' }

test('Search Keywords and Other Details typed for a saree win over the saved values', () => {
  const row = { sku: 'A1', extra: { 'Search Keywords': 'art silk saree::wedding saree', 'Other Details': 'Zari work::Ideal for weddings', Occasion: 'Casual' } }
  const v = valuesFor(template, { categoryValues }, row)
  assert.equal(v.get('Search Keywords'), 'art silk saree::wedding saree')
  assert.equal(v.get('Other Details'), 'Zari work::Ideal for weddings')
  // Other category details are not changed by a value sent with the saree.
  assert.equal(v.get('Occasion'), 'Wedding')
})

test('left empty, the saved values are used', () => {
  const v = valuesFor(template, { categoryValues }, { sku: 'A1', extra: { 'Search Keywords': '  ' } })
  assert.equal(v.get('Search Keywords'), 'saved saree')
  assert.equal(v.get('Other Details'), 'Saved point')
})
