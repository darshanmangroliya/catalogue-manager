// Listing Audit of a live Flipkart listing: reads a saved product page and checks it on the guide's ranking factors.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { auditLiveListing, auditText, readFlipkartHtml } from '../src/utils/liveListingAudit.js'

class Parser { parseFromString(html) { return new JSDOM(html).window.document } }
const read = (html) => readFlipkartHtml(html, Parser)

// Shaped like a page saved from flipkart.com ("Webpage, HTML only"): obfuscated class names, a specification table,
// the rating and price as separate elements.
const img = (id) => `<li><img src="https://rukminim2.flixcart.com/image/128/128/xif0q/sari/${id}.jpeg?q=70"></li>`
const page = ({ title = 'Trendsphere Woven Banarasi Art Silk Saree (Maroon)', specs = {}, highlights = [], description = '', photos = 2, rating = '', price = '<div class="Nx9bqj">₹749</div><div class="yRaY8j">₹2,999</div><div class="UkUFwK"><span>75% off</span></div>', extra = '' } = {}) => `<!DOCTYPE html>
<html><head><title>${title} Online at Best Prices in India | Flipkart.com</title>
<link rel="canonical" href="https://www.flipkart.com/x/p/itm123"></head>
<body><div class="C7fEHH">
<ul class="ZqtVYK">${Array.from({ length: photos }, (_, k) => img(`p${k}`)).join('')}</ul>
<h1 class="_6EBuvT"><span class="VU-ZEz">${title}</span></h1>
${rating}
${price}
<div>Delivery by <span>24 Dec, Wednesday</span> <span>|</span> <span>Free</span></div>
<div id="sellerName"><span><span>TRENDSPHERE</span></span><div class="XQDdHH">3.8<img src="star.svg"></div></div>
${highlights.length ? `<div class="xFVion"><div class="vN540y">Highlights</div><ul>${highlights.map((h) => `<li class="_7eSDEz">${h}</li>`).join('')}</ul></div>` : ''}
${description ? `<div class="_4aGEkW"><div class="_4gvKMe">Description</div><div class="yN+eNk"><p>${description}</p></div></div>` : ''}
<div class="GNDEQ-"><div class="_4BJ2V+">Specifications</div><table class="_0ZhAN9"><tbody>
${Object.entries(specs).map(([k, v]) => `<tr class="WJdYP6 row"><td class="+fFi1w col col-3-12">${k}</td><td class="Izz52n col col-9-12"><ul><li class="HPETK2">${v}</li></ul></td></tr>`).join('')}
</tbody></table></div>
${extra}
</div></body></html>`

test('reads title, price, ratings, photos, specifications, seller and delivery from a saved page', () => {
  const p = read(page({
    specs: { Fabric: 'Art Silk', Type: 'Banarasi', Color: 'Maroon' },
    highlights: ['Art Silk fabric', 'Woven design'],
    rating: '<div class="XQDdHH">4.1<img src="s.svg"></div><span class="Wphh3N"><span>1,234 Ratings&nbsp;</span><span>&amp;</span><span>&nbsp;120 Reviews</span></span>',
    photos: 3,
  }))
  assert.equal(p.title, 'Trendsphere Woven Banarasi Art Silk Saree (Maroon)')
  assert.equal(p.price, 749)
  assert.equal(p.mrp, 2999)
  assert.equal(p.discount, 75)
  assert.equal(p.rating, 4.1)
  assert.equal(p.ratings, 1234)
  assert.equal(p.reviews, 120)
  assert.equal(p.images, 3)
  assert.deepEqual(p.specs, { Fabric: 'Art Silk', Type: 'Banarasi', Color: 'Maroon' })
  assert.deepEqual(p.highlights, ['Art Silk fabric', 'Woven design'])
  assert.equal(p.seller, 'TRENDSPHERE')
  assert.equal(p.sellerRating, 3.8)
  assert.equal(p.delivery, '24 Dec, Wednesday')
  assert.equal(p.unavailable, false)
  assert.equal(p.url, 'https://www.flipkart.com/x/p/itm123')
})

test('reads JSON-LD product data when the page has it', () => {
  const ld = { '@context': 'https://schema.org', '@type': 'Product', name: 'LD Saree', brand: { name: 'Luxaro' }, image: ['https://rukminim2.flixcart.com/image/832/832/a/1.jpeg', 'https://rukminim2.flixcart.com/image/832/832/a/2.jpeg'],
    offers: { '@type': 'Offer', price: 899 }, aggregateRating: { ratingValue: 4.3, ratingCount: 50, reviewCount: 7 } }
  const p = read(`<html><head><script type="application/ld+json">${JSON.stringify([ld])}</script></head><body><p>Nothing else</p></body></html>`)
  assert.equal(p.title, 'LD Saree')
  assert.equal(p.brand, 'Luxaro')
  assert.equal(p.price, 899)
  assert.equal(p.rating, 4.3)
  assert.equal(p.ratings, 50)
  assert.equal(p.reviews, 7)
  assert.equal(p.images, 2)
})

