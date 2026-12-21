// Listing Audit of a live Flipkart listing, after Step 1 of the "Flipkart Listing Audit" guide: the seller saves the
// product page from flipkart.com ("Webpage, HTML only") and the app reads it and checks it on the guide's ranking
// factors: title keywords, specifications filled, highlights, description, photos, price / MRP / discount, ratings
// and reviews, and delivery. No AI: every finding is worked out from the page by fixed rules.
//
// Flipkart's page has no fixed markup (class names change often), so the page is read from what is steady: the
// product's JSON-LD data, meta tags, the <h1> title, specification tables, and the page text ("1,234 Ratings &
// 120 Reviews", "75% off"). What can't be found is reported as "Not found", never guessed.
import { detailsOf, listingTextColumns, suggestKeywords, valueReader } from './flipkartAudit.js'
import { isDescriptionField } from './designs.js'

const SEP = '::'
const str = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim())
const lower = (v) => str(v).toLowerCase()
const num = (v) => {
  const n = Number(String(v ?? '').replace(/[₹,\s]/g, ''))
  return Number.isFinite(n) && String(v ?? '').trim() !== '' ? n : null
}
const listText = (list) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`)

export const SEVERITIES = ['Critical', 'High', 'Medium', 'Low']
const WEIGHT = { Critical: 20, High: 10, Medium: 5, Low: 2 }
const PROMO = /\b(free|offers?|discounts?|sale|cheapest|cheap|best price|lowest price|guarantee[d]?|buy now|limited stock)\b|\d+\s*%\s*off/i

// The saree details Flipkart shows under Specifications, used when no Flipkart template is saved in the app.
export const SAREE_DETAILS = ['Fabric', 'Type', 'Pattern', 'Occasion', 'Color', 'Sari Length', 'Blouse Piece Type', 'Blouse Piece Length (m)',
  'Pattern/Print Type', 'Border Details', 'Decorative Material', 'Blouse Fabric', 'Fabric Care', 'Sari Style', 'Sari Purity', 'Type of Embroidery', 'Net Quantity']

// Page label → template header, where the page words it differently.
const SAME_AS = { colour: 'color', 'sari fabric': 'fabric', 'saree fabric': 'fabric', 'saree length': 'sari length', 'blouse piece': 'blouse piece type', 'blouse length': 'blouse piece length (m)', 'net quantity (n)': 'net quantity', 'print type': 'pattern/print type', 'border': 'border details', 'saree style': 'sari style', 'style': 'sari style' }
const normLabel = (v) => { const l = lower(v).replace(/:$/, ''); return SAME_AS[l] || l }

// ------------------------------------------------------------------------------------------------------------------
// Reading the page

// The page's text with a space between elements, so "4.1" and "1,234 Ratings" don't run together.
export function pageText(doc) {
  const out = []
  const walk = (node) => {
    if (node.nodeType === 3) { const t = node.nodeValue.trim(); if (t) out.push(t); return }
    if (node.nodeType !== 1 || /^(script|style|noscript|template|svg)$/i.test(node.tagName)) return
    for (const child of node.childNodes) walk(child)
  }
  if (doc.body) walk(doc.body)
  return out.join(' ').replace(/\s+/g, ' ')
}

export const textOf = (el) => {
  if (!el) return ''
  const out = []
  const walk = (node) => {
    if (node.nodeType === 3) { const t = node.nodeValue.trim(); if (t) out.push(t); return }
    if (node.nodeType !== 1 || /^(script|style|noscript|template|svg)$/i.test(node.tagName)) return
    for (const child of node.childNodes) walk(child)
  }
  walk(el)
  return out.join(' ').replace(/\s+/g, ' ').trim()
}

function jsonLdProduct(doc) {
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    let data
    try { data = JSON.parse(s.textContent) } catch { continue }
    const stack = [data]
    while (stack.length) {
      const x = stack.pop()
      if (!x || typeof x !== 'object') continue
      if (Array.isArray(x)) { stack.push(...x); continue }
      const type = [].concat(x['@type'] || []).map(String)
      if (type.includes('Product')) return x
      if (x['@graph']) stack.push(x['@graph'])
    }
  }
  return null
}

export const meta = (doc, name) => str(doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content'))

// Specification rows: <tr><td>Fabric</td><td><ul><li>Art Silk</li></ul></td></tr>, and Flipkart's grid rows
// <div class="row"><div class="col col-3-12">Fabric</div><div class="col col-9-12">Art Silk</div></div>.
function readSpecs(doc) {
  const specs = {}
  const put = (label, valueEl) => {
    const name = str(textOf(label)).replace(/:$/, '')
    if (!name || name.length > 40 || /^\d/.test(name)) return
    const items = [...valueEl.querySelectorAll('li')].map(textOf).filter(Boolean)
    const value = items.length ? items.join(SEP) : textOf(valueEl)
    if (value && value.length < 400 && !(name in specs)) specs[name] = value
  }
  for (const tr of doc.querySelectorAll('tr')) {
    const cells = [...tr.children].filter((c) => /^(td|th)$/i.test(c.tagName))
    if (cells.length === 2) put(cells[0], cells[1])
  }
  for (const label of doc.querySelectorAll('[class*="col-3-12"]')) {
    const value = label.nextElementSibling
    if (value && /col-9-12/.test(value.className || '')) put(label, value)
  }
  return specs
}

// The smallest element whose text is exactly `label` ("Highlights", "Description"), and the text after it in its
// section.
function section(doc, label) {
  const re = new RegExp(`^${label}$`, 'i')
  // textContent first: it is quick, and a saved page has thousands of elements.
  const heads = [...doc.querySelectorAll('body *')].filter((el) => el.textContent.trim().length <= label.length + 2 && re.test(textOf(el)) && ![...el.children].some((c) => re.test(textOf(c))))
  for (const head of heads) {
    let box = head.parentElement
    while (box && textOf(box).length <= textOf(head).length + 2) box = box.parentElement
    if (!box) continue
    const items = [...box.querySelectorAll('li')].map(textOf).filter(Boolean)
    const text = textOf(box).replace(re, '').replace(new RegExp(`^${label}\\s*`, 'i'), '').trim()
    if (text) return { items, text }
  }
  return { items: [], text: '' }
}

function readImages(doc, product) {
  const fromLd = [].concat(product?.image || []).map((x) => (typeof x === 'string' ? x : x?.url)).filter(Boolean)
  // Flipkart photos come from rukminim*.flixcart.com/image/<w>/<h>/<path>; the same photo appears at many sizes.
  const id = (src) => (/flixcart\.com\/image\/\d+\/\d+\/([^?#]+)/.exec(src || '') || [])[1]
  let gallery = []
  for (const list of doc.querySelectorAll('ul')) {
    const ids = [...new Set([...list.querySelectorAll('img')].map((i) => id(i.getAttribute('src'))).filter(Boolean))]
    if (ids.length > 1) { gallery = ids; break }
  }
  return Math.max(new Set(fromLd.map((u) => id(u) || u)).size, gallery.length, meta(doc, 'og:image') ? 1 : 0)
}

// The reviews shown on the page: each sits in a box that ends with the buyer's name and "Certified Buyer".
// [{ rating, text }], rating null when it can't be read.
function readReviews(doc) {
  const out = []
  const seen = new Set()
  const marks = [...doc.querySelectorAll('body *')].filter((el) => el.textContent.trim().length < 60 && /certified buyer/i.test(textOf(el)) && ![...el.children].some((c) => /certified buyer/i.test(textOf(c))))
  for (const mark of marks) {
    // The review's box: the largest one around the mark that holds no other review (at most 8 levels up).
    const one = (el) => (el.textContent.match(/certified buyer/gi) || []).length === 1
    let box = mark
    for (let k = 0; k < 8 && box.parentElement && box.parentElement !== doc.body && one(box.parentElement); k++) box = box.parentElement
    if (!box || seen.has(box)) continue
    seen.add(box)
    const t = textOf(box)
    const rating = /^([1-5])(?:\.0)?\b/.exec(t)
    // The review ends at "READ MORE"; without it, the buyer's name (one word) before "Certified Buyer" is dropped.
    const body = t.replace(/^([1-5])(?:\.0)?\s*★?\s*/, '')
    const text = (/\bREAD MORE\b/i.test(body) ? body.replace(/\s*READ MORE\b.*$/i, '') : body.replace(/\s+\S+\s+Certified Buyer.*$/i, '')).trim()
    if (text) out.push({ rating: rating ? Number(rating[1]) : null, text })
  }
  return out.slice(0, 30)
}

/**
 * Reads a saved Flipkart product page (an HTML Document). Every field is null or empty when it isn't on the page.
 * { title, brand, price, mrp, discount, rating, ratings, reviews, images, specs: { label: value }, highlights: [],
 *   description, seller, sellerRating, unavailable, notDeliverable, delivery, url }
 */
export function readFlipkartPage(doc) {
  const product = jsonLdProduct(doc)
  const text = pageText(doc)
  const h1 = textOf(doc.querySelector('h1'))
  const titleTag = str(doc.querySelector('title')?.textContent).replace(/\s*[|-]\s*Flipkart\.com.*$/i, '').replace(/^Buy\s+/i, '').replace(/\s+(Online\s+)?at\s+(Rs\.?|₹).*$/i, '').replace(/\s+Online at Best Prices.*$/i, '')
  const title = h1 || str(product?.name) || meta(doc, 'og:title') || titleTag

  const offers = [].concat(product?.offers || [])[0] || {}
  const agg = product?.aggregateRating || {}
  // "₹749 ₹2,999 75% off" next to each other on the page.
  const priceRun = /₹\s?([\d,]+)\s+₹\s?([\d,]+)\s+(\d{1,2})\s?%\s?off/i.exec(text)
  const price = num(offers.price) ?? num(offers.lowPrice) ?? (priceRun ? num(priceRun[1]) : num((/₹\s?([\d,]+)/.exec(text) || [])[1]))
  let mrp = priceRun ? num(priceRun[2]) : null
  const discountText = priceRun ? Number(priceRun[3]) : num((/\b(\d{1,2})\s?%\s?off\b/i.exec(text) || [])[1])
  if (mrp === null && price !== null && discountText) mrp = Math.round(price / (1 - discountText / 100))
  const discount = price !== null && mrp ? Math.round(((mrp - price) / mrp) * 100) : discountText

  const rr = /(?:\b([1-5](?:\.\d)?)\s*★?\s+)?([\d,]+)\s+Ratings?\s*(?:&|and)\s*([\d,]+)\s+Reviews?/i.exec(text)
  const noRatings = /\b(be the first to review|no reviews yet|no ratings)\b/i.test(text)
  const ratings = num(agg.ratingCount) ?? (rr ? num(rr[2]) : noRatings ? 0 : null)
  const reviews = num(agg.reviewCount) ?? (rr ? num(rr[3]) : noRatings ? 0 : null)
  const rating = num(agg.ratingValue) ?? (rr && rr[1] ? Number(rr[1]) : null)

  const sellerBox = doc.querySelector('#sellerName')
  const sellerText = textOf(sellerBox)
  const sellerRun = /^(.*?)\s+([1-5](?:\.\d)?)$/.exec(sellerText)

  const highlights = section(doc, 'Highlights').items
  const desc = str(product?.description) || section(doc, 'Description').text || section(doc, 'Product Description').text
  const delivery = (/\bDelivery by\s*([^|]{3,30}?)(?=\s+(?:\||If ordered|View Details|\?)|$)/i.exec(text) || /\bDelivery by\s*(\d{1,2}\s+[A-Z][a-z]{2}(?:,\s*[A-Z][a-z]+)?)/.exec(text) || [])[1] || ''

  const sold = /\b([\d,.]+\s?[kK]?\+?)\s+(?:people\s+)?bought\b/i.exec(text)
  return {
    title: str(title),
    brand: str(product?.brand?.name || product?.brand) || '',
    price,
    mrp,
    discount: discount ?? null,
    rating,
    ratings,
    reviews,
    images: readImages(doc, product),
    specs: readSpecs(doc),
    highlights,
    description: desc,
    seller: sellerRun ? str(sellerRun[1]) : sellerText,
    sellerRating: sellerRun ? Number(sellerRun[2]) : null,
    unavailable: /\b(sold out|currently unavailable|out of stock|coming soon)\b/i.test(text),
    notDeliverable: /\b(not deliverable|cannot be delivered|delivery not available|does not deliver)\b/i.test(text),
    delivery: str(delivery),
    url: str(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')) || meta(doc, 'og:url'),
    // "1k+ bought in past month", when Flipkart shows it.
    sold: sold ? str(sold[0]) : '',
    reviewTexts: readReviews(doc),
    // The "Ratings & Reviews" section's text, for complaint words in reviews the boxes above missed.
    reviewSection: section(doc, 'Ratings (?:&|and) Reviews').text,
  }
}

/** Reads a saved page from its HTML text (in the browser, or with a DOMParser passed in for tests). */
export function readFlipkartHtml(html, Parser = globalThis.DOMParser) {
  return readFlipkartPage(new Parser().parseFromString(html, 'text/html'))
}

// ------------------------------------------------------------------------------------------------------------------
// The audit

const AREAS = {
  title: 'Title and keywords',
  specs: 'Specifications',
  content: 'Highlights and description',
  images: 'Photos',
  price: 'Price, MRP and discount',
  reviews: 'Ratings and reviews',
  delivery: 'Stock and delivery',
}

/**
 * Audits a page read by readFlipkartPage. template (optional): the Flipkart template, so the details it takes are
 * the ones counted. Returns { score, grade, summary, rootCauses: [text], issues: [{ severity, area, message, action }],
 * missingKeywords: [], specs: { filled, total, empty: [] }, actions: [text] }.
 */
export function auditLiveListing(page, { template } = {}) {
  const issues = []
  const add = (severity, area, message, action) => issues.push({ severity, area: AREAS[area], message, action })
  const specsByLabel = new Map(Object.entries(page.specs || {}).map(([k, v]) => [normLabel(k), v]))
  const get = (header) => str(specsByLabel.get(normLabel(header)))
  const d = detailsOf(get)
  const title = lower(page.title)
  const allText = lower([page.title, ...(page.highlights || []), page.description].join(' '))
  const has = (text, word) => word && new RegExp(`\\b${lower(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text)

  // Title and keywords. Flipkart builds the title from the brand and the details marked "Used for Title".
  if (!page.title) add('Critical', 'title', 'The title could not be read from the page.', 'Save the page again as “Webpage, HTML only” from the product page itself.')
  else {
    const missing = [
      ['the fabric', d.fabric[0]],
      ['the type', d.type && lower(d.type) !== lower(d.fabric[0]) ? d.type : ''],
      ['the colour', d.colour],
      ['the pattern', d.pattern[0]],
    ].filter(([, w]) => w && !has(title, w))
    if (!/\b(saree|sari)\b/.test(title)) add('High', 'title', 'The title doesn\'t have the word “saree” or “sari”.', 'Check the category and the Type detail: Flipkart puts the product type in the title.')
    if (missing.length) add(missing.length >= 2 ? 'High' : 'Medium', 'title', `The title doesn't have ${listText(missing.map(([n, w]) => `${n} (${w})`))}.`, `Flipkart writes the title from the details marked “Used for Title” (Brand, Pattern, Occasion, Fabric, Type, Colour): make sure they are filled, or raise a ticket to change the title.`)
    if (page.title.length < 40) add('Medium', 'title', `The title is short (${page.title.length} characters), so it matches fewer searches.`, 'Fill Pattern, Occasion, Fabric and Type so Flipkart writes a fuller title.')
  }
  const missingKeywords = suggestKeywords(get).split(SEP).filter(Boolean).filter((k) => !k.split(' ').every((w) => has(allText, w)))
  if (missingKeywords.length) add(missingKeywords.length >= 3 ? 'High' : 'Medium', 'title', `Search phrases buyers use for this saree are missing from the title, highlights and description: ${missingKeywords.map((k) => `“${k}”`).join(', ')}.`, `Add ${missingKeywords.slice(0, 3).map((k) => `“${k}”`).join(', ')} to Search Keywords (up to 5) and use them in the description and Other Details.`)

  // Specifications.
  const counted = template
    ? template.columns.filter((c) => !c.hidden && !c.rowField && c.source !== 'account' && !isDescriptionField(c.header)
      && !/^(search keywords?|other details|key features?)$/i.test(str(c.header)) && (c.recommended || c.options?.length)).map((c) => c.header)
    : SAREE_DETAILS
  const emptySpecs = counted.filter((h) => !get(h))
  const specs = { filled: counted.length - emptySpecs.length, total: counted.length, empty: emptySpecs }
  if (!Object.keys(page.specs || {}).length) add('Critical', 'specs', 'No specifications could be read from the page.', 'Fill every detail in the listing. If they show on flipkart.com, save the page again after opening “Specifications” / “Product Details”.')
  else if (emptySpecs.length) {
    const share = specs.filled / Math.max(1, specs.total)
    add(share < 0.6 ? 'High' : emptySpecs.length >= 3 ? 'Medium' : 'Low', 'specs', `${specs.filled} of ${specs.total} details are filled. Empty: ${emptySpecs.slice(0, 10).join(', ')}${emptySpecs.length > 10 ? '…' : ''}.`, 'Fill every empty detail. Full details raise the catalogue quality score and put the saree in more filters.')
  }

  // Highlights and description.
  const hl = page.highlights || []
  if (hl.length < 3) add('Medium', 'content', hl.length ? `Only ${hl.length} highlight${hl.length === 1 ? '' : 's'} on the page.` : 'No highlights could be read from the page.', 'Add at least 3 Other Details (5 is fine) with words buyers search: they show to buyers and help organic visibility.')
  if (!page.description) add('High', 'content', 'No product description could be read from the page.', 'Write 3 to 5 lines about the fabric, work, border, blouse and occasion (New Catalogue’s “Fill empty details” writes one).')
  else {
    if (page.description.length < 250) add('Medium', 'content', `The description is short (${page.description.length} characters).`, 'Write at least 250 characters: fabric, work, border, blouse and occasion.')
    if (PROMO.test(page.description)) add('High', 'content', `The description has offer or promotion words (“${PROMO.exec(page.description)[0]}”).`, 'Remove the offer words from the description: Flipkart doesn\'t allow offers or promotion text there.')
    const notSaid = [['the fabric', d.fabric[0]], ['the colour', d.colour]].filter(([, w]) => w && !has(lower(page.description), w))
    if (notSaid.length) add('Low', 'content', `The description doesn't mention ${listText(notSaid.map(([n, w]) => `${n} (${w})`))}.`, 'Use the words buyers search with in the description.')
  }

  // Photos.
  if (!page.images) add('Critical', 'images', 'No product photos could be read from the page.', 'Check the listing has photos: a listing without them isn\'t shown.')
  else if (page.images < 4) add('High', 'images', `Only ${page.images} photo${page.images === 1 ? '' : 's'}.`, 'Add front, back, side, blouse and a zoomed view: Flipkart takes up to 8.')
  else if (page.images < 5) add('Low', 'images', `${page.images} photos.`, 'Add a zoomed close-up of the fabric or border (Flipkart takes up to 8).')

  // Price, MRP and discount.
  if (page.price === null) add('Medium', 'price', 'The price could not be read from the page.', 'Check the listing is live and in stock.')
  else if (page.mrp && page.price > page.mrp) add('Critical', 'price', 'The selling price is more than the MRP.', 'Correct the MRP.')
  else if (!page.discount) add('Medium', 'price', 'No discount shows on the page.', 'Most saree listings on page 1 show a discount: keep the MRP a real price above the selling price.')
  else if (page.discount > 80) add('Medium', 'price', `${page.discount}% off looks unreal.`, 'Keep the MRP close to the real price: Flipkart may question an inflated MRP.')

  // Ratings and reviews.
  if (page.ratings === null && page.rating === null) add('Low', 'reviews', 'Ratings and reviews could not be read from the page.', 'Check them on flipkart.com.')
  else if (!page.ratings) add('High', 'reviews', 'The listing has no ratings yet. Listings without ratings rank lower and convert less.', 'Get the first orders and reviews: a lower price for a while, or share the listing with past buyers.')
  else {
    if (page.rating !== null && page.rating < 3.5) add('Critical', 'reviews', `The rating is ${page.rating}. Below 3.5 hurts ranking and sales the most.`, 'Read the low reviews and fix the cause (colour, fabric, size or quality), and make the photos and description honest about it.')
    else if (page.rating !== null && page.rating < 4) add('High', 'reviews', `The rating is ${page.rating}. Top listings are usually 4 or above.`, 'Read the low reviews, fix what buyers complain about, and say it truthfully in the description.')
    if (page.reviews !== null && page.reviews < 10) add('Medium', 'reviews', `Only ${page.reviews} written review${page.reviews === 1 ? '' : 's'} (${page.ratings} rating${page.ratings === 1 ? '' : 's'}).`, 'More reviews build trust: a thank-you note in the parcel asking for a review helps.')
  }
  if (page.sellerRating !== null && page.sellerRating < 4) add('Medium', 'reviews', `The seller rating is ${page.sellerRating}.`, 'Ship on time and cut cancellations and returns: seller rating counts for ranking.')

  // Stock and delivery.
  if (page.unavailable) add('Critical', 'delivery', 'The page says the saree is sold out or unavailable.', 'Add stock in Seller Hub: out-of-stock listings drop in search.')
  if (page.notDeliverable) add('High', 'delivery', 'The page says it can\'t be delivered to the pincode it was opened with.', 'Check the listing\'s shipping settings so it is serviceable across India.')

  issues.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity))
  const score = Math.max(0, 100 - issues.reduce((n, i) => n + WEIGHT[i.severity], 0))
  const grade = score >= 85 ? 'Good' : score >= 60 ? 'Needs work' : 'Poor'

  // Root causes: the areas with the most serious problems.
  const serious = issues.filter((i) => i.severity === 'Critical' || i.severity === 'High')
  const rootCauses = [...new Set(serious.map((i) => i.area))].map((area) => `${area}: ${serious.filter((i) => i.area === area).map((i) => i.message).join(' ')}`)
  const counts = SEVERITIES.map((s) => [s, issues.filter((i) => i.severity === s).length]).filter(([, n]) => n)
  const summary = !issues.length
    ? 'Nothing the audit looks for is missing. Compare it with 2 or 3 top-ranking competitors next.'
    : `Score ${score}/100 (${grade}). ${counts.map(([s, n]) => `${n} ${s}`).join(', ')}. ${rootCauses.length ? `The main reasons for low sales and ranking are in ${listText([...new Set(serious.map((i) => i.area.toLowerCase()))])}.` : 'No critical or high problems: the fixes below are small improvements.'}`
  const actions = [...new Set(issues.map((i) => i.action).filter(Boolean))]
  return { score, grade, summary, rootCauses, issues, missingKeywords, specs, actions }
}

