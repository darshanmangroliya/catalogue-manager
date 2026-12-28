// "Use in this design" (Write with AI), and one description for each marketplace: what is filled, and just as
// important, what stays as it was.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LANGUAGES, languagesFor } from '../src/aiListing/fields.js'
import { formDetails, withFormDetails } from '../src/aiListing/formDetails.js'
import { alreadyUsed, replacedParts, textIssues, textPatch, withoutDescription } from '../src/aiListing/toDesign.js'
import { flattenDesigns } from '../src/utils/designs.js'
import { designFields, formFields, platformRows, setSameDescription } from '../src/utils/platforms.js'
import { designIssues, savedState, wizardFromSaved } from '../src/utils/wizard.js'

const col = (header, patch = {}) => ({ header, source: 'row', options: [], ...patch })
const images = (n) => Array.from({ length: n }, (_, i) => col(`Image ${i + 1}`, { rowField: `image${i + 1}` }))
const Meesho = { id: 'tm', marketplace: 'Meesho', columns: [col('Product Name', { rowField: 'productName' }), col('SKU ID', { rowField: 'sku' }), ...images(4), col('Color', { required: true }), col('Product Description'), col('Saree Fabric', { source: 'category' }), col('GST %', { source: 'fixed', fixedValue: '5' })] }
const Flipkart = { id: 'tf', marketplace: 'Flipkart', columns: [col('Seller SKU ID', { rowField: 'sku' }), ...images(6), col('Color'), col('Description', { required: true }), col('Search Keywords', { source: 'category', multi: true }), col('Key Features', { multi: true }), col('Fabric', { source: 'category' })] }
const used = { Meesho, Flipkart }
const content = {
  meesho: { productName: 'Blue Saree with Gold Border', description: 'Meesho words, blue.', highlights: ['H1'], searchKeywords: ['m1'] },
  flipkart: { title: 'Festive Blue Saree', description: 'Flipkart words, blue.', keyFeatures: ['K1', '', ' K2 '], searchKeywords: ['1', '2', '3', '4', '5', '6'] },
}
const colour = (sku, name) => ({ key: sku, sku, images: [`https://x/${sku}.jpg`], extra: { Color: name } })
const design = { key: 'k', productName: '', price: '899', mrp: '1999', extra: { Pattern: 'Woven' }, colours: [colour('A 001', 'Blue'), colour('A 002', 'Red')] }
const patch = (platforms, d = design) => textPatch({ design: d, content, platforms, used: Object.fromEntries(platforms.map((m) => [m, used[m]])) })

test('Meesho: only the name and description change', () => {
  assert.deepEqual(patch(['Meesho']), { productName: 'Blue Saree with Gold Border', extra: { Pattern: 'Woven', 'Product Description': 'Meesho words, blue.' } })
})

test('Flipkart: description, keywords and key features; no name, because its file has no title column', () => {
  assert.deepEqual(patch(['Flipkart']), { extra: { Pattern: 'Woven', Description: 'Flipkart words, blue.', 'Search Keywords': '1::2::3::4::5', 'Key Features': 'K1::K2' } })
})

test('both: each file gets its own text, with the other colours renamed; SKU, prices and photos are not touched', () => {
  const d = { ...design, ...patch(['Meesho', 'Flipkart']) }
  assert.equal(d.dSame, false)
  const m = platformRows([d], 'Meesho', Meesho, { separatePrice: true })
  const f = platformRows([d], 'Flipkart', Flipkart, { separatePrice: true })
  assert.deepEqual(m.map((r) => r.extra['Product Description']), ['Meesho words, blue.', 'Meesho words, red.'])
  assert.deepEqual(f.map((r) => r.extra.Description), ['Flipkart words, blue.', 'Flipkart words, red.'])
  const plain = platformRows([design], 'Meesho', Meesho, { separatePrice: true })
  m.forEach((r, i) => assert.deepEqual([r.sku, r.price, r.mrp, r.images, r.extra.Color], [plain[i].sku, plain[i].price, plain[i].mrp, plain[i].images, plain[i].extra.Color]))
  // The marks this adds to a design are kept in a draft, and never sent with the sarees.
  const again = wizardFromSaved(JSON.parse(JSON.stringify(savedState({ ...wizardFromSaved({}), designs: [{ ...d, ai: { id: 'l1' } }] })))).designs[0]
  assert.deepEqual([again.dSame, again.ai], [false, { id: 'l1' }])
  assert.deepEqual(platformRows([again], 'Flipkart', Flipkart, { separatePrice: true }), f)
})