test('a weak listing gets root causes, severities, keyword and specification gaps, and an action list', () => {
  const p = read(page({
    title: 'Trendsphere Saree',
    specs: { Fabric: 'Art Silk', Type: 'Banarasi', Occasion: 'Wedding & Festive', Color: 'Maroon' },
    description: 'Free gift with this saree, best price.',
    extra: '<div>Be the first to review this product</div><div>Sold Out</div>',
  }))
  const a = auditLiveListing(p)
  const msg = a.issues.map((i) => `${i.severity} ${i.area}: ${i.message}`).join('\n')
  assert.match(msg, /Critical Stock and delivery: The page says the saree is sold out/)
  assert.match(msg, /High Title and keywords: The title doesn't have the fabric \(Art Silk\), the type \(Banarasi\) and the colour \(Maroon\)/)
  assert.match(msg, /High Ratings and reviews: The listing has no ratings yet/)
  assert.match(msg, /High Highlights and description: The description has offer or promotion words/)
  assert.match(msg, /High Photos: Only 2 photos/)
  assert.match(msg, /4 of 17 details are filled/)
  assert.match(msg, /Medium Ratings and reviews: The seller rating is 3.8/)
  assert.ok(a.missingKeywords.includes('art silk saree for women'))
  assert.ok(a.missingKeywords.includes('wedding saree'))
  assert.equal(a.issues[0].severity, 'Critical')
  assert.equal(a.grade, 'Poor')
  assert.ok(a.rootCauses.some((r) => r.startsWith('Ratings and reviews:')))
  assert.ok(a.actions.length >= 5)
  const text = auditText(p, a)
  for (const h of ['1. Executive summary', '2. Root causes', '3. Issues', '4. Title and keyword gaps', '5. Specification gaps', '6. Prioritised actions']) assert.ok(text.includes(h), h)
})

test('a strong listing scores Good, and the template decides which details are counted', () => {
  const specs = { Fabric: 'Art Silk', Type: 'Banarasi', Occasion: 'Wedding & Festive', Pattern: 'Woven', Color: 'Maroon' }
  const p = read(page({
    title: 'Trendsphere Woven Banarasi Wedding Art Silk Saree (Maroon)',
    specs,
    highlights: ['Art Silk fabric', 'Woven design', 'Ideal for wedding', 'Saree for women'],
    description: 'This maroon art silk Banarasi saree has woven design. A good choice for wedding and festive occasions. It comes with an unstitched blouse piece and the saree is 5.5 m long. Pair it with matching jewellery for a complete traditional look. Fabric: Art Silk. Type: Banarasi.',
    photos: 6,
    rating: '<div>4.3</div><span>540 Ratings &amp; 61 Reviews</span>',
  }))
  p.sellerRating = 4.4
  const template = { columns: Object.keys(specs).map((header) => ({ header, source: 'category', recommended: true, options: ['x'] })) }
  const a = auditLiveListing(p, { template })
  assert.deepEqual(a.issues, [], a.issues.map((i) => i.message).join('\n'))
  assert.deepEqual(a.specs, { filled: 5, total: 5, empty: [] })
  assert.equal(a.grade, 'Good')
})

test('competitor analysis: side-by-side table, strengths, keywords and details they use, buyer complaints and gaps', async () => {
  const { compareCompetitors, competitorText } = await import('../src/utils/liveListingAudit.js')
  const mine = read(page({
    title: 'Trendsphere Woven Banarasi Art Silk Saree (Maroon)',
    specs: { Fabric: 'Art Silk', Type: 'Banarasi' },
    highlights: ['Art Silk fabric'],
    photos: 3,
    rating: '<div>3.9</div><span>12 Ratings &amp; 2 Reviews</span>',
    price: '<div>₹1,499</div><div>₹1,999</div><div>25% off</div>',
  }))
  const review = (stars, text) => `<div class="col"><div><div class="XQDdHH">${stars}<img src="s.svg"></div><p>Title</p></div><div><div>${text}</div><span>READ MORE</span></div><div><p class="_2NsDsF">Asha</p><p class="MztJPv"><span>Certified Buyer</span></p></div></div>`
  const rival = read(page({
    title: 'Mimosa Kanjivaram Zari Woven Art Silk Saree (Maroon)',
    specs: { Fabric: 'Art Silk', Type: 'Kanjivaram', 'Border Details': 'Zari', 'Blouse Fabric': 'Art Silk' },
    highlights: ['Pure zari border', 'Kanjivaram weave', 'Wedding wear'],
    photos: 7,
    rating: '<div>4.2</div><span>5,321 Ratings &amp; 640 Reviews</span>',
    price: '<div>₹999</div><div>₹4,999</div><div>80% off</div>',
    extra: `<div><div>Ratings &amp; Reviews</div>${review(2, 'Colour is different from the photo, very thin fabric')}${review(5, 'Lovely saree')}</div><div>2k+ bought in past month</div>`,
  }))
  const c = compareCompetitors(mine, [rival])
  assert.deepEqual(c.names, ['Your listing', 'Mimosa'])
  const row = (label) => c.table.find((r) => r.label === label).values
  assert.deepEqual(row('Discount'), ['25%', '80%'])
  assert.deepEqual(row('Ratings'), ['12', '5,321'])
  assert.deepEqual(row('Details filled (specifications)'), [2, 4])
  assert.deepEqual(row('Units sold'), [null, '2k+ bought'])
  assert.ok(c.competitors[0].strengths.some((s) => /5,321 ratings at 4.2/.test(s)))
  assert.ok(c.competitors[0].strengths.includes('cheaper (₹999)'))
  assert.ok(c.missingKeywords.includes('kanjivaram'))
  assert.ok(c.missingKeywords.includes('zari'))
  assert.ok(!c.missingKeywords.includes('mimosa'), 'their brand is not a keyword')
  assert.deepEqual(c.missingSpecs, ['Border Details', 'Blouse Fabric'])
  assert.deepEqual(rival.reviewTexts.map((r) => r.rating), [2, 5])
  assert.deepEqual(c.painPoints.map((p) => p.name), ['Colour different from the photo', 'Fabric thin, see-through or cheap'])
  assert.equal(c.painPoints[0].quotes[0], 'Title Colour is different from the photo, very thin fabric')
  assert.match(c.pricing[0], /50% above the competitors' average \(₹999\)/)
  assert.match(c.pricing[1], /They show 80% off on average and you show 25%/)
  assert.ok(c.gaps.some((g) => /Fill the details they have and you don't: Border Details, Blouse Fabric/.test(g)))
  assert.ok(c.gaps.some((g) => /they have up to 7, you have 3/.test(g)))
  assert.match(competitorText(c), /Fill the gaps:\n1\. /)
})

test('a saree being typed can be compared with competitors: its details, price, photos and likely title', async () => {
  const { draftAsPage, compareCompetitors } = await import('../src/utils/liveListingAudit.js')
  const template = { id: 'fk', columns: [
    { header: 'Seller SKU ID', source: 'row', rowField: 'sku' },
    { header: 'Fabric', source: 'category', recommended: true, options: ['Art Silk'] },
    { header: 'Type', source: 'category', recommended: true, options: ['Banarasi'] },
    { header: 'Occasion', source: 'category', options: ['Wedding & Festive'] },
    { header: 'Pattern', source: 'category', options: ['Woven'] },
    { header: 'Color', source: 'row', options: ['Maroon'] },
    { header: 'Description', source: 'row' },
    { header: 'Other Details', source: 'row' },
  ] }
  const category = { presets: [{ template: 'fk', values: { Fabric: 'Art Silk', Type: 'Banarasi', Occasion: 'Wedding & Festive', Pattern: 'Woven' } }] }
  const design = { extra: { 'Other Details': 'Zari border::Unstitched blouse' }, colours: [{ sku: 'A', images: ['1', '2'], extra: { Color: 'Maroon' } }] }
  const d = draftAsPage({ template, category, design, price: '1499', mrp: '1999' })
  assert.equal(d.title, 'Woven Wedding Art Silk Banarasi Saree (Maroon)')
  assert.deepEqual(d.specs, { Fabric: 'Art Silk', Type: 'Banarasi', Occasion: 'Wedding & Festive', Pattern: 'Woven', Color: 'Maroon' })
  assert.deepEqual(d.highlights, ['Zari border', 'Unstitched blouse'])
  assert.equal(d.discount, 25)
  assert.equal(d.images, 2)
  assert.equal(d.ratings, null)
  const rival = read(page({ title: 'Mimosa Kanjivaram Art Silk Saree', specs: { Fabric: 'Art Silk', 'Blouse Fabric': 'Art Silk' }, photos: 6, price: '<div>₹999</div><div>₹2,999</div><div>66% off</div>' }))
  const c = compareCompetitors(d, [rival], { mineName: 'This saree' })
  assert.equal(c.names[0], 'This saree')
  assert.ok(c.missingKeywords.includes('kanjivaram'))
  assert.ok(c.gaps.some((g) => /they have up to 6, you have 2/.test(g)))
})