/** The audit as plain text, to copy into notes or a chat. */
export function auditText(page, audit) {
  const lines = [`Flipkart Listing Audit: ${page.title || 'listing'}`, '', `1. Executive summary`, audit.summary, '']
  lines.push('2. Root causes', ...(audit.rootCauses.length ? audit.rootCauses.map((r) => `- ${r}`) : ['- None found']), '')
  lines.push('3. Issues', ...audit.issues.map((i) => `- [${i.severity}] ${i.area}: ${i.message}`), '')
  lines.push('4. Title and keyword gaps', ...(audit.missingKeywords.length ? audit.missingKeywords.map((k) => `- ${k}`) : ['- None found']), '')
  lines.push('5. Specification gaps', `- ${audit.specs.filled} of ${audit.specs.total} filled`, ...audit.specs.empty.map((h) => `- Empty: ${h}`), '')
  lines.push('6. Prioritised actions', ...audit.actions.map((a, k) => `${k + 1}. ${a}`))
  return lines.join('\n')
}

// ------------------------------------------------------------------------------------------------------------------
// Competitor analysis (Step 2 of the guide)

const STOP = new Set(['saree', 'sarees', 'sari', 'with', 'and', 'for', 'women', 'woman', 'the', 'of', 'in', 'a', 'an', 'to', 'by', 'blouse', 'piece', 'pack', 'free', 'size', 'women\'s', 'womens', 'ladies', 'girls', 'new', 'latest', 'stylish', 'included', 'ideal', 'perfect', 'beautiful', 'lovely', 'rich', 'pure', 'comes', 'made', 'look', 'looks', 'very', 'best', 'quality', 'premium', 'fabric', 'design', 'soft', 'style', 'wear']) // 'pure' and 'premium' are claims, not keywords
const words = (t) => lower(t).replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w))

