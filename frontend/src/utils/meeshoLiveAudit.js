// Listing Audit of a live Meesho listing: the seller saves the product page from meesho.com ("Webpage, HTML only")
// and the app reads it and checks it on what moves a saree on Meesho: the product name (Meesho shows the name the
// seller wrote, unlike Flipkart), every detail filled, the description, photos, price against MRP, rating and reviews,
// what the seller's own buyers complain about, and stock. No AI: every finding is worked out by fixed rules.
//
// A saved Meesho page is a Next.js page: the product's data is usually in the <script id="__NEXT_DATA__"> JSON, so that
// is read first, by key names rather than by a fixed path (Meesho changes the layout of that data). The page text is
// the fallback ("₹499 ₹1,299 62% off", "4.1 ★ 1,234 Ratings, 210 Reviews", "Saree Fabric : Art Silk"). What can't be
// found is reported as "Not found", never guessed.
import { blousePhrase, detailsOf, SEVERITIES, valueReader } from './flipkartAudit.js'
import { isDescriptionField } from './designs.js'
import { COMBO, fabricWords, FESTIVALS, GENERIC, REGIONAL, suggestName } from './meeshoAudit.js'
import { meta, pageText, painPoints, textOf } from './liveListingAudit.js'

const str = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim())
const lower = (v) => str(v).toLowerCase()
const num = (v) => {
  if (v === null || v === undefined || typeof v === 'boolean' || typeof v === 'object') return null
  const n = Number(String(v).replace(/[₹,\s]/g, ''))
  return Number.isFinite(n) && String(v).trim() !== '' ? n : null
}
const listText = (list) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`)
const WEIGHT = { Critical: 20, High: 10, Medium: 5, Low: 2 }

// The saree details Meesho shows under "Product Details", used when no Meesho template is saved in the app.
export const MEESHO_DETAILS = ['Saree Fabric', 'Blouse', 'Blouse Fabric', 'Pattern', 'Blouse Pattern', 'Net Quantity (N)', 'Saree Length Size',
  'Blouse Length Size', 'Occasion', 'Border', 'Print or Pattern Type', 'Color', 'Ornamentation', 'Transparency', 'Type', 'Pallu Details']

// Page label → template header, where the page words it differently.
const SAME_AS = { fabric: 'saree fabric', 'sari fabric': 'saree fabric', colour: 'color', 'blouse type': 'blouse', 'net quantity': 'net quantity (n)',
  'saree length': 'saree length size', 'blouse length': 'blouse length size', 'blouse piece length': 'blouse length size', 'print type': 'print or pattern type' }
const normLabel = (v) => { const l = lower(v).replace(/:$/, ''); return SAME_AS[l] || l }

// Labels on the page that are not saree details.
const NOT_DETAILS = /^(name|sizes?|country of origin|manufacturer|packer|importer|marketed by|sold by|seller|price|mrp|delivery|returns?|free delivery|cash on delivery|description|product details)$/i

// ------------------------------------------------------------------------------------------------------------------
// Reading the page

// Every JSON blob on the page: Next.js data, other application/json scripts and JSON-LD.
function pageJson(doc) {
  const out = []
  for (const s of doc.querySelectorAll('script#__NEXT_DATA__, script[type="application/json"], script[type="application/ld+json"]')) {
    try { out.push(JSON.parse(s.textContent)) } catch { /* not JSON */ }
  }
  return out
}

// Walks a JSON value, calling visit(obj) on every object (depth-limited: saved pages can hold large trees).
function walkJson(value, visit, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 40) return
  if (Array.isArray(value)) { for (const v of value) walkJson(v, visit, depth + 1); return }
  visit(value)
  for (const v of Object.values(value)) walkJson(v, visit, depth + 1)
}

// The first value under any of `keys` found anywhere inside `root` that passes `ok`.
function findKey(root, keys, ok = (v) => v !== null && v !== undefined && v !== '') {
  let found
  walkJson(root, (o) => {
    if (found !== undefined) return
    for (const k of keys) if (k in o && ok(o[k])) { found = o[k]; return }
  })
  return found
}

const IMAGE_KEYS = ['images', 'product_images', 'productImages', 'image_urls', 'image']
const imageList = (v) => [].concat(v || []).map((x) => (typeof x === 'string' ? x : x?.url || x?.image_url || x?.src || '')).filter((u) => /^https?:|^\/\//.test(u))

// The product object in the page's JSON: the object with a name and photos that has the most product-like keys.
function jsonProduct(blobs) {
  let best = null
  let bestScore = 0
  const KEYS = ['price', 'mrp', 'original_price', 'description', 'product_id', 'catalog_id', 'review_summary', 'supplier_name', 'suppliers', 'min_product_price', 'offers', 'aggregateRating']
  for (const blob of blobs) {
    walkJson(blob, (o) => {
      if (typeof o.name !== 'string' || !o.name.trim()) return
      const photos = IMAGE_KEYS.some((k) => imageList(o[k]).length)
      if (!photos) return
      const score = KEYS.filter((k) => k in o).length + 1
      if (score > bestScore) { best = o; bestScore = score }
    })
  }
  return best
}

// Same photo at different sizes: images.meesho.com/images/products/<id>/<file>_512.webp → <file>.
const photoId = (u) => {
  const m = /\/products\/\d+\/([a-z0-9]+)(?:_\d+)?\.[a-z]+/i.exec(u || '')
  return m ? m[1] : String(u || '').replace(/[?#].*$/, '')
}

// "Saree Fabric : Art Silk" lines from the Product Details text (one per line in the JSON, one per element on the page).
function detailLines(text) {
  const specs = {}
  const free = []
  for (const raw of String(text || '').split(/\r?\n|<br\s*\/?>/i)) {
    const line = str(raw.replace(/<[^>]+>/g, ' '))
    if (!line) continue
    const m = /^([A-Za-z][A-Za-z ()/&.-]{1,38}?)\s*:\s*(.+)$/.exec(line)
    if (m && !/^https?$/i.test(m[1])) {
      const label = str(m[1])
      if (!NOT_DETAILS.test(label) && !(label in specs)) specs[label] = str(m[2])
      else if (/^sizes?$/i.test(label)) {
        // "Sizes : Free Size (Saree Length Size: 5.5 m, Blouse Length Size: 0.8 m)"
        for (const [, k, v] of m[2].matchAll(/(Saree Length(?: Size)?|Blouse Length(?: Size)?)\s*:\s*([\d.]+\s*m?)/gi)) specs[k.replace(/(Length)$/i, '$1 Size')] ||= str(v)
      }
    } else free.push(line)
  }
  return { specs, free: free.join(' ') }
}

// The page's "Label : Value" elements, when the JSON has no details.
function domDetails(doc) {
  const specs = {}
  for (const el of doc.querySelectorAll('p, li, span, div')) {
    if (el.children.length > 2) continue
    const t = textOf(el)
    if (t.length > 120 || !t.includes(':')) continue
    Object.assign(specs, Object.fromEntries(Object.entries(detailLines(t).specs).filter(([k]) => !(k in specs))))
  }
  return specs
}

// Buyer reviews in the JSON: objects with a star rating and a comment.
function jsonReviews(blobs) {
  const out = []
  const seen = new Set()
  for (const blob of blobs) {
    walkJson(blob, (o) => {
      const text = str(o.comments ?? o.comment ?? o.review_text ?? o.reviewBody ?? o.review)
      const rating = num(o.rating ?? o.ratingValue ?? o.reviewRating?.ratingValue)
      if (!text || text.length < 3 || rating === null || rating < 1 || rating > 5 || seen.has(text)) return
      seen.add(text)
      out.push({ rating: Math.round(rating), text })
    })
  }
  return out.slice(0, 60)
}

/**
 * Reads a saved Meesho product page (an HTML Document), in the same shape as readFlipkartPage so the competitor
 * comparison works on both: { market: 'Meesho', title, brand, price, mrp, discount, rating, ratings, reviews, images,
 *   specs, highlights: [], description, seller, sellerRating, unavailable, notDeliverable, delivery, url, sold,
 *   reviewTexts, reviewSection }. Every field is null or empty when it isn't on the page.
 */
export function readMeeshoPage(doc) {
  const blobs = pageJson(doc)
  const product = jsonProduct(blobs)
  const text = pageText(doc)
  const p = product || {}

  const titleTag = str(doc.querySelector('title')?.textContent).replace(/\s*[|-]\s*Meesho.*$/i, '').replace(/^Buy\s+/i, '').replace(/\s+(Online\s+)?at\s+(Rs\.?|₹).*$/i, '').replace(/\s+Online (at|@).*$/i, '')
  const title = str(p.name) || textOf(doc.querySelector('h1')) || meta(doc, 'og:title').replace(/\s*[|-]\s*Meesho.*$/i, '') || titleTag

  // Price: Meesho's JSON and the page show the selling price first, then the MRP struck through, then "x% off".
  const offers = [].concat(p.offers || [])[0] || {}
  const priceRun = /₹\s?([\d,]+)\s+₹\s?([\d,]+)\s+(\d{1,2})\s?%\s?off/i.exec(text)
  const price = num(p.price) ?? num(p.min_product_price) ?? num(p.discounted_price) ?? num(offers.price) ?? num(offers.lowPrice)
    ?? (priceRun ? num(priceRun[1]) : num((/₹\s?([\d,]+)/.exec(text) || [])[1]))
  let mrp = num(p.mrp) ?? num(p.original_price) ?? num(findKey(p, ['mrp', 'original_price'], (v) => num(v) !== null)) ?? (priceRun ? num(priceRun[2]) : null)
  const discountText = priceRun ? Number(priceRun[3]) : num((/\b(\d{1,2})\s?%\s?off\b/i.exec(text) || [])[1])
  if (mrp === null && price !== null && discountText) mrp = Math.round(price / (1 - discountText / 100))
  if (mrp !== null && price !== null && mrp < price) mrp = null
  const discount = price !== null && mrp ? Math.round(((mrp - price) / mrp) * 100) : discountText

  // Ratings: "4.1 ★ 1,234 Ratings, 210 Reviews" (also "Ratings •" or "Ratings and").
  const rr = /(?:\b([1-5](?:\.\d)?)\s*★?\s+)?([\d,]+)\s+Ratings?\s*[,•·&]?\s*(?:and\s+)?([\d,]+)\s+Reviews?/i.exec(text)
  const agg = p.aggregateRating || findKey(blobs, ['review_summary', 'reviewSummary', 'rating_summary', 'aggregateRating'], (v) => v && typeof v === 'object') || {}
  const aggData = agg.data && typeof agg.data === 'object' ? agg.data : agg
  const noRatings = /\b(no ratings|no reviews yet|be the first to (rate|review))\b/i.test(text)
  const rating = num(aggData.average_rating ?? aggData.averageRating ?? aggData.ratingValue ?? aggData.rating) ?? (rr && rr[1] ? Number(rr[1]) : null)
  const ratings = num(aggData.rating_count ?? aggData.ratingCount ?? aggData.total_ratings) ?? (rr ? num(rr[2]) : noRatings ? 0 : null)
  const reviews = num(aggData.review_count ?? aggData.reviewCount ?? aggData.total_reviews) ?? (rr ? num(rr[3]) : noRatings ? 0 : null)

  // Photos: the product's list in the JSON, or the gallery's images.meesho.com photos.
  const fromJson = IMAGE_KEYS.flatMap((k) => imageList(p[k]))
  const fromPage = [...doc.querySelectorAll('img')].map((i) => i.getAttribute('src') || '').filter((u) => /meesho\.com\/images\/products\//i.test(u))
  const images = Math.max(new Set(fromJson.map(photoId)).size, new Set(fromPage.map(photoId)).size, meta(doc, 'og:image') ? 1 : 0)

  // Details and description: Meesho puts both in one "Product Details" text.
  const rawDesc = typeof p.description === 'string' ? p.description : str(findKey(blobs, ['full_details', 'product_details', 'description'], (v) => typeof v === 'string' && /:\s/.test(v)))
  const fromText = detailLines(rawDesc)
  const specs = Object.keys(fromText.specs).length ? fromText.specs : domDetails(doc)
  // Details the JSON gives as a list: [{ name: 'Saree Fabric', value: 'Art Silk' }].
  walkJson(p, (o) => {
    const label = str(o.name ?? o.label ?? o.key)
    const value = str(o.value ?? o.values)
    if (label && value && label.length < 40 && value.length < 200 && o !== p && !NOT_DETAILS.test(label) && !(label in specs) && typeof (o.value ?? o.values) !== 'object') specs[label] = value
  })

  const supplierObj = [].concat(p.suppliers || p.supplier || [])[0]
  const supplier = findKey(blobs, ['supplier_name', 'supplierName', 'shop_name'], (v) => typeof v === 'string' && v.trim()) || (typeof supplierObj?.name === 'string' ? supplierObj.name : '')
  const soldBy = /\bSold By\s+(.{2,40}?)\s+([1-5](?:\.\d)?)\s*★?\s+[\d,]+\s+Ratings?/i.exec(text) || /\bSold By\s+(.{2,40}?)(?=\s+(?:View Shop|Follow|[1-5]\.\d))/i.exec(text)
  const sellerRating = num(findKey(blobs, ['supplier_rating', 'shop_rating', 'average_supplier_rating'], (v) => num(v) !== null && num(v) <= 5))
    ?? num(supplierObj && typeof supplierObj === 'object' ? supplierObj.average_rating ?? supplierObj.rating : null) ?? (soldBy && soldBy[2] ? Number(soldBy[2]) : null)

  const reviewTexts = jsonReviews(blobs)
  const reviewStart = text.search(/Product Ratings (&|and) Reviews|Ratings (&|and) Reviews/i)
  return {
    market: 'Meesho',
    title: str(title),
    brand: '',
    price,
    mrp,
    discount: discount ?? null,
    rating,
    ratings,
    reviews,
    images,
    specs,
    highlights: [],
    // Only the seller's own words: the "Label : Value" lines are the details above.
    description: fromText.free,
    seller: str(supplier) || (soldBy ? str(soldBy[1]) : ''),
    sellerRating,
    unavailable: p.in_stock === false || p.is_out_of_stock === true || /\b(out of stock|sold out|currently unavailable)\b/i.test(text),
    notDeliverable: false,
    delivery: '',
    url: str(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')) || meta(doc, 'og:url'),
    sold: '',
    reviewTexts,
    reviewSection: reviewStart >= 0 ? text.slice(reviewStart, reviewStart + 4000) : '',
  }
}

/** Reads a saved Meesho page from its HTML text (in the browser, or with a DOMParser passed in for tests). */
export function readMeeshoHtml(html, Parser = globalThis.DOMParser) {
  return readMeeshoPage(new Parser().parseFromString(html, 'text/html'))
}

/** True when the HTML looks like a page saved from meesho.com. */
export const isMeeshoHtml = (html) => /meesho/i.test(String(html).slice(0, 200000))

// ------------------------------------------------------------------------------------------------------------------
// The audit

const AREAS = {
  title: 'Product name and keywords',
  specs: 'Product details',
  content: 'Description',
  images: 'Photos',
  price: 'Price and MRP',
  reviews: 'Ratings and reviews',
  complaints: 'What your buyers say',
  stock: 'Stock',
}

// What to do about each kind of complaint in the seller's own reviews (same names as PAIN_POINTS).
const FIX = {
  'Colour different from the photo': 'Retake photo 1 in daylight without filters, and name the exact shade in the product name and Color (e.g. “Maroon”, not “Red”).',
  'Fabric thin, see-through or cheap': 'Say the fabric weight and feel truthfully (e.g. “lightweight, soft”), set Transparency honestly, and add a close-up photo of the fabric.',
  'Not like the photo': 'Use real photos of the saree you ship, without heavy editing; show the border and pallu as they are.',
  'Blouse piece missing or poor': 'Make Blouse, Blouse Fabric and the description match what is in the parcel, and show the blouse in a photo.',
  'Length too short': 'Write the saree and blouse lengths in the description and check the Size fields.',
  'Damaged, torn or used': 'Check every saree before packing and use a sealed poly bag; damaged parcels come back as returns.',
  Smell: 'Air the sarees before packing and keep stock away from damp.',
  'Work, zari or print poor': 'Add a close-up photo of the work and say what it is (e.g. “zari woven”, “printed”), so buyers aren\'t surprised.',
  'Late delivery': 'Dispatch the same or next day: late dispatch lowers ranking on every catalogue.',
}

/**
 * Audits a page read by readMeeshoPage. template (optional): the Meesho template, so the details it takes are the
 * ones counted. Returns { score, grade, summary, rootCauses: [text], issues: [{ severity, area, message, action }],
 * missingKeywords: [], specs: { filled, total, empty: [] }, actions: [text], complaints: [{ name, quotes }], suggestedName }.
 */
export function auditMeeshoLive(page, { template } = {}) {
  const issues = []
  const add = (severity, area, message, action) => issues.push({ severity, area: AREAS[area], message, action })
  const specsByLabel = new Map(Object.entries(page.specs || {}).map(([k, v]) => [normLabel(k), v]))
  const get = (header) => str(specsByLabel.get(normLabel(header)))
  const d = detailsOf(get)
  const name = str(page.title)
  const title = lower(name)
  const desc = str(page.description)
  const allText = lower(`${name} ${desc}`)
  const has = (t, word) => word && new RegExp(`\\b${lower(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t)
  const fabric = lower(d.fabric.join(' '))
  const suggestedName = suggestName(get)

  // Product name: on Meesho it is the seller's own text and the strongest search signal.
  if (!name) add('Critical', 'title', 'The product name could not be read from the page.', 'Save the page again as “Webpage, HTML only” from the product page itself.')
  else {
    const words = title.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !['saree', 'sarees', 'sari', 'with', 'and', 'for', 'women', 'wear'].includes(w))
    if (!/\bsar(ee|i)s?\b/.test(title)) add('High', 'title', 'The product name doesn\'t have the word “saree”.', 'Put “Saree” in the name: it is the word every buyer types.')
    if (words.length < 3) add('High', 'title', `The product name “${name}” is too short to match buyers' searches.`, `Rename it with the formula: Colour + Fabric + Work + Style + Saree with Blouse | Occasion${suggestedName ? `, e.g. “${suggestedName}”` : ''}.`)
    if (GENERIC.test(name)) add('High', 'title', `The product name has “${GENERIC.exec(name)[0]}”, which no buyer searches for.`, 'Replace filler words with the fabric, work and blouse.')
    const counts = words.reduce((m, w) => m.set(w, (m.get(w) || 0) + 1), new Map())
    if ([...counts.values()].some((n) => n >= 3) || (name.match(/,/g) || []).length >= 3) add('High', 'title', 'The product name reads like a keyword list.', 'Write one clear name with the formula; Meesho and buyers skip keyword walls.')
    if (fabric) {
      const said = fabricWords(name).filter((w) => !fabric.includes(w) && !(w === 'silk' && /silk/.test(fabric)))
      if (said.length) add('Critical', 'title', `The product name says “${said.join('”, “')}” but Saree Fabric is ${d.fabric.join(', ')}.`, 'Make the name and Saree Fabric say the same fabric: a mismatch brings “fabric not as shown” returns.')
      else if (!fabricWords(name).length) add('High', 'title', `The product name doesn't say the fabric (${d.fabric.join(', ')}).`, 'Put the fabric near the start of the name: it is the first word buyers type after “saree”.')
    }
    const missing = [['the colour', d.colour], ['the work or pattern', d.pattern[0] && !/^(solid|plain)$/i.test(d.pattern[0]) ? d.pattern[0] : ''], ['the style', d.type && !fabric.includes(lower(d.type)) ? d.type : '']]
      .filter(([, w]) => w && !has(title, w))
    if (missing.length) add(missing.length >= 2 ? 'Medium' : 'Low', 'title', `The product name doesn't have ${listText(missing.map(([n, w]) => `${n} (${w})`))}.`, 'Add them to the name where true: buyers search by colour and work.')
    if (blousePhrase(d.blouseType) && !/blouse/i.test(name)) add('Low', 'title', 'The product name doesn\'t mention the blouse.', 'Add “with Running Blouse” or “with Blouse Piece”.')
    if (REGIONAL.test(name) && !/^silk$|pure/i.test(fabric)) add('Medium', 'title', `The name says “${REGIONAL.exec(name)[0]}” for ${d.fabric[0] || 'a non-silk'} saree.`, `Write “${REGIONAL.exec(name)[0]}-style” unless it is the real weave.`)
    if (/\bpure silk\b/i.test(allText) && fabric && !/^silk$|pure/i.test(fabric)) add('High', 'title', `“Pure silk” is written but Saree Fabric is ${d.fabric.join(', ')}.`, 'Remove “pure silk”: claims that aren\'t true bring returns and low ratings.')
    if (FESTIVALS.test(name)) add('Low', 'title', `The name has a festival word (“${FESTIVALS.exec(name)[0]}”).`, 'Remove the festival word once the festival is over.')
    if (COMBO.test(name) && /single|^1$/i.test(d.netQuantity)) add('High', 'title', `The name says “${COMBO.exec(name)[0]}” but Net Quantity is ${d.netQuantity}.`, 'Set Net Quantity to the number of sarees in the pack, or remove the combo words.')
    if (name.length > 110) add('Low', 'title', `The product name is long (${name.length} characters) and is cut short in search results.`, 'Put colour, fabric and work in the first 50 characters.')
  }

  // Search phrases from the saree's own details that the name and description don't have.
  const occasionWord = (o) => (/wedding|bridal/i.test(o) ? 'wedding saree' : /party/i.test(o) ? 'party wear saree' : /festive/i.test(o) ? 'festive saree' : /casual|daily/i.test(o) ? 'daily wear saree' : '')
  const missingKeywords = [...new Set([
    d.fabric[0] && `${lower(d.fabric[0])} saree`,
    d.type && !fabric.includes(lower(d.type)) && `${lower(d.type)} saree`,
    d.colour && `${lower(d.colour)} saree`,
    d.pattern[0] && !/^(solid|plain)$/i.test(d.pattern[0]) && `${lower(d.pattern[0])} saree`,
    ...d.occasion.map(occasionWord),
    blousePhrase(d.blouseType) && 'saree with blouse',
  ].filter(Boolean))].filter((k) => !k.split(' ').every((w) => has(allText, w)))
  if (missingKeywords.length >= 2) add(missingKeywords.length >= 4 ? 'High' : 'Medium', 'title', `Search phrases buyers use for this saree are missing from the name and description: ${missingKeywords.map((k) => `“${k}”`).join(', ')}.`, `Use ${missingKeywords.slice(0, 3).map((k) => `“${k}”`).join(', ')} in the name or description where true.`)

  // Product details.
  const counted = template
    ? template.columns.filter((c) => !c.hidden && !c.rowField && c.source !== 'account' && !isDescriptionField(c.header) && (c.recommended || c.options?.length)
      && !/^(gst|hsn|country of origin|variation|brand|group id|generic name|net quantity|net weight)/i.test(str(c.header))).map((c) => c.header)
    : MEESHO_DETAILS
  const emptySpecs = counted.filter((h) => !get(h))
  const specs = { filled: counted.length - emptySpecs.length, total: counted.length, empty: emptySpecs }
  if (!Object.keys(page.specs || {}).length) add('High', 'specs', 'No product details could be read from the page.', 'Check the listing shows its Product Details on meesho.com; if it does, send the saved page so the reading can be fixed.')
  else if (emptySpecs.length) {
    const share = specs.filled / Math.max(1, specs.total)
    add(share < 0.6 ? 'High' : emptySpecs.length >= 3 ? 'Medium' : 'Low', 'specs', `${specs.filled} of ${specs.total} details are filled. Empty: ${emptySpecs.slice(0, 10).join(', ')}${emptySpecs.length > 10 ? '…' : ''}.`, 'Fill every empty detail with the true value: blank details keep the saree out of buyers\' filters (fabric, occasion, pattern).')
  }

  // Description: the seller's own words under Product Details.
  if (!desc) add('Medium', 'content', 'No description of your own shows under Product Details, only the detail list.', 'Write 3 to 5 lines: fabric and feel, saree and blouse length, blouse type, work, washing and occasion (New Catalogue\'s “Fill empty details” writes one).')
  else {
    if (desc.length < 150) add('Medium', 'content', `The description is short (${desc.length} characters).`, 'Add fabric and feel, lengths, blouse, work, washing and occasion: missing facts lead to returns.')
    if (/#\w/.test(desc)) add('Medium', 'content', 'The description has hashtags.', 'Write real information in sentences instead of hashtags.')
    const notSaid = [['the fabric', d.fabric[0] && !has(lower(desc), d.fabric[0])], ['the blouse', !/blouse/i.test(desc)], ['the length', !/\d(\.\d+)?\s*(m\b|mtr|metre|meter)/i.test(desc) && !get('Saree Length Size')], ['washing advice', !/wash|dry ?clean/i.test(desc)]]
      .filter(([, miss]) => miss).map(([w]) => w)
    if (notSaid.length) add('Low', 'content', `The description doesn't say ${listText(notSaid)}.`, 'Add them: buyers return sarees that surprise them.')
  }

  // Photos.
  if (!page.images) add('Critical', 'images', 'No product photos could be read from the page.', 'Check the listing has photos on meesho.com.')
  else if (page.images < 3) add('High', 'images', `Only ${page.images} photo${page.images === 1 ? '' : 's'}.`, 'Add drape, pallu, border close-up and blouse photos: fewer photos means fewer orders from the same visits.')
  else if (page.images < 4) add('Medium', 'images', `${page.images} photos.`, 'Use every photo slot: drape, pallu, border or fabric close-up, blouse.')

  // Price and MRP.
  if (page.price === null) add('Medium', 'price', 'The price could not be read from the page.', 'Check the listing is live and in stock.')
  else {
    if (page.mrp && page.price >= page.mrp) add('High', 'price', 'No discount shows: the price is the same as the MRP.', 'Keep the MRP a real price above the Meesho price; buyers compare the “% off” in search.')
    if (page.discount > 85) add('Low', 'price', `${page.discount}% off looks unreal next to the MRP.`, 'Keep the MRP close to a real price.')
  }

  // Ratings and reviews.
  if (page.ratings === null && page.rating === null) add('Low', 'reviews', 'Ratings and reviews could not be read from the page.', 'Check them on meesho.com.')
  else if (!page.ratings) add('High', 'reviews', 'The listing has no ratings yet, so it ranks below sarees with a history.', 'Get the first orders: a small daily Meesho Ads budget for 1 to 2 weeks, or a lower price for a while.')
  else {
    if (page.rating !== null && page.rating < 3.5) add('Critical', 'reviews', `The rating is ${page.rating}. Below 3.5 Meesho shows the saree much less.`, 'Read the low reviews and fix the cause before spending on ads; see “What your buyers say”.')
    else if (page.rating !== null && page.rating < 3.9) add('High', 'reviews', `The rating is ${page.rating}. Sarees around it are usually 4 or above.`, 'Fix what buyers complain about and make the photos and description honest about it.')
    if (page.reviews !== null && page.reviews < 10) add('Medium', 'reviews', `Only ${page.reviews} written review${page.reviews === 1 ? '' : 's'} (${page.ratings} rating${page.ratings === 1 ? '' : 's'}).`, 'A thank-you card in the parcel asking for a review helps.')
  }
  if (page.sellerRating !== null && page.sellerRating < 4) add('Medium', 'reviews', `The supplier rating is ${page.sellerRating}.`, 'Cut returns, cancellations and late dispatch: they count for every catalogue you have.')

  // The seller's own buyers' complaints (4-star reviews too: "good but colour is different").
  const complaints = painPoints([page], { maxStars: 4 })
  for (const c of complaints) add(c.quotes.length >= 2 || c.listings ? 'High' : 'Medium', 'complaints', `Buyers say: ${c.name.toLowerCase()}${c.quotes[0] ? ` (“${c.quotes[0]}”)` : ''}.`, FIX[c.name] || 'Fix the cause and make the listing honest about it.')

  if (page.unavailable) add('Critical', 'stock', 'The page says the saree is out of stock.', 'Add inventory in the Supplier Panel: out-of-stock catalogues drop out of search.')

  issues.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity))
  const score = Math.max(0, 100 - issues.reduce((n, i) => n + WEIGHT[i.severity], 0))
  const grade = score >= 85 ? 'Good' : score >= 60 ? 'Needs work' : 'Poor'
  const serious = issues.filter((i) => i.severity === 'Critical' || i.severity === 'High')
  const rootCauses = [...new Set(serious.map((i) => i.area))].map((area) => `${area}: ${serious.filter((i) => i.area === area).map((i) => i.message).join(' ')}`)
  const counts = SEVERITIES.map((s) => [s, issues.filter((i) => i.severity === s).length]).filter(([, n]) => n)
  const summary = `Score ${score}/100 (${grade}). ${counts.map(([s, n]) => `${n} ${s}`).join(', ')}. ${rootCauses.length ? `The main reasons for low orders are in ${listText([...new Set(serious.map((i) => i.area.toLowerCase()))])}.` : 'No critical or high problems: compare it with 2 or 3 competitors next, especially on price and photo 1.'}`
  const actions = [...new Set(issues.map((i) => i.action).filter(Boolean))]
  return { score, grade, summary, rootCauses, issues, missingKeywords, specs, actions, complaints, suggestedName }
}