test('what is missing or replaced is said before the button is pressed', () => {
  assert.deepEqual(textIssues({ content, platforms: ['Meesho', 'Flipkart'], used }), [])
  assert.match(textIssues({ content: { flipkart: content.flipkart }, platforms: ['Meesho', 'Flipkart'], used }).join(), /Meesho product name.*Meesho description/)
  const short = { Meesho: { ...Meesho, columns: Meesho.columns.map((c) => (c.header === 'Product Description' ? { ...c, maxLength: 5 } : c)) } }
  assert.match(textIssues({ content, platforms: ['Meesho'], used: short }).join(), /to 5 characters/)
  assert.deepEqual(replacedParts(design, patch(['Meesho'])), [])
  const typed = { ...design, productName: 'Mine', extra: { 'Product Description': 'Mine too' } }
  assert.deepEqual(replacedParts(typed, patch(['Meesho'], typed)), ['product name', 'Product Description'])
  assert.equal(alreadyUsed(design, patch(['Meesho'])), false)
  assert.equal(alreadyUsed({ ...design, ...patch(['Meesho']) }, patch(['Meesho'])), true)
  const bare = { Flipkart: { ...Flipkart, columns: Flipkart.columns.filter((c) => c.header !== 'Description') } }
  assert.deepEqual(withoutDescription(['Flipkart'], bare), ['Flipkart'])
  assert.deepEqual(textIssues({ content: {}, platforms: ['Flipkart'], used: bare }), [])
})

test('the description is one box for both, unless the design has its own text for each', () => {
  const field = formFields(used).shared.find((f) => f.key === 'description')
  assert.deepEqual(designFields([field], design), [field])
  let d = { ...design, extra: { 'Product Description': 'One', Description: 'One' } }
  d = { ...d, ...setSameDescription(field, d, false) }
  assert.deepEqual(designFields([field], d).map((f) => [f.label, f.column.header]), [['Meesho description', 'Product Description'], ['Flipkart description', 'Description']])
  d.extra = { ...d.extra, Description: 'Two' }
  d = { ...d, ...setSameDescription(field, d, true) }
  assert.equal(d.extra.Description, 'One')
  d = { ...d, ...setSameDescription(field, d, false) }
  assert.deepEqual(d.extra, { 'Product Description': 'One', Description: 'Two' }) // un-ticking brings Flipkart's text back
  // An empty Flipkart box is asked for, as its file needs it.
  const issues = designIssues([{ ...d, extra: { 'Product Description': 'One' } }], { fields: formFields(used) })
  assert.ok(issues.some((x) => x.message === 'The design: fill Flipkart description.'))
})

test('each other colour gets its own keywords, name and last sentence, only while its colour is the same', () => {
  const colours = [{ name: 'Red', keywords: ['silk saree', 'red saree', 'lal sadi'], productName: 'Red Wedding Saree', line: 'Lal rang shaadi ke liye.', flipkartLine: 'This red saree suits weddings.' }]
  const d = { ...design, ...textPatch({ design, content: { ...content, colours }, platforms: ['Meesho', 'Flipkart'], used }) }
  const rows = (x) => [platformRows([x], 'Meesho', Meesho, { separatePrice: true }), platformRows([x], 'Flipkart', Flipkart, { separatePrice: true })]
  let [m, f] = rows(d)
  assert.deepEqual(m.map((r) => r.productName), ['Blue Saree with Gold Border', 'Red Wedding Saree'])
  assert.deepEqual(m.map((r) => r.extra['Product Description']), ['Meesho words, blue.', 'Meesho words, red. Lal rang shaadi ke liye.'])
  assert.deepEqual(f.map((r) => r.extra['Search Keywords']), ['1::2::3::4::5', 'silk saree::red saree::lal sadi'])
  assert.deepEqual(f.map((r) => r.extra.Description), ['Flipkart words, blue.', 'Flipkart words, red. This red saree suits weddings.'])
  assert.deepEqual(d.colours.map(({ sku, images, extra }) => ({ sku, images, extra })), design.colours.map(({ sku, images, extra }) => ({ sku, images, extra })))
  assert.ok(!JSON.stringify([m, f]).includes('append')) // never sent with the sarees
  // Kept in a draft.
  const again = wizardFromSaved(JSON.parse(JSON.stringify(savedState({ ...wizardFromSaved({}), designs: [d] })))).designs[0]
  assert.deepEqual(rows(again), [m, f])
  // Another Color picked later: the design's text is used again.
  ;[m, f] = rows({ ...d, colours: [d.colours[0], { ...d.colours[1], extra: { Color: 'Green' } }] })
  assert.equal(m[1].productName, 'Green Saree with Gold Border')
  assert.equal(f[1].extra['Search Keywords'], '1::2::3::4::5')
  // Too long together with its last sentence.
  const short = { Meesho: { ...Meesho, columns: Meesho.columns.map((c) => (c.header === 'Product Description' ? { ...c, maxLength: 30 } : c)) } }
  assert.match(textIssues({ content: { ...content, colours }, platforms: ['Meesho'], used: short }).join(), /Red: the Meesho description/)
  assert.deepEqual(replacedParts(d, textPatch({ design: d, content: { ...content, colours: [{ ...colours[0], line: 'New.' }] }, platforms: ['Meesho', 'Flipkart'], used })).at(-1), 'text of the other colours')
})

