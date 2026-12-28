// Listing Audit of a live Meesho listing: reads a saved meesho.com product page and checks it on what moves a saree
// on Meesho; the competitor comparison runs on Meesho pages too.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { auditMeeshoLive, draftAsMeeshoPage, meeshoAuditText, readMeeshoHtml } from '../src/utils/meeshoLiveAudit.js'
import { compareCompetitors } from '../src/utils/liveListingAudit.js'

class Parser { parseFromString(html) { return new JSDOM(html).window.document } }
const read = (html) => readMeeshoHtml(html, Parser)

const photo = (k) => `https://images.meesho.com/images/products/412345/ab${k}cd_512.webp`
const details = (extra = '') => [
  'Name : Maroon Art Silk Zari Woven Banarasi Saree',
  'Saree Fabric : Art Silk',
  'Blouse : Running Blouse',
  'Blouse Fabric : Art Silk',
  'Pattern : Zari Woven',
  'Net Quantity (N) : Single',
  'Occasion : Party',
  'Color : Maroon',
  'Sizes : Free Size (Saree Length Size: 5.5 m, Blouse Length Size: 0.8 m)',
  'Country of Origin : India',
  extra,
].join('\n')

// Shaped like a page saved from meesho.com: Next.js data in __NEXT_DATA__, the product somewhere deep inside.
const nextPage = ({ name = 'Maroon Art Silk Zari Woven Banarasi Saree with Running Blouse | Party Wear', price = 649, mrp = 1599, photos = 4, desc = details('Soft art silk saree with zari woven border, 5.5 m saree and 0.8 m running blouse. Dry clean only.'), reviews = [], summary = { average_rating: 4.2, rating_count: 1234, review_count: 210 }, stock = true } = {}) => {
  const data = { props: { pageProps: { initialState: { product: { details: { data: {
    product_id: 'p1', catalog_id: 412345, name, price, mrp_details: { mrp }, description: desc, in_stock: stock,
    images: Array.from({ length: photos }, (_, k) => photo(k)),
    review_summary: { data: summary },
    suppliers: [{ name: 'TRENDSPHERE', average_rating: 4.1 }],
  } }, reviews: { data: reviews } } } } } }
  return `<!DOCTYPE html><html><head><title>${name} | Meesho</title><link rel="canonical" href="https://www.meesho.com/x/p/abc"></head>
<body><div id="__next"><h1>${name}</h1><img src="${photo(0)}"></div>
<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></body></html>`
}

test('reads name, price, MRP, rating, photos, details and description from the Next.js data', () => {
  const p = read(nextPage())
  assert.equal(p.market, 'Meesho')
  assert.equal(p.title, 'Maroon Art Silk Zari Woven Banarasi Saree with Running Blouse | Party Wear')
  assert.equal(p.price, 649)
  assert.equal(p.mrp, 1599)
  assert.equal(p.discount, 59)
  assert.equal(p.rating, 4.2)
  assert.equal(p.ratings, 1234)
  assert.equal(p.reviews, 210)
  assert.equal(p.images, 4)
  assert.equal(p.specs['Saree Fabric'], 'Art Silk')
  assert.equal(p.specs.Blouse, 'Running Blouse')
  assert.equal(p.specs['Saree Length Size'], '5.5 m')
  assert.equal(p.specs['Blouse Length Size'], '0.8 m')
  assert.ok(!('Name' in p.specs) && !('Country of Origin' in p.specs))
  assert.match(p.description, /^Soft art silk saree/)
  assert.equal(p.url, 'https://www.meesho.com/x/p/abc')
  assert.equal(p.unavailable, false)
  assert.equal(p.seller, 'TRENDSPHERE')
  assert.equal(p.sellerRating, 4.1)
})

test('falls back to the page text when there is no Next.js data', () => {
  const html = `<html><head><title>Georgette Printed Saree | Meesho</title></head><body>
<h1>Georgette Printed Saree</h1>
<div><span>₹399</span> <span>₹999</span> <span>60% off</span></div>
<div><span>3.6</span><span>★</span> <span>88 Ratings, 12 Reviews</span></div>
<img src="${photo(1)}"><img src="${photo(1).replace('_512', '_128')}"><img src="${photo(2)}">
<div><p>Product Details</p><p>Saree Fabric : Georgette</p><p>Pattern : Printed</p><p>Blouse : Separate Blouse Piece</p></div>
<div>Sold By <span>LUXARO</span> <span>View Shop</span></div>
</body></html>`
  const p = read(html)
  assert.equal(p.title, 'Georgette Printed Saree')
  assert.equal(p.price, 399)
  assert.equal(p.mrp, 999)
  assert.equal(p.rating, 3.6)
  assert.equal(p.ratings, 88)
  assert.equal(p.reviews, 12)
  assert.equal(p.images, 2) // the same photo at two sizes counts once
  assert.deepEqual(p.specs, { 'Saree Fabric': 'Georgette', Pattern: 'Printed', Blouse: 'Separate Blouse Piece' })
  assert.equal(p.seller, 'LUXARO')
})

