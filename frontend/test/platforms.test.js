// New Catalogue with Meesho and Flipkart together: the fields shown and the rows each platform's file is made from.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blankDesign, flattenDesigns } from '../src/utils/designs.js'
import { allowedValue, formFields, overrideKey, platformRows, platformsNeedingOwn, setFieldValue } from '../src/utils/platforms.js'

const row = (header, extra = {}) => ({ header, source: 'row', options: [], ...extra })
const meesho = {
  id: 'm', marketplace: 'Meesho',
  columns: [
    { header: 'Product Name', source: 'row', rowField: 'productName', options: [] },
    { header: 'SKU ID', source: 'row', rowField: 'sku', options: [] },
    { header: 'Meesho Price', source: 'row', rowField: 'price', options: [] },
    ...[1, 2, 3, 4].map((n) => ({ header: `Image ${n}`, source: 'row', rowField: `image${n}`, options: [] })),
    row('Wrong/Defective Returns Price', { hasFormula: true }),
    row('Color', { options: ['Blue', 'Red', 'Maroon'], required: true }),
    row('Blouse Color', { options: ['Blue', 'Gold'] }),
    row('Product Description'),
    { header: 'Inventory', source: 'fixed', options: [] },
  ],
}
const flipkart = {
  id: 'f', marketplace: 'Flipkart',
  columns: [
    { header: 'Seller SKU ID', source: 'row', rowField: 'sku', options: [], maxLength: 64 },
    { header: 'Your selling price (INR)', source: 'row', rowField: 'price', options: [] },
    ...[1, 2, 3, 4, 5, 6].map((n) => ({ header: `Image ${n}`, source: 'row', rowField: `image${n}`, options: [] })),
    row('Color', { options: ['Blue', 'Gold', 'Red'], multi: true, required: true }),
    row('Brand Color'),
    row('Description'),
    row('Pattern', { options: ['Woven', 'Printed'] }),
  ],
}

const photos = (p, n) => Array.from({ length: n }, (_, i) => `https://x.test/${p}${i + 1}.jpg`)
const design = () => ({
  ...blankDesign(),
  productName: 'Blue Banarasi Saree',
  price: '899',
  mrp: '2499',
  extra: { 'Wrong/Defective Returns Price': '', 'Product Description': 'Blue saree with gold zari.', Description: 'Blue saree with gold zari.', Pattern: 'Woven' },
  colours: [
    { key: 'a', sku: 'BNR - BLUE 001', images: photos('blue', 6), extra: { Color: 'Blue', 'Blouse Color': 'Gold' } },
    { key: 'b', sku: 'BNR - RED 001', images: photos('red', 2), extra: { Color: 'Red', 'Blouse Color': 'Gold' } },
  ],
})

test('fields both templates have are typed once; the rest go to their own platform', () => {
  const f = formFields({ Meesho: meesho, Flipkart: flipkart })
  assert.deepEqual(f.shared.map((x) => [x.key, x.column.header, x.platforms]), [['color', 'Color', ['Meesho', 'Flipkart']], ['description', 'Description', ['Meesho', 'Flipkart']]])
  assert.deepEqual(f.only.Meesho.map((x) => x.column.header), ['Wrong/Defective Returns Price', 'Blouse Color'])
  assert.deepEqual(f.only.Flipkart.map((x) => x.column.header), ['Brand Color', 'Pattern'])
  // A shared dropdown offers both lists, takes several values if either does, and is required if either needs it.
  const color = f.shared[0]
  assert.deepEqual(color.column.options, ['Blue', 'Red', 'Maroon', 'Gold'])
  assert.equal(color.column.multi, true)
  assert.equal(color.column.required, true)
  // The description is kept under both templates' names.
  assert.deepEqual(setFieldValue(f.shared[1], {}, 'Nice saree'), { 'Product Description': 'Nice saree', Description: 'Nice saree' })

  // One platform alone: every field is its own, as on the one-platform screen.
  const alone = formFields({ Meesho: meesho, Flipkart: null })
  assert.deepEqual(alone.shared, [])
  assert.deepEqual(alone.only.Meesho.map((x) => x.column.header), ['Wrong/Defective Returns Price', 'Color', 'Blouse Color', 'Product Description'])
})

test('one platform alone: the rows are exactly what the one-platform screen sent', () => {
  // What the one-platform screen had typed: only that template's fields.
  const forMeesho = { ...design(), extra: { 'Wrong/Defective Returns Price': '', 'Product Description': 'Blue saree with gold zari.' } }
  forMeesho.colours = forMeesho.colours.map((c) => ({ ...c, images: c.images.slice(0, 4) }))
  assert.deepEqual(platformRows([forMeesho], 'Meesho', meesho), flattenDesigns([forMeesho]).rows)

  const forFlipkart = { ...design(), extra: { Description: 'Blue saree with gold zari.', Pattern: 'Woven' }, colours: design().colours.map((c) => ({ ...c, extra: { Color: c.extra.Color } })) }
  assert.deepEqual(platformRows([forFlipkart], 'Flipkart', flipkart), flattenDesigns([forFlipkart]).rows)
})

