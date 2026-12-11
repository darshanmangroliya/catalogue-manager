// Recommended details and fabric defaults shown before Save on New Catalogue.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detailGaps } from '../src/utils/listingChecks.js'

const template = {
  id: 't1',
  columns: [
    { header: 'HSN ID', source: 'category', fabric: true, defaultValue: '5407' },
    { header: 'Net Weight (gms)', source: 'category', fabric: true, defaultValue: '495' },
    { header: 'Occasion', source: 'category', recommended: true },
    { header: 'Pattern', source: 'category', recommended: true },
    { header: 'Loom Type', source: 'fixed', recommended: true, fixedValue: '' },
    { header: 'Product Description', source: 'row', recommended: true },
    { header: 'Blouse Color', source: 'row', recommended: true },
    { header: 'Ornamentation', source: 'category', recommended: true, hidden: true },
    { header: 'SKU ID', source: 'row', rowField: 'sku' },
  ],
}
const category = { presets: [{ template: 't1', values: { 'HSN ID': '5208', Occasion: 'Festive' } }] }
const design = (description, blouses) => ({ extra: { 'Product Description': description }, colours: blouses.map((b) => ({ extra: { 'Blouse Color': b } })) })

test('lists empty recommended details by where they are filled', () => {
  const { recommended } = detailGaps({ template, category, designs: [design('Blue saree with zari', ['Gold']), design('', ['Red', ''])] })
  assert.deepEqual(recommended, [
    { field: 'Pattern', where: 'category' },
    { field: 'Loom Type', where: 'every listing' },
    { field: 'Product Description', where: 'design 2' },
    { field: 'Blouse Color', where: 'design 2' },
  ])
})

test('fabric fields the category leaves empty use the template default', () => {
  const { defaults } = detailGaps({ template, category, designs: [] })
  assert.deepEqual(defaults, [{ field: 'Net Weight (gms)', value: '495' }])
})

test('a description saved on the category counts for designs that leave it empty', () => {
  const withText = { presets: [{ template: 't1', values: { 'Product Description': 'Soft cotton saree' } }] }
  const { recommended } = detailGaps({ template, category: withText, designs: [design('', ['Gold'])] })
  assert.ok(!recommended.some((r) => r.field === 'Product Description'))
})

test('nothing without a template', () => {
  assert.deepEqual(detailGaps({ template: null }), { recommended: [], defaults: [] })
})
