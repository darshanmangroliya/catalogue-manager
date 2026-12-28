// One saree design in several colours (New Catalogue): what is sent on Save.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addColour, blankDesign, copySku, countSarees, designsFromDraft, flattenDesigns, isColourField, listingPerPhoto, swapColourNames } from '../src/utils/designs.js'

const design = (over = {}) => ({ ...blankDesign(), productName: 'Royal Peacock Saree', price: '809', mrp: '1999', extra: { 'Wrong/Defective Returns Price': '780' }, ...over })

test('colour fields are the saree, blouse and brand colours', () => {
  assert.deepEqual(['Color', 'Blouse Color', 'Brand Color', 'Colour', 'Saree Fabric', 'Wrong/Defective Returns Price'].map(isColourField), [true, true, true, true, false, false])
})

test('each colour becomes its own saree with the design details, sharing one design code', () => {
  const d = design({
    colours: [
      { key: 'a', sku: 'MORLO-BLUE', images: ['https://x/blue.jpg'], extra: { Color: 'Blue', 'Blouse Color': 'Gold' } },
      { key: 'b', sku: 'MORLO-RED', images: ['https://x/red.jpg'], extra: { Color: 'Red', 'Blouse Color': 'Green' } },
    ],
  })
  const single = design({ productName: 'Other', colours: [{ key: 'c', sku: 'SOLO-1', images: [], extra: { Color: 'Pink' } }] })
  const { rows, place } = flattenDesigns([d, single])
  assert.equal(rows.length, 3)
  assert.deepEqual(rows.map((r) => r.sku), ['MORLO-BLUE', 'MORLO-RED', 'SOLO-1'])
  assert.deepEqual(rows.map((r) => r.group), ['MORLO-BLUE', 'MORLO-BLUE', '']) // one colour: no group
  assert.deepEqual(rows[1], {
    sku: 'MORLO-RED', productName: 'Royal Peacock Saree', price: '809', mrp: '1999', images: ['https://x/red.jpg'],
    extra: { 'Wrong/Defective Returns Price': '780', Color: 'Red', 'Blouse Color': 'Green' },
    group: 'MORLO-BLUE', where: 'design 1, colour 2',
  })
  assert.equal(rows[2].where, 'design 2')
  assert.deepEqual(place, [{ d: 0, c: 0 }, { d: 0, c: 1 }, { d: 1, c: 0 }])
  assert.equal(countSarees([d, single]), 3)
})

test('a colour value typed on the design, or a design value on a colour, is not mixed in', () => {
  const d = design({ extra: { Color: 'Stale', 'Saree Fabric': 'Silk' }, colours: [{ key: 'a', sku: 'A', images: [], extra: { Color: 'Blue', 'Saree Fabric': 'Stale' } }] })
  assert.deepEqual(flattenDesigns([d]).rows[0].extra, { 'Saree Fabric': 'Silk', Color: 'Blue' })
})

test('adding a colour gives a blank SKU, colours and photos, keeping the design details', () => {
  const d = addColour(design())
  assert.equal(d.colours.length, 2)
  assert.deepEqual([d.colours[1].sku, d.colours[1].images, d.colours[1].extra], ['', [], {}])
  assert.notEqual(d.colours[0].key, d.colours[1].key)
  assert.equal(d.productName, 'Royal Peacock Saree')
})

test('an older saved draft (one saree per row) becomes one design per saree', () => {
  const ds = designsFromDraft({ rows: [{ key: 'r1', sku: 'S-1', productName: 'P', price: '900', mrp: '2000', images: ['https://x/1.jpg'], extra: { Color: 'Blue', 'Wrong/Defective Returns Price': '870' } }] })
  assert.equal(ds.length, 1)
  assert.deepEqual([ds[0].productName, ds[0].price, ds[0].extra], ['P', '900', { 'Wrong/Defective Returns Price': '870' }])
  assert.deepEqual([ds[0].colours[0].sku, ds[0].colours[0].images, ds[0].colours[0].extra], ['S-1', ['https://x/1.jpg'], { Color: 'Blue' }])
  assert.equal(designsFromDraft({}).length, 1)
  assert.equal(designsFromDraft({ designs: [{ productName: 'Q', colours: [] }] })[0].colours.length, 1)
})