// What buyers complain about in saree reviews, by the words they use.
export const PAIN_POINTS = [
  ['Colour different from the photo', /colou?r (is |was )?(different|not same|not as|mismatch|faded|dull)|different colou?r|colou?r (bleed|fade)/i],
  ['Fabric thin, see-through or cheap', /\b(thin|transparent|see[- ]?through|cheap (quality|fabric|material)|poor (quality|fabric|material)|low quality|bad quality|very light)\b/i],
  ['Not like the photo', /\b(not (same|like|as) (in |shown in )?(the )?(photo|picture|image)|(photo|picture|image) (is )?(totally |completely )?different|fake)\b/i],
  ['Blouse piece missing or poor', /\bblouse\b.{0,30}\b(missing|not (there|given|included|available)|short|different|poor|bad)\b|\b(no|without) blouse\b/i],
  ['Length too short', /\b(length (is )?(short|less)|short length|too short)\b/i],
  ['Damaged, torn or used', /\b(damaged|torn|hole|stain(ed)?|used product|defect(ive)?)\b/i],
  ['Smell', /\b(smell|odou?r)\b/i],
  ['Work, zari or print poor', /\b(zari|print|embroidery|work)\b.{0,25}\b(poor|bad|fading|faded|coming off|black(ened)?|dull)\b/i],
  ['Late delivery', /\b(late delivery|delivery (was )?(late|delayed)|delayed)\b/i],
]

