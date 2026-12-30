// Best seller style on New Catalogue: the order of a title that sells well, with this saree's own details.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EXAMPLES, readStyle, replacedByStyle, stylePatch, textsAfter, writeInStyle } from '../src/utils/bestSellerStyle.js'

const DESC = 'Product Description'
const saved = {
  Blouse: 'Running Blouse', Border: 'Zari', 'Border Width': 'Big Border', 'Print or Pattern Type': 'Peacock', Pattern: 'Zari Woven', 'Saree Fabric': 'Soft Silk', Type: 'Kanjeevaram',
  'Blouse Length Size': '0.8', 'Saree Length Size': '5.5', Occasion: 'Party',
}
const template = {
  id: 'ms', marketplace: 'Meesho',
  columns: [
    { header: 'Product Name', source: 'row', rowField: 'productName' }, { header: 'Color', source: 'row' }, { header: 'Blouse Color', source: 'row' }, { header: DESC, source: 'row' },
    ...Object.keys(saved).map((header) => ({ header, source: 'category' })),
  ],
}
const category = (more = {}) => ({ presets: [{ template: 'ms', values: { ...saved, ...more } }] })
const design = (...colours) => ({ productName: '', extra: {}, colours: colours.map(([Color, blouse]) => ({ extra: { Color, 'Blouse Color': blouse } })) })
const [morlo006, morlo001] = EXAMPLES.map((e) => e.title)
const write = (options) => writeInStyle({ example: morlo006, used: { Meesho: template }, category: category(), ...options })
const insert = (d, texts, edits = {}) => stylePatch({ design: d, texts, title: texts[0].title, description: texts[0].description, headers: [DESC], withName: true, ...edits })

test('reads the order of both first examples, and refuses a title with no parts', () => {
  assert.deepEqual(readStyle(morlo006).order, ['type', 'fabric', 'saree', 'design', 'work', 'border', 'blouse', 'colour', 'occasion'])
  assert.deepEqual(readStyle(morlo001).order, ['design', 'type', 'fabric', 'saree', 'work'])
  assert.equal(readStyle('Nice saree'), null)
  assert.equal(readStyle(''), null)
})

test('writes the title in the order of each example', () => {
  const d = design(['Cream', 'Green'])
  assert.equal(write({ design: d }).texts[0].title, 'Kanjeevaram-style Soft Silk Saree Peacock Zari Woven Big Border with Contrast Blouse (Cream & Green) | Party Wear')
  assert.equal(write({ design: d, example: morlo001 }).texts[0].title, 'Peacock Kanjeevaram-style Soft Silk Saree with Zari Woven Design (Cream & Green)')
  // With the same words typed as in 006, it gives 006's own title.
  assert.equal(write({ design: d, edits: { type: 'Kanjivaram' } }).texts[0].title, morlo006)
})

test('never says a border, zari, blouse or occasion the saree does not have', () => {
  const plain = category({ Border: 'No Border', 'Border Width': 'No', 'Print or Pattern Type': 'Solid', Pattern: 'Solid', Blouse: 'Without Blouse', Occasion: '', Type: 'No Type', 'Saree Fabric': 'Cotton' })
  const { texts } = write({ design: design(['Red', '']), category: plain })
  assert.equal(texts[0].title, 'Cotton Saree (Red)')
  assert.doesNotMatch(texts[0].description, /border|zari|peacock|silk|pallu|party/i)
  assert.match(texts[0].description, /without a blouse piece/)
})

test('the description has the same facts, and none of the words Meesho refused before', () => {
  const { description } = write({ design: design(['Cream', 'Green']) }).texts[0]
  assert.match(description, /^This cream Kanjeevaram-style soft silk saree has a peacock zari woven design and a big border\. It comes with a 0\.8 m contrast green running blouse attached to the saree\. The saree is 5\.5 m long\./)
  assert.doesNotMatch(description, /\b(care|next|an|pallu)\b/i)
  assert.ok(description.length >= 250)
})

test('body colour: a cream saree in many border colours; a colour that is cream itself is named once', () => {
  const d = design(['Purple', 'Purple'], ['Maroon', 'Maroon'], ['Cream', 'Green'])
  const { texts } = write({ design: d, body: 'Cream' })
  const after = textsAfter(d, insert(d, texts), [DESC])
  assert.deepEqual(after.map((t) => t.title.match(/\((.*)\)/)[1]), ['Cream & Purple', 'Cream & Maroon', 'Cream'])
  assert.deepEqual(after.map((t) => t.description), texts.map((t) => t.description))
})

test('a colour with no blouse colour never gets the first colour\'s', () => {
  const d = design(['Cream', 'Green'], ['Pink', ''])
  const { texts } = write({ design: d })
  assert.doesNotMatch(texts[0].title, /Contrast/)
  const after = textsAfter(d, insert(d, texts), [DESC])
  assert.doesNotMatch(`${after[1].title} ${after[1].description}`, /green|cream/i)
})

test('an edited title goes to every colour, and replaces an older name of a colour', () => {
  const d = design(['Cream', 'Green'], ['Pink', 'Blue'])
  d.productName = 'Old name'
  d.colours[1].text = { colour: 'Pink', productName: 'Pink old name', extra: { 'Search Keywords': 'pink saree' }, append: {} }
  const { texts } = write({ design: d })
  const patch = insert(d, texts, { title: 'Soft Silk Saree (Cream & Green) New Design' })
  assert.equal(textsAfter(d, patch, [DESC])[1].title, 'Soft Silk Saree (Pink & Blue) New Design')
  assert.equal(patch.colours[1].text.extra['Search Keywords'], 'pink saree')
  assert.deepEqual(replacedByStyle(d, patch, [DESC]), ['product name', 'names of the other colours'])
})

test('a short limit drops whole parts, never the colours', () => {
  const { title } = write({ design: design(['Cream', 'Green']), limits: { name: 80 } }).texts[0]
  assert.ok(title.length <= 80)
  assert.match(title, /\(Cream & Green\)$/)
})
