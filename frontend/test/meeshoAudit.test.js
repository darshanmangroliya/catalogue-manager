// Meesho listing check on New Catalogue: product name formula, true claims, details, description, price, weight.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { auditMeesho, autoFillMeesho, suggestName } from '../src/utils/meeshoAudit.js'
import { valueReader } from '../src/utils/flipkartAudit.js'

const template = {
  id: 'ms',
  marketplace: 'Meesho',
  columns: [
    { header: 'Product Name', source: 'row', rowField: 'productName', maxLength: 200 },
    { header: 'Net Weight (gms)', source: 'category', fabric: true, defaultValue: '495' },
    { header: 'Blouse', source: 'category', options: ['Running Blouse', 'Separate Blouse Piece'] },
    { header: 'Border', source: 'category', options: ['Zari'] },
    { header: 'Color', source: 'row', options: ['Maroon', 'Black'] },
    { header: 'Net Quantity (N)', source: 'fixed', fixedValue: 'Single', options: ['Single', '2'] },
    { header: 'Print or Pattern Type', source: 'category', options: ['Bandhani', 'Block'] },
    { header: 'Saree Fabric', source: 'category', options: ['Art Silk', 'Georgette'] },
    { header: 'Type', source: 'category', options: ['Banarasi', 'Kanjivaram'] },
    { header: 'Blouse Length Size', source: 'fixed', fixedValue: '0.8' },
    { header: 'Saree Length Size', source: 'fixed', fixedValue: '5.5' },
    { header: 'Product Description', source: 'row', recommended: true },
    { header: 'Blouse Color', source: 'row', recommended: true, options: ['Maroon', 'Gold'] },
    { header: 'Loom Type', source: 'category', recommended: true, options: ['Handloom', 'Powerloom'] },
    { header: 'Occasion', source: 'category', recommended: true, options: ['Party', 'Festive'] },
    { header: 'Pallu Details', source: 'category', recommended: true, options: ['Zari Woven'] },
    { header: 'Pattern', source: 'category', recommended: true, options: ['Zari Woven'] },
  ],
}
const values = { Blouse: 'Running Blouse', Border: 'Zari', 'Print or Pattern Type': 'Block', 'Saree Fabric': 'Art Silk', Type: 'Banarasi', 'Loom Type': 'Powerloom', Occasion: 'Party', 'Pallu Details': 'Zari Woven', Pattern: 'Zari Woven' }
const category = (extra = {}) => ({ name: 'Banarasi', presets: [{ template: 'ms', values: { ...values, ...extra } }] })
const photos = ['https://x/1.jpg', 'https://x/2.jpg', 'https://x/3.jpg', 'https://x/4.jpg']
const design = (productName, extra = {}) => ({ productName, price: '625', mrp: '799', extra, colours: [{ sku: 'A', images: photos, extra: { Color: 'Maroon', 'Blouse Color': 'Maroon' } }] })
const messages = (a) => a.issues.map((i) => `${i.severity}: ${i.message}`).join('\n')

test('suggests a name from the playbook formula', () => {
  const get = valueReader({ template, category: category(), design: design(''), colour: { extra: { Color: 'Maroon' } }, platform: 'Meesho' })
  assert.equal(suggestName(get), 'Maroon Art Silk Zari Woven Banarasi Saree with Running Blouse | Party Wear')
  // A regional weave in art silk is "-style"; a short limit drops the occasion first.
  const kanji = valueReader({ template, category: category({ Type: 'Kanjivaram' }), design: design(''), colour: { extra: {} }, platform: 'Meesho' })
  assert.equal(suggestName(kanji, 70), 'Art Silk Zari Woven Kanjivaram-style Saree with Running Blouse')
})

test('a name that says another fabric, a keyword wall, and false claims are flagged', () => {
  const a = auditMeesho({ template, category: category(), design: design('Cotton Saree') })
  assert.match(messages(a), /Critical: Product name says “cotton” but Saree Fabric is Art Silk/)
  assert.match(messages(a), /High: Product name “Cotton Saree” is too short/)
  const wall = auditMeesho({ template, category: category(), design: design('Top selling saree, Saree with blouse, Bandhani saree, Bandhej saree, art silk saree') })
  assert.match(messages(wall), /High: Product name has “Top selling”/)
  assert.match(messages(wall), /High: Product name looks like a list of keywords/)
  const claims = auditMeesho({ template, category: category(), design: design('Pure Silk Handloom Kanjivaram Saree with Running Blouse | Party Wear') })
  assert.match(messages(claims), /Critical: “Handloom” is written but Loom Type is Powerloom/)
  assert.match(messages(claims), /High: “Pure silk” is written/)
  assert.match(messages(claims), /Medium: Product name says “Kanjivaram” for Art Silk saree/)
})