export function painPoints(pages, { maxStars = 3 } = {}) {
  const found = []
  for (const [name, re] of PAIN_POINTS) {
    const quotes = []
    for (const p of pages) for (const r of p.reviewTexts || []) if ((r.rating === null || r.rating <= maxStars) && re.test(r.text)) quotes.push(r.text.length > 140 ? `${r.text.slice(0, 137)}…` : r.text)
    const inText = pages.filter((p) => re.test(p.reviewSection || '')).length
    if (quotes.length || inText) found.push({ name, quotes: quotes.slice(0, 2), listings: inText })
  }
  return found
}

const labelOf = (p, k) => p.brand || (p.market === 'Meesho' && p.seller) || words(p.title)[0]?.replace(/^./, (c) => c.toUpperCase()) || `Competitor ${k + 1}`

/**
 * Compares your page with 2 or 3 competitors' pages (all read by readFlipkartPage, or readMeeshoPage with
 * market 'Meesho'), as Step 2 of the guide does. Returns { market, names, table, competitors: [{ name, strengths, weaknesses }], missingKeywords, missingSpecs, missingHighlights,
 *   painPoints, pricing: [text], gaps: [text] }.
 */
export function compareCompetitors(mine, competitors, { template, mineName = 'Your listing', market = 'Flipkart' } = {}) {
  const meesho = market === 'Meesho'
  const all = [mine, ...competitors]
  const specCount = (p) => Object.keys(p.specs || {}).length
  const names = [mineName, ...competitors.map(labelOf)]
  const fmt = {
    price: (p) => (p.price === null ? null : `₹${p.price.toLocaleString('en-IN')}`),
    mrp: (p) => (p.mrp === null ? null : `₹${p.mrp.toLocaleString('en-IN')}`),
    discount: (p) => (p.discount === null || p.discount === undefined ? null : `${p.discount}%`),
    rating: (p) => (p.rating === null ? null : `${p.rating} ★`),
    ratings: (p) => (p.ratings === null ? null : p.ratings.toLocaleString('en-IN')),
    reviews: (p) => (p.reviews === null ? null : p.reviews.toLocaleString('en-IN')),
    specs: (p) => specCount(p) || null,
    highlights: (p) => (p.highlights || []).length || null,
    images: (p) => p.images || null,
    description: (p) => (p.description ? `${p.description.length} characters` : null),
    sold: (p) => p.sold || null,
    seller: (p) => (p.sellerRating === null ? null : `${p.sellerRating} ★`),
  }
  const table = [
    ['Price', 'price'], ['MRP', 'mrp'], ['Discount', 'discount'], ['Rating', 'rating'], ['Ratings', 'ratings'], ['Reviews', 'reviews'],
    ['Details filled (specifications)', 'specs'], ['Highlights', 'highlights'], ['Photos', 'images'], ['Description', 'description'], ['Units sold', 'sold'], ['Seller rating', 'seller'],
  ].map(([label, key]) => ({ label, values: all.map((p) => fmt[key](p)) }))
    // Meesho pages have no highlights or units sold: rows nobody has are left out there.
    .filter((row) => !meesho || row.values.some((v) => v !== null && v !== undefined))

  // Strengths and weaknesses of each competitor, against your listing.
  const better = (a, b) => a !== null && a !== undefined && (b === null || b === undefined || a > b)
  const comp = competitors.map((c, k) => {
    const strengths = []
    const weaknesses = []
    if (better(c.ratings, mine.ratings)) strengths.push(`${c.ratings.toLocaleString('en-IN')} ratings${c.rating !== null ? ` at ${c.rating} ★` : ''}`)
    if (better(c.rating, mine.rating) && c.rating >= 4) strengths.push(`higher rating (${c.rating})`)
    if (specCount(c) > specCount(mine)) strengths.push(`${specCount(c)} details filled (you: ${specCount(mine)})`)
    if ((c.highlights || []).length > (mine.highlights || []).length) strengths.push(`${c.highlights.length} highlights`)
    if (c.images > (mine.images || 0)) strengths.push(`${c.images} photos`)
    if (c.price !== null && mine.price !== null && c.price < mine.price) strengths.push(`cheaper (₹${c.price.toLocaleString('en-IN')})`)
    if (better(c.discount, mine.discount)) strengths.push(`bigger discount (${c.discount}% off)`)
    if (c.sold) strengths.push(c.sold)
    if (c.rating !== null && c.rating < 3.8) weaknesses.push(`low rating (${c.rating})`)
    if (!c.description || c.description.length < (meesho ? 150 : 250)) weaknesses.push('short or no description')
    if (!meesho && (c.highlights || []).length < 3) weaknesses.push('few highlights')
    if (c.images && c.images < 4) weaknesses.push(`only ${c.images} photos`)
    if (c.price !== null && mine.price !== null && c.price > mine.price) weaknesses.push(`dearer (₹${c.price.toLocaleString('en-IN')})`)
    if (c.unavailable) weaknesses.push('sold out')
    return { name: names[k + 1], title: c.title, strengths, weaknesses }
  })

  // Keywords: words in competitors' titles and highlights that your title, highlights, description and details don't
  // have. Their brand names are left out. Words two competitors share come first.
  const myWords = new Set(words([mine.title, ...(mine.highlights || []), mine.description, ...Object.values(mine.specs || {})].join(' ')))
  const brands = new Set(competitors.flatMap((c) => words(c.brand || c.title.split(' ')[0])))
  const tally = new Map()
  for (const c of competitors) for (const w of new Set(words([c.title, ...(c.highlights || [])].join(' ')))) if (!myWords.has(w) && !brands.has(w)) tally.set(w, (tally.get(w) || 0) + 1)
  const missingKeywords = [...tally.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, 12)

  // Details (specifications) they fill and you don't.
  const mineLabels = new Set(Object.keys(mine.specs || {}).map(normLabel))
  const takes = template ? new Set(template.columns.map((c) => normLabel(c.header))) : null
  const specTally = new Map()
  for (const c of competitors) for (const k of Object.keys(c.specs || {})) if (!mineLabels.has(normLabel(k)) && (!takes || takes.has(normLabel(k)))) specTally.set(k, (specTally.get(k) || 0) + 1)
  const missingSpecs = [...specTally.keys()]

  // Highlights they have that say something yours don't.
  const mineHl = new Set((mine.highlights || []).flatMap(words))
  const missingHighlights = [...new Set(competitors.flatMap((c) => (c.highlights || []).filter((h) => words(h).some((w) => !mineHl.has(w) && !brands.has(w)))))].slice(0, 8)

  // Pricing.
  const pricing = []
  const prices = competitors.map((c) => c.price).filter((p) => p !== null)
  if (mine.price !== null && prices.length) {
    const avg = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length)
    const diff = Math.round(((mine.price - avg) / avg) * 100)
    if (diff > 15) pricing.push(`Your price (₹${mine.price.toLocaleString('en-IN')}) is ${diff}% above the competitors' average (₹${avg.toLocaleString('en-IN')}). Bring it closer, or show why it is worth more (fabric, work, blouse) in the ${meesho ? 'product name, description' : 'title, highlights'} and photos.`)
    else if (diff < -15) pricing.push(`Your price (₹${mine.price.toLocaleString('en-IN')}) is ${-diff}% below the competitors' average (₹${avg.toLocaleString('en-IN')}). There may be room to raise it a little once the listing has ratings.`)
    else pricing.push(`Your price (₹${mine.price.toLocaleString('en-IN')}) is close to the competitors' average (₹${avg.toLocaleString('en-IN')}).`)
  }
  const discounts = competitors.map((c) => c.discount).filter((d) => d !== null && d !== undefined)
  if (discounts.length && mine.discount !== null && mine.discount !== undefined) {
    const avg = Math.round(discounts.reduce((a, b) => a + b, 0) / discounts.length)
    if (mine.discount + 10 < avg) pricing.push(`They show ${avg}% off on average and you show ${mine.discount}%. Buyers compare the discount on search results.`)
  }

  // "Fill the gaps".
  const pains = painPoints(competitors)
  const gaps = []
  if (missingKeywords.length) gaps.push(`Use these words they rank with, where true for your saree, in ${meesho ? 'the product name and the description' : 'Search Keywords, Other Details and the description'}: ${missingKeywords.slice(0, 8).join(', ')}.`)
  if (missingSpecs.length) gaps.push(`Fill the details they have and you don't: ${missingSpecs.join(', ')}.`)
  if (missingHighlights.length) gaps.push('Add Other Details like theirs (see the list), with your own true facts.')
  const maxImages = Math.max(0, ...competitors.map((c) => c.images || 0))
  if (maxImages > (mine.images || 0)) gaps.push(`Add photos: they have up to ${maxImages}, you have ${mine.images || 0}. Include a zoomed view of the fabric and the blouse.`)
  if (meesho && mine.price !== null && prices.length && mine.price > Math.min(...prices) * 1.1) gaps.push(`Meesho shows near-identical sarees side by side and the cheaper one usually gets the order. The lowest of these is ₹${Math.min(...prices).toLocaleString('en-IN')}: check the Price Recommendation tab in the Supplier Panel and match it only if it still leaves you a profit.`)
  if (pains.length) gaps.push(`Answer what their buyers complain about (${pains.map((p) => p.name.toLowerCase()).join('; ')}) in your photos and description, truthfully.`)
  const maxRatings = Math.max(0, ...competitors.map((c) => c.ratings || 0))
  if (maxRatings > (mine.ratings || 0) * 3) gaps.push('They have many more ratings: get reviews on your first orders (a thank-you card in the parcel helps).')

  return { market, names, table, competitors: comp, missingKeywords, missingSpecs, missingHighlights, painPoints: pains, pricing, gaps }
}

