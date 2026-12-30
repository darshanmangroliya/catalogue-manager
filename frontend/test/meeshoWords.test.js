import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brandsNamed, replaceWords, wordSwaps } from '../src/utils/meeshoWords.js'

const words = [{ word: 'navy blue', instead: 'dark blue' }, { word: 'navy', instead: 'dark blue' }, { word: 'next', instead: 'upcoming' }, { word: 'desi', instead: '' }]
const design = (productName, extra = {}) => ({ productName, extra, colours: [{ sku: 'A', images: [], extra: { Color: 'Red' } }, { sku: 'B', images: [], extra: { Color: 'Navy Blue' } }] })

test('shows what the Meesho file says instead, also for the other colours', () => {
  assert.deepEqual(wordSwaps([design('Red Saree', { 'Product Description': 'Your next red saree.', Description: 'A desi saree.' })], words), [
    { word: 'next', instead: 'upcoming', sarees: 2 },
    { word: 'navy blue', instead: 'dark blue', sarees: 1 },
  ])
  assert.deepEqual(wordSwaps([design('Context saree')], words.slice(2)), [])
  assert.deepEqual(wordSwaps([design('Next saree')], []), [])
})

test('finds brands of the template list, but not names that only describe a saree', () => {
  const brands = ['Georgette Saree', 'Moon Queen', 'Looks', 'W', 'Khadi']
  assert.deepEqual(brandsNamed('This georgette saree looks good for a moon queen.', brands), ['looks', 'moon queen'])
  assert.deepEqual(brandsNamed('A khadi saree', brands), [])
  assert.deepEqual(brandsNamed('Any text', []), [])
})

test('the final text: Meesho gets its replaced words and own colour, Flipkart the text as typed', async () => {
  const { finalTexts } = await import('../src/utils/meeshoWords.js')
  const used = {
    Meesho: { id: 'm', columns: [{ header: 'Product Name', source: 'row', rowField: 'productName' }, { header: 'Product Description', source: 'row' }] },
    Flipkart: { id: 'f', columns: [{ header: 'Description', source: 'row' }] },
  }
  const d = { productName: 'Red Saree', extra: { 'Product Description': 'A red saree.', Description: 'A red saree.' }, colours: [{ extra: { Color: 'Red' } }, { extra: { Color: 'Aqua Blue' } }] }
  const [red, aqua] = finalTexts({ design: d, used, words: [{ word: 'aqua', instead: 'rama' }] })
  assert.deepEqual(red.texts, [{ marketplaces: ['Meesho', 'Flipkart'], title: 'Red Saree', description: 'A red saree.' }])
  assert.deepEqual(aqua.texts, [
    { marketplaces: ['Meesho'], title: 'Rama Blue Saree', description: 'A rama blue saree.' },
    { marketplaces: ['Flipkart'], title: null, description: 'A aqua blue saree.' },
  ])
})

test('a phrase Meesho writes with an underscore is found as it is typed', () => {
  for (const word of ['elegant accessories', 'Elegant_Accessories']) {
    const list = [{ word, instead: 'matching accessories' }]
    assert.equal(replaceWords('Pair with elegant accessories or Elegant-Accessories.', list), 'Pair with matching accessories or Matching accessories.')
    assert.deepEqual(wordSwaps([design('Red Saree', { 'Product Description': 'With elegant accessories.' })], list), [{ word: 'elegant accessories', instead: 'matching accessories', sarees: 2 }])
  }
})
