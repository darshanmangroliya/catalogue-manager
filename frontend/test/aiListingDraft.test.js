// "Use in Catalogue": what the draft holds, and just as important, what it leaves empty.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildDraft, orderedPhotos, transferIssues } from '../src/aiListing/toDraft.js'
import { platformRows } from '../src/utils/platforms.js'
import { STEP, wizardFromSaved } from '../src/utils/wizard.js'

const col = (header, patch = {}) => ({ header, source: 'row', options: [], ...patch })
const images = (n) => Array.from({ length: n }, (_, i) => col(`Image ${i + 1}`, { rowField: `image${i + 1}` }))
const meesho = { id: 'tm', marketplace: 'Meesho', columns: [col('Product Name', { rowField: 'productName' }), col('SKU ID', { rowField: 'sku' }), ...images(4), col('Color', { required: true }), col('Product Description'), col('Saree Fabric', { source: 'category' }), col('GST %', { source: 'fixed', fixedValue: '5' })] }
const flipkart = { id: 'tf', marketplace: 'Flipkart', columns: [col('Seller SKU ID', { rowField: 'sku' }), ...images(6), col('Color'), col('Description'), col('Search Keywords', { source: 'category', multi: true }), col('Key Features', { multi: true }), col('Fabric', { source: 'category' })] }
const photos = [{ url: 'https://x/pallu.jpg', role: 'pallu' }, { url: 'https://x/front.jpg', role: 'front' }, { url: 'https://x/a.jpg', role: 'other' }, { url: 'https://x/b.jpg', role: 'other' }, { url: 'https://x/c.jpg', role: 'other' }]
const content = {
  meesho: { productName: 'Blue Saree with Gold Border', description: 'Meesho words.', highlights: ['H1'], searchKeywords: ['m1'] },
  flipkart: { title: 'Festive Blue Saree', description: 'Flipkart words.', keyFeatures: ['K1', '', ' K2 '], searchKeywords: ['1', '2', '3', '4', '5', '6'] },
}
const account = { id: 'a1' }
const build = (marketplace, template) => buildDraft({ content, photos, marketplace, account, template })

test('Meesho: only the name, description and photos are filled', () => {
  const { state, summary, name } = build('Meesho', meesho)
  const [d] = state.designs
  assert.equal(d.productName, 'Blue Saree with Gold Border')
  assert.deepEqual(d.extra, { 'Product Description': 'Meesho words.' })
  assert.deepEqual([d.price, d.mrp, d.colours[0].sku], ['', '', ''])
  assert.deepEqual(d.colours[0].extra, {})
  assert.deepEqual(d.colours[0].images, ['https://x/front.jpg', 'https://x/pallu.jpg', 'https://x/a.jpg', 'https://x/b.jpg']) // front first, 4 fit
  assert.equal(state.categoryId, '')
  assert.deepEqual([state.platforms, state.accountIds, state.types.Meesho, state.types.Flipkart, state.templateIds], [['Meesho'], ['a1'], 'new', '', { Meesho: 'tm' }])
  assert.deepEqual(summary, { step: STEP.sarees, platforms: ['Meesho'], types: { Meesho: 'new' }, accountIds: ['a1'], sarees: 1 })
  assert.equal(name, 'AI: Blue Saree with Gold Border (Meesho)')
  assert.ok(!('draftId' in state))
})

test('Flipkart: description, keywords and key features; no name, because its file has no title column', () => {
  const { state } = build('Flipkart', flipkart)
  const [d] = state.designs
  assert.equal(d.productName, '')
  assert.deepEqual(d.extra, { Description: 'Flipkart words.', 'Search Keywords': '1::2::3::4::5', 'Key Features': 'K1::K2' })
  assert.equal(d.colours[0].images.length, 5)
  const plain = buildDraft({ content, photos, marketplace: 'Flipkart', account, template: { ...flipkart, columns: flipkart.columns.filter((c) => !/Keywords|Features/.test(c.header)) } })
  assert.deepEqual(plain.state.designs[0].extra, { Description: 'Flipkart words.' })
})

test('the wizard opens the draft as it is, and its rows are the ones the same text typed by hand gives', () => {
  for (const [m, t] of [['Meesho', meesho], ['Flipkart', flipkart]]) {
    const { state } = build(m, t)
    const w = wizardFromSaved(JSON.parse(JSON.stringify(state)))
    const { key, ...design } = w.designs[0]
    const text = m === 'Meesho' ? content.meesho : content.flipkart
    const typed = { productName: m === 'Meesho' ? text.productName : '', price: '', mrp: '', extra: m === 'Meesho' ? { 'Product Description': text.description } : { Description: text.description, 'Search Keywords': '1::2::3::4::5', 'Key Features': 'K1::K2' }, colours: [{ key: 'k', sku: '', images: orderedPhotos(photos).slice(0, m === 'Meesho' ? 4 : 6), extra: {} }] }
    assert.deepEqual(platformRows([design], m, t), platformRows([typed], m, t))
  }
})

test('each marketplace gets its own text', () => {
  assert.notEqual(build('Meesho', meesho).state.designs[0].extra['Product Description'], build('Flipkart', flipkart).state.designs[0].extra.Description)
})

test('what is missing is said before the button works', () => {
  const ok = { content, photos, marketplace: 'Meesho', account, template: meesho }
  assert.deepEqual(transferIssues(ok), [])
  assert.match(transferIssues({ ...ok, marketplace: '' })[0], /Pick Meesho or Flipkart/)
  assert.match(transferIssues({ ...ok, account: null }).join(), /seller account/)
  assert.match(transferIssues({ ...ok, template: null }).join(), /Platform Templates/)
  assert.match(transferIssues({ ...ok, content: {} }).join(), /product name.*description/)
  const short = { ...meesho, columns: meesho.columns.map((c) => (c.header === 'Product Description' ? { ...c, maxLength: 5 } : c)) }
  assert.match(transferIssues({ ...ok, template: short }).join(), /to 5 characters/)
})