/** The Meesho audit as plain text, to copy into notes or a chat. */
export function meeshoAuditText(page, audit) {
  const lines = [`Meesho Listing Audit: ${page.title || 'listing'}`, '', '1. Executive summary', audit.summary, '']
  lines.push('2. Root causes', ...(audit.rootCauses.length ? audit.rootCauses.map((r) => `- ${r}`) : ['- None found']), '')
  lines.push('3. Issues', ...audit.issues.map((i) => `- [${i.severity}] ${i.area}: ${i.message}`), '')
  lines.push('4. Search phrases missing from the name and description', ...(audit.missingKeywords.length ? audit.missingKeywords.map((k) => `- ${k}`) : ['- None found']), '')
  if (audit.suggestedName) lines.push(`Suggested name: ${audit.suggestedName}`, '')
  lines.push('5. Detail gaps', `- ${audit.specs.filled} of ${audit.specs.total} filled`, ...audit.specs.empty.map((h) => `- Empty: ${h}`), '')
  lines.push('6. Prioritised actions', ...audit.actions.map((a, k) => `${k + 1}. ${a}`))
  return lines.join('\n')
}

/**
 * A saree being typed on New Catalogue, shaped like a page read by readMeeshoPage, so it can be compared with
 * competitors before it is listed. The name is the one typed (or the suggested one). It has no ratings yet.
 */
export function draftAsMeeshoPage({ template, category, design }) {
  const colour = design?.colours?.[0] || { extra: {} }
  const get = valueReader({ template, category, design, colour, platform: 'Meesho' })
  const specs = {}
  for (const c of template?.columns || []) {
    if (c.hidden || c.rowField || c.source === 'account' || isDescriptionField(c.header) || /^(image|gst|hsn|meesho price|mrp|wrong|inventory|net weight|manufacturer|packer|importer|country)/i.test(str(c.header))) continue
    const v = get(c.header)
    if (v) specs[c.header] = v
  }
  const descCol = template?.columns.find((c) => isDescriptionField(c.header) && !c.hidden)
  const price = num(design?.price)
  const mrp = num(design?.mrp)
  return {
    market: 'Meesho', title: str(design?.productName) || suggestName(get), brand: '', price, mrp,
    discount: price !== null && mrp ? Math.round(((mrp - price) / mrp) * 100) : null,
    rating: null, ratings: null, reviews: null, images: colour.images?.length || 0, specs, highlights: [],
    description: descCol ? get(descCol.header) : '', seller: '', sellerRating: null, unavailable: false, notDeliverable: false,
    delivery: '', url: '', sold: '', reviewTexts: [], reviewSection: '',
  }
}