test('combo name with Net Quantity Single, heavy parcel, price not below MRP, few photos', () => {
  const d = { ...design('Art Silk Combo Saree with Running Blouse | Party Wear'), price: '799', colours: [{ sku: 'A', images: photos.slice(0, 2), extra: { Color: 'Maroon', 'Blouse Color': 'Maroon' } }] }
  const a = auditMeesho({ template, category: category({ 'Net Weight (gms)': '510' }), design: d })
  const m = messages(a)
  assert.match(m, /High: Product name says “Combo” but Net Quantity is Single/)
  assert.match(m, /Medium: Net weight is 510 g/)
  assert.match(m, /Critical: Meesho price must be below the MRP/)
  assert.match(m, /High: This saree has only 2 photos/)
})

test('Fill empty details writes a description with length, blouse and an honest colour note', () => {
  const fill = autoFillMeesho({ template, category: category(), design: design('') })
  const text = fill['Product Description']
  assert.match(text, /^This maroon art silk Banarasi saree has block print and zari woven design\./)
  assert.match(text, /0\.8 m maroon running blouse attached to the saree, and the saree is 5\.5 m long/)
  assert.match(text, /Colour: maroon; it may look slightly different/)
})

test('a listing that follows the playbook scores Good', () => {
  const fill = autoFillMeesho({ template, category: category(), design: design('') })
  const desc = `${fill['Product Description']} Dry clean only.`
  const a = auditMeesho({ template, category: category(), design: design('Maroon Art Silk Zari Woven Banarasi Saree with Running Blouse | Party Wear', { 'Product Description': desc }) })
  assert.deepEqual(a.issues, [])
  assert.equal(a.score, 100)
  assert.equal(a.grade, 'Good')
})

test('"Care" (refused by Meesho as a brand) is never written, and is flagged when typed', () => {
  const careCategory = category({ 'Fabric Care': 'Cold Water Wash Only' })
  const t = { ...template, columns: [...template.columns, { header: 'Fabric Care', source: 'category' }] }
  const fill = autoFillMeesho({ template: t, category: careCategory, design: design('') })
  assert.match(fill['Product Description'], /Cold water wash only\./)
  assert.doesNotMatch(fill['Product Description'], /\bcare\b/i)
  const a = auditMeesho({ template, category: category(), design: design('Maroon Art Silk Saree', { 'Product Description': 'Care: cold water wash only.' }) })
  assert.match(messages(a), /Critical: Meesho refuses “Care” as a brand word/)
})

test('a description whose blouse differs from the Blouse field is flagged', () => {
  const a = auditMeesho({ template, category: category(), design: design('Maroon Art Silk Saree', { 'Product Description': 'It comes with a 1 m art silk unstitched blouse piece.' }) })
  assert.match(messages(a), /High: Description says “unstitched” but Blouse is Running Blouse/)
})

test('each colour gets its own name when the suggested name is used', async () => {
  const { flattenDesigns } = await import('../src/utils/designs.js')
  const d = { ...design('Maroon Art Silk Zari Woven Banarasi Saree with Running Blouse | Party Wear'), colours: [{ sku: 'A', images: [], extra: { Color: 'Maroon' } }, { sku: 'B', images: [], extra: { Color: 'Black' } }] }
  assert.equal(flattenDesigns([d]).rows[1].productName, 'Black Art Silk Zari Woven Banarasi Saree with Running Blouse | Party Wear')
})

test('text that calls colour 1 by another colour is flagged, because every other colour would say it too', () => {
  const two = (name, desc = '', patch = {}) => ({ ...design(name, { 'Product Description': desc }), colours: [{ sku: 'A', images: photos, extra: { Color: 'Purple' } }, { sku: 'B', images: photos, extra: { Color: 'Peach' } }], ...patch })
  const flagged = (d) => messages(auditMeesho({ template, category: category(), design: d })).match(/(Product name|Description) says “[^”]+” but Color is/g) || []
  assert.deepEqual(flagged(two('Mauve Art Silk Saree', 'A lovely mauve saree with golden zari border.')), ['Product name says “Mauve” but Color is', 'Description says “mauve” but Color is'])
  assert.deepEqual(flagged(two('Purple Art Silk Saree', 'A purple saree with golden zari border and green pallu.')), [])
  // Names no colour of the saree, only of its border.
  assert.deepEqual(flagged(two('Art Silk Saree', 'It has a golden zari border.')), [])
  // Write with AI kept the name it used, so it is swapped like the form's own.
  assert.deepEqual(flagged(two('Mauve Art Silk Saree', 'A mauve saree.', { textShade: 'Mauve' })), [])
  // One colour only: nothing else is sold under the name.
  assert.deepEqual(flagged({ ...two('Mauve Art Silk Saree'), colours: [{ sku: 'A', images: photos, extra: { Color: 'Purple' } }] }), [])
})