test('the description written for colour 1 names each colour’s own saree and blouse colours', async () => {
  const { swapColourNames } = await import('../src/utils/designs.js')
  const c1 = { Color: 'Navy Blue', 'Blouse Color': 'Pink' }
  const text = 'Navy Blue Dot Square saree with a contrast pink blouse. NAVY BLUE looks rich. Blueberry stays.'
  assert.equal(swapColourNames(text, c1, { Color: 'Maroon', 'Blouse Color': 'Gold' }),
    'Maroon Dot Square saree with a contrast gold blouse. MAROON looks rich. Blueberry stays.')
  // Saree and blouse colours swapped between colours: done in one go, not twice.
  assert.equal(swapColourNames('Blue saree, Red blouse', { Color: 'Blue', 'Blouse Color': 'Red' }, { Color: 'Red', 'Blouse Color': 'Blue' }), 'Red saree, Blue blouse')
  // Longer names first: "Blue" alone doesn't break "Navy Blue".
  assert.equal(swapColourNames('Navy Blue with Blue border', { Color: 'Navy Blue', 'Blouse Color': 'Blue' }, { Color: 'Green', 'Blouse Color': 'Gold' }), 'Green with Gold border')
  // Flipkart: several colours in one cell, the first is the saree colour.
  assert.equal(swapColourNames('A Blue saree', { Color: 'Blue::Gold' }, { Color: 'Red::Gold' }), 'A Red saree')
  // Nothing to swap: unchanged.
  assert.equal(swapColourNames('Plain text', c1, {}), 'Plain text')
  assert.equal(swapColourNames('', c1, { Color: 'Red' }), '')
})

test('on Save, colour 1 keeps the name and description as written and the others get theirs', () => {
  const d = design({
    productName: 'Dot Square Navy Blue Georgette Saree',
    extra: { 'Product Description': 'Navy Blue saree with pink blouse' },
    colours: [
      { key: 'a', sku: 'DS-NAVY', images: [], extra: { Color: 'Navy Blue', 'Blouse Color': 'Pink' } },
      { key: 'b', sku: 'DS-RED', images: [], extra: { Color: 'Red', 'Blouse Color': 'Black' } },
    ],
  })
  const { rows } = flattenDesigns([d])
  assert.deepEqual(rows.map((r) => r.extra['Product Description']), ['Navy Blue saree with pink blouse', 'Red saree with black blouse'])
  assert.deepEqual(rows.map((r) => r.productName), ['Dot Square Navy Blue Georgette Saree', 'Dot Square Red Georgette Saree'])
})

test('one listing per photo: each other photo goes first, the rest keep their order, SKUs count on from the first', () => {
  const P = (n) => `https://x/${n}.jpg`
  const d = design({ colours: [
    { key: 'a', sku: 'DOT SQUARE - BLACK 001', images: [P(1), P(2), P(3), P(4)], extra: { Color: 'Red' } },
    { key: 'b', sku: 'dot square - black 003', images: [P(9)], extra: { Color: 'Blue' } },
  ] })
  const out = listingPerPhoto([d], 0, 0)
  const cs = out[0].colours
  // 003 is already on the page (letter case ignored), so it is skipped.
  assert.deepEqual(cs.map((c) => c.sku), ['DOT SQUARE - BLACK 001', 'DOT SQUARE - BLACK 002', 'DOT SQUARE - BLACK 004', 'DOT SQUARE - BLACK 005', 'dot square - black 003'])
  assert.deepEqual(cs.slice(0, 4).map((c) => c.images.map((u) => u.slice(-5, -4)).join('')), ['1234', '2134', '3124', '4123'])
  assert.deepEqual(cs.slice(0, 4).map((c) => c.extra.Color), ['Red', 'Red', 'Red', 'Red'])
  assert.equal(new Set(cs.map((c) => c.key)).size, 5)
  // The first photo of every listing is different, so the duplicate check lets them through.
  assert.equal(new Set(cs.map((c) => c.images[0])).size, 5)
  assert.equal(d.colours.length, 2) // the original list is not changed
})

test('copy SKUs: a number at the end counts on and keeps its zeros, otherwise -2, -3 …', () => {
  assert.deepEqual([1, 2, 3].map((n) => copySku('DOT SQUARE - BLACK 001', n)), ['DOT SQUARE - BLACK 002', 'DOT SQUARE - BLACK 003', 'DOT SQUARE - BLACK 004'])
  assert.equal(copySku('A1', 1), 'A2')
  assert.equal(copySku('RED 099', 1), 'RED 100')
  assert.equal(copySku('MORLO-RED', 1), 'MORLO-RED-2')
  assert.equal(copySku('MORLO-RED', 3), 'MORLO-RED-4')
  // Cut to fit the SKU length limit.
  assert.equal(copySku('ABCDEFGH', 1, 8), 'ABCDEF-2')
})

test('text with the real shade of Brand Color gets each other colour\'s own shade', () => {
  const swap = (from, to) => swapColourNames('Rama saree with a rama pallu', from, to)
  const rama = { Color: 'Green', 'Brand Color': 'Rama' }
  assert.equal(swap(rama, { Color: 'Light Green', 'Brand Color': 'Mint Green' }), 'Mint Green saree with a mint green pallu')
  assert.equal(swap(rama, { Color: 'Red' }), 'Red saree with a red pallu')
  assert.equal(swapColourNames('Blue saree', { Color: 'Blue' }, { Color: 'Orange', 'Brand Color': 'Peach' }), 'Peach saree')
  assert.equal(swapColourNames('Blue saree', { Color: 'Blue' }, { Color: 'Red' }), 'Red saree')
})