test('a well-filled listing scores well; the audit names the fixes for a weak one', () => {
  const good = auditMeeshoLive(read(nextPage()))
  assert.ok(good.score >= 70, `score ${good.score}: ${good.issues.map((i) => i.message).join(' | ')}`)
  assert.ok(!good.issues.some((i) => i.severity === 'Critical'))

  const weak = auditMeeshoLive(read(nextPage({
    name: 'Cotton Saree Trending', photos: 2, desc: details(), summary: { average_rating: 3.4, rating_count: 40, review_count: 5 },
    reviews: [{ rating: 2, comments: 'Colour is different from the photo, very dull' }, { rating: 1, comments: 'Very thin and transparent cloth' }],
    stock: false,
  })))
  const text = weak.issues.map((i) => `${i.severity}: ${i.message}`).join('\n')
  assert.match(text, /Critical: The product name says “cotton” but Saree Fabric is Art Silk/)
  assert.match(text, /High: The product name has “Trending”/)
  assert.match(text, /High: Only 2 photos/)
  assert.match(text, /Critical: The rating is 3\.4/)
  assert.match(text, /Buyers say: colour different from the photo/)
  assert.match(text, /Buyers say: fabric thin, see-through or cheap/)
  assert.match(text, /Critical: The page says the saree is out of stock/)
  assert.match(text, /No description of your own/)
  assert.ok(weak.actions.some((a) => /daylight/.test(a)))
  assert.equal(weak.suggestedName, 'Maroon Art Silk Zari Woven Saree with Running Blouse | Party Wear')
  assert.ok(weak.score < 40)
  assert.match(meeshoAuditText(read(nextPage()), good), /^Meesho Listing Audit: Maroon Art Silk/)
})

test('competitor comparison on Meesho pages: no Flipkart-only rows, price gap advice, their complaints', () => {
  const mine = read(nextPage({ price: 799 }))
  const rival1 = read(nextPage({ name: 'Art Silk Banarasi Zari Woven Kanjivaram Style Saree with Blouse', price: 599, photos: 5, reviews: [{ rating: 2, comments: 'blouse piece is missing in the parcel' }] }))
  const rival2 = read(nextPage({ name: 'Banarasi Kanjivaram Style Art Silk Saree', price: 629 }))
  const cmp = compareCompetitors(mine, [rival1, rival2], { market: 'Meesho' })
  assert.equal(cmp.market, 'Meesho')
  const labels = cmp.table.map((r) => r.label)
  assert.ok(!labels.includes('Highlights') && !labels.includes('Units sold'))
  assert.ok(labels.includes('Price') && labels.includes('Photos'))
  assert.ok(cmp.missingKeywords.includes('kanjivaram'))
  assert.ok(cmp.gaps.some((g) => /Price Recommendation/.test(g) && /₹599/.test(g)))
  assert.ok(cmp.gaps.some((g) => /product name and the description/.test(g)))
  assert.ok(cmp.painPoints.some((p) => p.name === 'Blouse piece missing or poor'))
})

test('a design on New Catalogue is shaped like a Meesho page for the comparison', () => {
  const template = { id: 'ms', marketplace: 'Meesho', columns: [
    { header: 'Product Name', source: 'row', rowField: 'productName' },
    { header: 'Saree Fabric', source: 'category', options: ['Art Silk'] },
    { header: 'Meesho Price', source: 'row', rowField: 'price' },
    { header: 'Product Description', source: 'row' },
    { header: 'Image 1 (Front)', source: 'row' },
  ] }
  const category = { presets: [{ template: 'ms', values: { 'Saree Fabric': 'Art Silk' } }] }
  const design = { productName: 'Art Silk Saree', price: '600', mrp: '1200', extra: { 'Product Description': 'Soft art silk.' }, colours: [{ images: ['a', 'b'], extra: {} }] }
  const d = draftAsMeeshoPage({ template, category, design })
  assert.equal(d.title, 'Art Silk Saree')
  assert.equal(d.price, 600)
  assert.equal(d.discount, 50)
  assert.equal(d.images, 2)
  assert.deepEqual(d.specs, { 'Saree Fabric': 'Art Silk' })
  assert.equal(d.description, 'Soft art silk.')
})