/** The competitor analysis as plain text, added to the copied report. */
export function competitorText(cmp) {
  const lines = ['', 'Competitor analysis', `Compared: ${cmp.names.join(' | ')}`]
  for (const row of cmp.table) lines.push(`- ${row.label}: ${row.values.map((v) => v ?? 'not found').join(' | ')}`)
  for (const c of cmp.competitors) lines.push(`- ${c.name}: strengths ${c.strengths.join(', ') || 'none found'}; weaknesses ${c.weaknesses.join(', ') || 'none found'}`)
  if (cmp.painPoints.length) lines.push('Buyer complaints in their reviews:', ...cmp.painPoints.map((p) => `- ${p.name}${p.quotes.length ? `: “${p.quotes[0]}”` : ''}`))
  lines.push('Fill the gaps:', ...cmp.gaps.map((g, k) => `${k + 1}. ${g}`))
  return lines.join('\n')
}

/**
 * A saree being typed on New Catalogue, shaped like a page read by readFlipkartPage, so it can be compared with
 * competitors before it is listed. The title is the one Flipkart is likely to write from the details (Pattern,
 * Occasion, Fabric, Type, Colour; the brand comes from the account). It has no ratings yet.
 */
export function draftAsPage({ template, category, design, price, mrp }) {
  const colour = design?.colours?.[0] || { extra: {} }
  const get = valueReader({ template, category, design, colour })
  const d = detailsOf(get)
  const cols = listingTextColumns(template)
  const specs = {}
  for (const c of template?.columns || []) {
    if (c.hidden || c.rowField || c.source === 'account' || isDescriptionField(c.header) || [cols.keywords, cols.otherDetails, cols.keyFeatures].some((x) => x?.header === c.header)) continue
    const v = get(c.header)
    if (v) specs[c.header] = v
  }
  const title = [d.pattern[0], d.occasion[0]?.split(/\s*&\s*/)[0], d.fabric[0], d.type && lower(d.type) !== lower(d.fabric[0]) ? d.type : '', 'Saree'].filter(Boolean).join(' ') + (d.colour ? ` (${d.colour})` : '')
  const p = num(price)
  const m = num(mrp)
  const descCol = template?.columns.find((c) => isDescriptionField(c.header) && !c.hidden)
  return {
    title, brand: '', price: p, mrp: m, discount: p !== null && m ? Math.round(((m - p) / m) * 100) : null,
    rating: null, ratings: null, reviews: null, images: colour.images?.length || 0, specs,
    highlights: cols.otherDetails ? get(cols.otherDetails.header).split(SEP).map(str).filter(Boolean) : [],
    description: descCol ? get(descCol.header) : '', seller: '', sellerRating: null, unavailable: false, notDeliverable: false,
    delivery: '', url: '', sold: '', reviewTexts: [], reviewSection: '',
  }
}
