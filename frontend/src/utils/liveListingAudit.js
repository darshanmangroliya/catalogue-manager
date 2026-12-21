// Listing Audit of a live Flipkart listing, after Step 1 of the "Flipkart Listing Audit" guide: the seller saves the
// product page from flipkart.com ("Webpage, HTML only") and the app reads it and checks it on the guide's ranking
// factors: title keywords, specifications filled, highlights, description, photos, price / MRP / discount, ratings
// and reviews, and delivery. No AI: every finding is worked out from the page by fixed rules.
//
// Flipkart's page has no fixed markup (class names change often), so the page is read from what is steady: the
// product's JSON-LD data, meta tags, the <h1> title, specification tables, and the page text ("1,234 Ratings &
// 120 Reviews", "75% off"). What can't be found is reported as "Not found", never guessed.
import { detailsOf, suggestKeywords } from './flipkartAudit.js'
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
function pageText(doc) {
  const out = []
  const walk = (node) => {
    if (node.nodeType === 3) { const t = node.nodeValue.trim(); if (t) out.push(t); return }
    if (node.nodeType !== 1 || /^(script|style|noscript|template|svg)$/i.test(node.tagName)) return
    for (const child of node.childNodes) walk(child)
  }
  if (doc.body) walk(doc.body)
  return out.join(' ').replace(/\s+/g, ' ')
}

const textOf = (el) => {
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

const meta = (doc, name) => str(doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content'))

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
  if (missingKeywords.length) add(missingKeywords.length >= 3 ? 'High' : 'Medium', 'title', `Search phrases buyers use for this saree are missing from the title, highlights and description: ${missingKeywords.map((k) => `“${k}”`).join(', ')}.`, 'Add them to Search Keywords (up to 5) and use them in the description and Other Details.')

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
    if (PROMO.test(page.description)) add('High', 'content', `The description has offer or promotion words (“${PROMO.exec(page.description)[0]}”).`, 'Remove them: Flipkart doesn\'t allow offers or promotion text in the description.')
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