test('30 keywords: the first 5 go to the file', () => {
  const keywords = Array.from({ length: 30 }, (_, i) => `k${i}`)
  const p = textPatch({ design, content: { ...content, colours: [{ name: 'Red', keywords }] }, platforms: ['Flipkart'], used })
  assert.equal(p.colours[1].text.extra['Search Keywords'], 'k0::k1::k2::k3::k4')
})

test('seven colours share out the states, and every one gets Hindi', () => {
  const all = LANGUAGES.map(([id]) => id)
  const sets = Array.from({ length: 7 }, (_, i) => languagesFor(all, i))
  assert.ok(sets.every((s) => s[0] === 'hi' && new Set(s).size === all.length))
  assert.equal(new Set(sets.map((s) => s[1])).size, 7)
  assert.deepEqual(languagesFor(['ta'], 3), ['ta'])
  assert.deepEqual(languagesFor([], 3), [])
})

test('one of two marketplaces is filled: the other one keeps its description and its text for each colour', () => {
  const colours = [{ name: 'Red', keywords: ['red saree'], productName: 'Red Saree', line: 'Meesho end.', flipkartLine: 'Flipkart end.' }]
  const mine = { ...design, dSame: true, extra: { 'Product Description': 'Mine.', Description: 'Mine.' } }
  const meesho = { ...mine, ...textPatch({ design: mine, content: { ...content, colours }, platforms: ['Meesho'], used }) }
  assert.deepEqual([meesho.dSame, meesho.extra.Description, meesho.extra['Search Keywords']], [false, 'Mine.', undefined])
  const both = { ...meesho, ...textPatch({ design: meesho, content: { ...content, colours }, platforms: ['Flipkart'], used }) }
  assert.equal(both.extra['Product Description'], 'Meesho words, blue.')
  assert.deepEqual(both.colours[1].text, { colour: 'Red', productName: 'Red Saree', extra: { 'Search Keywords': 'red saree' }, append: { 'Product Description': 'Meesho end.', Description: 'Flipkart end.' } })
})

test('a product name over the template limit has to be shortened first', () => {
  const short = { Meesho: { ...Meesho, columns: Meesho.columns.map((c) => (c.rowField === 'productName' ? { ...c, maxLength: 20 } : c)) } }
  assert.match(textIssues({ content, platforms: ['Meesho'], used: short }).join(), /product name to 20 characters \(it has 27\)/)
})

test('details of the form and the category are used as facts, but never over your own', () => {
  const category = { presets: [{ template: 'tm', values: { 'Saree Fabric': 'Art Silk' } }] }
  const form = formDetails({ design: { ...design, extra: {} }, category, platforms: ['Meesho'], used })
  assert.deepEqual(form, { fabric: { value: 'Art Silk', confirmed: true, source: 'form' } })
  const at = (fabric) => withFormDetails(fabric ? { fabric } : {}, form).fabric
  assert.equal(at(null).value, 'Art Silk')
  assert.equal(at({ value: 'Silk?', confirmed: false, source: 'check' }).value, 'Art Silk')
  assert.equal(at({ value: 'Cotton', confirmed: true, source: 'you' }).value, 'Cotton')
  assert.equal(at({ value: 'Art Silk', confirmed: false, source: 'form' }).confirmed, false) // you unticked it
})

test('text written with your own name for colour 1 still gives every other colour its own name', () => {
  const words = { ...content, meesho: { productName: 'Mauve Cotton Saree', description: 'A lovely mauve saree with golden zari border.' } }
  const d = { ...design, colours: [colour('A 001', 'Purple'), colour('A 002', 'Peach'), colour('A 003', 'Mint Green')] }
  const done = { ...d, ...textPatch({ design: d, content: words, platforms: ['Meesho'], used: { Meesho }, baseColour: 'Mauve' }) }
  const { rows } = flattenDesigns([done])
  assert.deepEqual(rows.map((r) => r.productName), ['Mauve Cotton Saree', 'Peach Cotton Saree', 'Mint Green Cotton Saree'])
  assert.equal(rows[1].extra['Product Description'], 'A lovely peach saree with golden zari border.')
  // A saved draft keeps it, and text written again with the form's own name clears it.
  assert.equal(wizardFromSaved(JSON.parse(JSON.stringify(savedState({ designs: [done] })))).designs[0].textShade, 'Mauve')
  assert.equal(textPatch({ design: done, content: words, platforms: ['Meesho'], used: { Meesho }, baseColour: 'purple' }).textShade, '')
})