test('together: same SKUs, photos and design code; each platform gets only its own fields and photo count', () => {
  const d = design()
  const m = platformRows([d], 'Meesho', meesho, { separatePrice: true })
  const f = platformRows([d], 'Flipkart', flipkart, { separatePrice: true })
  assert.deepEqual(m.map((r) => r.sku), ['BNR - BLUE 001', 'BNR - RED 001'])
  assert.deepEqual(f.map((r) => r.sku), m.map((r) => r.sku))
  assert.deepEqual(f.map((r) => r.group), ['BNR - BLUE 001', 'BNR - BLUE 001'])
  assert.deepEqual(m.map((r) => r.group), f.map((r) => r.group))
  // Meesho takes 4 photos, Flipkart 6: the same photos, in the same order.
  assert.deepEqual(m[0].images, photos('blue', 4))
  assert.deepEqual(f[0].images, photos('blue', 6))
  assert.deepEqual(Object.keys(m[0].extra).sort(), ['Blouse Color', 'Color', 'Product Description', 'Wrong/Defective Returns Price'])
  assert.deepEqual(Object.keys(f[0].extra).sort(), ['Color', 'Description', 'Pattern'])
  // The description names each colour's own colours, on both platforms.
  assert.equal(m[1].extra['Product Description'], 'Red saree with gold zari.')
  assert.equal(f[1].extra.Description, 'Red saree with gold zari.')
  assert.equal(f[1].productName, 'Red Banarasi Saree')
})

test('Flipkart price: the Meesho price unless typed separately', () => {
  const d = design()
  assert.deepEqual(platformRows([d], 'Flipkart', flipkart, { separatePrice: true }).map((r) => [r.price, r.mrp]), [['899', '2499'], ['899', '2499']])
  const own = { ...d, fSame: false, fPrice: '949', fMrp: '2599' }
  assert.deepEqual(platformRows([own], 'Flipkart', flipkart, { separatePrice: true })[0].price, '949')
  assert.deepEqual(platformRows([own], 'Flipkart', flipkart, { separatePrice: true })[0].mrp, '2599')
  assert.equal(platformRows([own], 'Meesho', meesho, { separatePrice: true })[0].price, '899')
  // Flipkart alone: its price is the main price.
  assert.equal(platformRows([own], 'Flipkart', flipkart)[0].price, '899')
})

test('a shared value not in one platform\'s list gets that platform\'s own value', () => {
  const color = formFields({ Meesho: meesho, Flipkart: flipkart }).shared[0]
  assert.equal(allowedValue(color.links[1].column, 'Blue::Gold'), true)
  assert.equal(allowedValue(color.links[1].column, 'Maroon'), false)
  const d = design()
  d.colours[0].extra = { Color: 'Maroon', [overrideKey('Flipkart', 'Color')]: 'Red' }
  assert.deepEqual(platformsNeedingOwn(color, d.colours[0].extra).map((l) => l.platform), ['Flipkart'])
  assert.equal(platformRows([d], 'Meesho', meesho)[0].extra.Color, 'Maroon')
  assert.equal(platformRows([d], 'Flipkart', flipkart)[0].extra.Color, 'Red')
  // Once the shared value is allowed again, the old own value is not used.
  d.colours[0].extra.Color = 'Blue'
  assert.equal(platformRows([d], 'Flipkart', flipkart)[0].extra.Color, 'Blue')
  // The own value is never sent under its "@Flipkart/…" name.
  assert.ok(!Object.keys(platformRows([d], 'Flipkart', flipkart)[0].extra).some((k) => k.startsWith('@')))
})

test('a shade Flipkart\'s list doesn\'t have goes into Brand Color, unless something is typed there', () => {
  const colour = (extra) => [{ ...design(), colours: [{ key: 'a', sku: 'A 001', images: [], extra }] }]
  const sent = (extra) => platformRows(colour(extra), 'Flipkart', flipkart)[0].extra
  const near = { Color: 'Maroon', [overrideKey('Flipkart', 'Color')]: 'Red' }
  assert.deepEqual([sent(near).Color, sent(near)['Brand Color']], ['Red', 'Maroon'])
  assert.equal(sent({ ...near, 'Brand Color': 'Wine' })['Brand Color'], 'Wine')
  assert.equal('Brand Color' in sent({ Color: 'Blue' }), false) // as before: the file fills it from Color
  assert.equal('Brand Color' in sent({ ...near, Color: 'Blue' }), false) // an old nearest colour that no longer counts
  assert.deepEqual(platformRows(colour(near), 'Meesho', meesho)[0].extra.Color, 'Maroon')
})
