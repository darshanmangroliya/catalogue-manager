import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brandsNamed, wordSwaps } from '../src/utils/meeshoWords.js'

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
