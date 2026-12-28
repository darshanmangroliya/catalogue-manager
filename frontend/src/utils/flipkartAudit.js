// Flipkart listing check on New Catalogue, after the "Flipkart Listing Audit" guide: the things Flipkart's search
// ranks a listing on that can be checked before upload (filled details, description, search keywords, other details,
// photos, MRP and discount), each problem marked Critical / High / Medium / Low, and a score out of 100.
// It also writes Search Keywords, Other Details and a description from the saree's own details, for empty fields
// only. No AI: everything here is worked out from what is typed and saved in the app.
import { isColourField, isDescriptionField } from './designs.js'
import { allowedValue, overrideKey } from './platforms.js'
import { sareeColourName } from './sareeSwatch.js'

// Asks valueReader for the saree's real shade (Rama), which Flipkart's Color may not have.
const SHADE = '(shade)'

const SEP = '::'
const str = (v) => (v === null || v === undefined ? '' : String(v).trim())
const parts = (v) => str(v).split(SEP).map((x) => x.trim()).filter(Boolean)
// Dropdown answers that mean "nothing" (Type of Embroidery "None", Embroidery Method "NA").
const real = (v) => parts(v).filter((x) => !/^(none|na|n\/a|no|-|not applicable)$/i.test(x))
// Meesho gives lengths as plain numbers ("5.5", "0.8"), Flipkart as "5.5m" or a number of metres.
const metres = (v) => (/^\d+(\.\d+)?$/.test(str(v)) ? `${str(v)} m` : str(v))
const lower = (v) => str(v).toLowerCase()
const sentenceCase = (v) => lower(v).replace(/^./, (c) => c.toUpperCase())
const uniq = (list) => [...new Map(list.filter(Boolean).map((x) => [x.toLowerCase(), x])).values()]
const listText = (list) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`)

export const SEARCH_KEYWORDS = /^search keywords?$/i
export const OTHER_DETAILS = /^other details$/i
export const KEY_FEATURES = /^key features?$/i
// Flipkart: "Please enter a maximum of 5 keywords".
export const MAX_KEYWORDS = 5
export const MIN_DESCRIPTION = 250
// Flipkart's image sheet: "All the images should have minimum image resolution of 200x800" (width x height). Buyers
// can only zoom in on photos that are large enough, so a photo under ZOOM_SIZE on its longer side gets a note.
export const MIN_IMAGE = { width: 200, height: 800 }
export const ZOOM_SIZE = 1000

export const SEVERITIES = ['Critical', 'High', 'Medium', 'Low']
const WEIGHT = { Critical: 25, High: 12, Medium: 6, Low: 2 }

// Offers and promotion text: Flipkart's description rules don't allow them ("no hyperlinks, additional offers, or
// promotion text").
const PROMO = /\b(free|offers?|discounts?|sale|cheapest|cheap|best price|lowest price|guarantee[d]?|cod|cash on delivery|buy now|limited stock)\b|\d+\s*%\s*off/i

/** The template's listing text columns (Search Keywords, Other Details, Key Features), by kind. Hidden ones are left out. */
export function listingTextColumns(template) {
  const usable = (c) => c && !c.hidden && ['row', 'category', 'fixed'].includes(c.source)
  const find = (re) => template?.columns.find((c) => re.test(str(c.header)) && usable(c)) || null
  return { keywords: find(SEARCH_KEYWORDS), otherDetails: find(OTHER_DETAILS), keyFeatures: find(KEY_FEATURES) }
}

/**
 * Reads the value Flipkart's file gets for a column, for one colour of a design: typed for the colour, typed for
 * the design, the category's value, or the value saved on the template.
 */
export function valueReader({ template, category, design, colour, platform = 'Flipkart' }) {
  const categoryValues = category?.presets?.find((p) => p.template === template?.id)?.values || {}
  const byHeader = new Map((template?.columns || []).map((c) => [lower(c.header), c]))
  return (header) => {
    if (header === SHADE) return sareeColourName(colour?.extra)
    const c = byHeader.get(lower(header))
    if (!c) return ''
    const typed = isColourField(c.header) ? colour?.extra?.[c.header] : design?.extra?.[c.header]
    const own = (isColourField(c.header) ? colour?.extra : design?.extra)?.[overrideKey(platform, c.header)]
    if (str(own) && !allowedValue(c, typed)) return str(own)
    if (str(typed)) return str(typed)
    if (c.source === 'category') return str(categoryValues[c.header]) || str(c.defaultValue)
    if (c.source === 'fixed') return str(c.fixedValue)
    if (c.source === 'row' && isDescriptionField(c.header)) return str(categoryValues[c.header])
    return ''
  }
}

// The saree details the suggestions are written from, read through `get` (header → value).
export function detailsOf(get) {
  const first = (...headers) => {
    for (const h of headers) {
      const v = real(get(h))
      if (v.length) return v
    }
    return []
  }
  return {
    colour: first('Color')[0] || first('Brand Color')[0] || '',
    shade: get(SHADE) || first('Color')[0] || first('Brand Color')[0] || '', // the name the text uses
    // Flipkart names first, then Meesho's.
    fabric: first('Fabric', 'Saree Fabric'),
    purity: first('Sari Purity', 'Saree Purity')[0] || '',
    type: first('Type')[0] || '',
    pattern: first('Pattern'),
    print: first('Pattern/Print Type', 'Print or Pattern Type'),
    occasion: first('Occasion'),
    decorative: first('Decorative Material'),
    embroidery: first('Type of Embroidery')[0] || '',
    border: first('Border Details', 'Border'),
    borderWidth: first('Border Width')[0] || '',
    pallu: first('Pallu Details')[0] || '',
    ornamentation: first('Ornamentation'),
    loom: first('Loom Type')[0] || '',
    netQuantity: first('Net Quantity (N)', 'Net Quantity')[0] || '',
    blouseType: first('Blouse Piece Type', 'Blouse')[0] || '',
    blouseFabric: first('Blouse Fabric'),
    blouseColour: first('Blouse Color')[0] || '',
    blouseLength: metres(first('Blouse Piece Length (m)', 'Blouse Piece Length', 'Blouse Length Size')[0]),
    length: metres(first('Sari Length', 'Saree Length', 'Saree Length Size')[0]),
    style: first('Sari Style', 'Saree Style')[0] || '',
    care: first('Fabric Care'),
  }
}

// "Unstitched" → "unstitched blouse piece", Meesho "Running Blouse" → "running blouse attached to the saree".
// '' when the saree has no blouse.
export function blousePhrase(type) {
  const t = lower(type)
  if (!t || /^(no|without)\b/.test(t)) return ''
  return `${/blouse/.test(t) ? t : `${t} blouse piece`}${/running/.test(t) ? ' attached to the saree' : ''}`
}

// "Party & Festive" → "party wear saree", "Wedding & Festive" → "wedding saree" …
function occasionKeyword(o) {
  const v = lower(o)
  if (/wedding|bridal/.test(v)) return 'wedding saree'
  if (/party/.test(v)) return 'party wear saree'
  if (/festive|festival/.test(v)) return 'festive saree'
  if (/casual|daily/.test(v)) return 'daily wear saree'
  if (/formal|office|work/.test(v)) return 'office wear saree'
  if (/traditional|ethnic/.test(v)) return 'traditional saree'
  return v ? `${v} saree` : ''
}

/** Up to 5 search keywords from the saree's details, joined with "::" as Flipkart's file takes them. '' if too little is known. */
export function suggestKeywords(get) {
  const d = detailsOf(get)
  const fabric = lower(d.fabric[0])
  const type = lower(d.type)
  const colour = lower(d.shade)
  const work = lower(d.decorative[0])
  if (!fabric && !type) return ''
  const list = uniq([
    fabric && `${fabric} saree for women`,
    type && type !== fabric && `${type} saree`,
    colour && `${colour} ${fabric || type || ''} saree`.replace(/\s+/g, ' '),
    ...d.occasion.map(occasionKeyword),
    work && `${work} work saree`,
    ...d.print.map((p) => `${lower(p)} saree`),
    lower(d.blouseType) === 'unstitched' && 'saree with blouse piece',
    'saree for women',
  ])
  return list.length >= 2 ? list.slice(0, MAX_KEYWORDS).join(SEP) : ''
}

/** 3 to 5 short points for "Other Details" (shown to buyers on flipkart.com), joined with "::". '' if too little is known. */
export function suggestOtherDetails(get) {
  const d = detailsOf(get)
  const points = []
  if (d.fabric.length) points.push(`${d.fabric.join(' and ')} fabric${d.purity && !/blend/i.test(d.purity) ? ` (${d.purity.toLowerCase()})` : ''}${d.type ? `, ${d.type} style` : ''}`)
  const design = uniq([...d.print, ...d.pattern])
  if (d.decorative.length || design.length) points.push(`${listText([...d.decorative.map((x) => `${x} work`), ...design.map((x) => x.toLowerCase())])} design`.replace(/^./, (c) => c.toUpperCase()))
  if (d.border.length) points.push(`${listText(d.border)} border`)
  if (d.blouseType) {
    const blouse = [d.blouseLength, d.blouseFabric[0] && d.blouseFabric[0].toLowerCase(), blousePhrase(d.blouseType)].filter(Boolean).join(' ')
    points.push(!blousePhrase(d.blouseType) ? 'Comes without a blouse piece' : `${d.length ? `${d.length} saree with ` : 'Comes with '}${blouse}`)
  } else if (d.length) points.push(`Saree length ${d.length}`)
  if (d.occasion.length) points.push(`Ideal for ${listText(d.occasion.map((o) => o.toLowerCase()))}`)
  // No "Care:" label: Meesho refuses "Care" as a brand word, and the description is shared with Meesho.
  if (d.care.length) points.push(sentenceCase(d.care.join(', ')))
  return points.length >= 3 ? points.slice(0, 5).join(SEP) : ''
}

/** 3 short Key Features (fabric, design, blouse or occasion), joined with "::". '' if too little is known. */
export function suggestKeyFeatures(get) {
  const d = detailsOf(get)
  const points = []
  if (d.fabric.length) points.push(`${d.fabric.join(' and ')} fabric${d.type ? ` ${d.type}` : ''} saree`)
  const design = uniq([...d.print, ...d.pattern])
  if (d.decorative.length || design.length) points.push(`${listText([...d.decorative.map((x) => `${x} work`), ...design.map((x) => x.toLowerCase())])} design`.replace(/^./, (c) => c.toUpperCase()))
  if (d.border.length) points.push(`${listText(d.border)} border`)
  if (blousePhrase(d.blouseType)) points.push(`With ${[d.blouseLength, blousePhrase(d.blouseType)].filter(Boolean).join(' ')}`)
  if (d.occasion.length) points.push(`Ideal for ${listText(d.occasion.map((o) => o.toLowerCase()))}`)
  return points.length >= 3 ? points.slice(0, 3).join(SEP) : ''
}

// The words of a keyword, lower case and sorted, so "saree silk" and "Silk Saree" count as the same keyword.
const wordKey = (k) => lower(k).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ')

/** Search keywords that repeat an earlier one: [{ keyword, same }] (same words, any order or case). */
export function repeatedKeywords(list) {
  const seen = new Map()
  const out = []
  for (const k of list) {
    const key = wordKey(k)
    if (!key) continue
    if (seen.has(key)) out.push({ keyword: k, same: seen.get(key) })
    else seen.set(key, k)
  }
  return out
}

/**
 * The saree's details (Flipkart's attributes: Fabric, Pattern, Occasion …) filled and empty, the way the guide
 * compares "back-end attributes filled". Counts the template's dropdown and recommended details, not SKU, photos,
 * price, account details or the listing text fields. { filled, total, empty: [header], emptyOptional: [header] }
 */
export function detailsFilled(template, get) {
  const counted = (template?.columns || []).filter((c) => !c.hidden && !c.rowField && c.source !== 'account'
    && !isDescriptionField(c.header) && !SEARCH_KEYWORDS.test(str(c.header)) && !OTHER_DETAILS.test(str(c.header)) && !KEY_FEATURES.test(str(c.header))
    && (c.recommended || c.options?.length))
  const empty = counted.filter((c) => !get(c.header))
  return { filled: counted.length - empty.length, total: counted.length, empty: empty.map((c) => c.header), emptyOptional: empty.filter((c) => !c.recommended).map((c) => c.header) }
}

/** A plain description from the saree's details, naming colour 1 (each other colour gets its own colour names). '' if too little is known. */
export function suggestDescription(get, { colourNote = false } = {}) {
  const d = detailsOf(get)
  if (!d.fabric.length && !d.type) return ''
  const fabric = d.fabric.length ? d.fabric.join(' and ').toLowerCase() : ''
  const lines = []
  const what = [d.shade.toLowerCase(), fabric, d.type && lower(d.type) !== fabric ? d.type : ''].filter(Boolean).join(' ')
  // "Block" → "block print"; "Woven Design", "Ethnic Motifs" stay as they are.
  const design = uniq([...d.print.map((p) => (/print|design|woven|motif|weave/i.test(p) ? p : `${p} print`)), ...d.pattern]).map((x) => x.toLowerCase())
  const work = d.decorative.map((x) => x.toLowerCase())
  lines.push(`This ${what} saree${design.length || work.length ? ` has ${listText(design)}${design.length ? ' design' : ''}${design.length && work.length ? ' with ' : ''}${work.length ? `${listText(work)} work` : ''}` : ' is made for everyday elegance'}.`)
  if (d.border.length) lines.push(`It has a ${listText(d.border.map((x) => x.toLowerCase()))} border that frames the drape beautifully.`)
  if (blousePhrase(d.blouseType)) {
    lines.push(`It comes with ${['a', d.blouseLength, d.blouseColour && d.blouseColour.toLowerCase(), d.blouseFabric[0] && d.blouseFabric[0].toLowerCase(), blousePhrase(d.blouseType)].filter(Boolean).join(' ')}${d.length ? `, and the saree is ${d.length} long` : ''}.`)
  } else if (d.length) lines.push(`The saree is ${d.length} long.`)
  if (d.occasion.length) lines.push(`A good choice for ${listText(d.occasion.map((o) => o.toLowerCase()))} occasions.`)
  if (d.care.length) lines.push(`${sentenceCase(d.care.join(', '))}.`)
  // Meesho: an honest colour note prevents "colour is different" returns.
  if (colourNote && d.shade) lines.push(`Colour: ${d.shade.toLowerCase()}; it may look slightly different on some screens.`)
  lines.push('Pair it with matching jewellery for a complete traditional look.')
  // The details again, in the words buyers search with.
  const facts = [
    d.fabric.length && `Fabric: ${d.fabric.join(', ')}`,
    d.type && `Type: ${d.type}`,
    design.length && `Pattern: ${uniq([...d.print, ...d.pattern]).join(', ')}`,
    d.border.length && `Border: ${d.border.join(', ')}`,
    d.length && `Saree length: ${d.length}`,
    d.blouseType && `Blouse piece: ${d.blouseType}`,
  ].filter(Boolean)
  if (facts.length >= 2) lines.push(`${facts.join('. ')}.`)
  return lines.join(' ')
}

/**
 * The Flipkart check for one design: { score, grade, issues: [{ severity, message }] }, issues most serious first.
 *   template: the Flipkart template, category: the chosen saree category, design: the design on screen,
 *   price / mrp: its Flipkart price, imageSlots: photos the template takes,
 *   imageSizes: { url: { width, height } } of the photos measured so far (photos not measured yet are skipped).
 * Also returns details: { filled, total } of the saree's details.
 */
export function auditDesign({ template, category, design, price, mrp, imageSlots = 8, imageSizes = {} }) {
  const issues = []
  const add = (severity, message) => issues.push({ severity, message })
  if (!template || !design) return { score: 0, grade: 'Poor', issues, details: { filled: 0, total: 0 } }
  const colour = design.colours?.[0] || { extra: {} }
  const get = valueReader({ template, category, design, colour })
  const d = detailsOf(get)
  const cols = listingTextColumns(template)
  const many = design.colours.length > 1
  const label = (c) => (many ? `Colour ${c + 1}` : 'This saree')

  // Photos: Flipkart asks for front, back, side, blouse and zoomed views.
  design.colours.forEach((cz, c) => {
    const n = cz.images?.length || 0
    if (!n) add('Critical', `${label(c)} has no main photo. Listings without photos are not shown.`)
    else if (n < 4) add('High', `${label(c)} has only ${n} photo${n === 1 ? '' : 's'}. Add at least 4 (front, back, side, blouse); top listings use 5 or more.`)
    else if (n < Math.min(5, imageSlots)) add('Low', `${label(c)} has ${n} photos. A zoomed close-up of the fabric or border helps buyers decide (Flipkart takes up to ${imageSlots}).`)
    const sized = (cz.images || []).map((url, k) => ({ k, size: imageSizes[url] })).filter((x) => x.size?.width && x.size?.height)
    const tooSmall = sized.filter(({ size }) => size.width < MIN_IMAGE.width || size.height < MIN_IMAGE.height)
    const noZoom = sized.filter(({ size }) => !tooSmall.some((t) => t.size === size) && Math.max(size.width, size.height) < ZOOM_SIZE)
    const which = (list) => listText(list.map(({ k, size }) => `photo ${k + 1} (${size.width} × ${size.height})`))
    if (tooSmall.length) add(tooSmall.some((x) => x.k === 0) ? 'Critical' : 'High', `${label(c)}: ${which(tooSmall)} ${tooSmall.length === 1 ? 'is' : 'are'} under Flipkart's minimum of ${MIN_IMAGE.width} × ${MIN_IMAGE.height} pixels and may be refused.`)
    if (noZoom.length) add('Low', `${label(c)}: ${which(noZoom)} ${noZoom.length === 1 ? 'is' : 'are'} under ${ZOOM_SIZE} pixels on the longer side, so buyers can't zoom in on the fabric.`)
  })

  // Description.
  const descCol = template.columns.find((c) => isDescriptionField(c.header) && !c.hidden)
  if (descCol) {
    const desc = get(descCol.header)
    if (!desc) add('Critical', 'Description is empty. Write 3 to 5 lines about the saree, or press “Fill empty details”.')
    else {
      if (desc.length < MIN_DESCRIPTION) add('High', `Description is short (${desc.length} characters). Write at least ${MIN_DESCRIPTION}: fabric, work, border, blouse and occasion.`)
      if (descCol.maxLength && desc.length > descCol.maxLength) add('High', `Description is too long (${desc.length} of ${descCol.maxLength} characters).`)
      const missing = [['the colour', d.shade], ['the fabric', d.fabric[0]], ['the word “saree”', 'saree']].filter(([, w]) => w && !lower(desc).includes(lower(w)) && !(w === 'saree' && /\bsari\b/i.test(desc)))
      if (missing.length) add('Medium', `Description doesn't mention ${listText(missing.map(([name, w]) => (w === 'saree' ? name : `${name} (${w})`)))}. Buyers search with these words.`)
      if (PROMO.test(desc)) add('High', `Description has offer or promotion words (“${PROMO.exec(desc)[0]}”). Flipkart doesn't allow offers or promotion text in it.`)
    }
  }

  // Search keywords (back-end, up to 5).
  if (cols.keywords) {
    const k = parts(get(cols.keywords.header))
    if (!k.length) add('High', 'Search Keywords are empty. Add up to 5 phrases buyers type, e.g. “art silk saree for women”, “wedding saree”.')
    else if (k.length < 3) add('Medium', `Only ${k.length} search keyword${k.length === 1 ? '' : 's'}. Flipkart takes 5: add more phrases buyers type.`)
    else if (k.length < MAX_KEYWORDS) add('Low', `${k.length} search keywords. Flipkart takes 5.`)
    if (k.length > MAX_KEYWORDS) add('Medium', `${k.length} search keywords. Flipkart takes at most 5; the rest may be ignored.`)
    const repeats = repeatedKeywords(k)
    if (repeats.length) add('Medium', `Search keyword${repeats.length === 1 ? '' : 's'} repeated: ${repeats.map((r) => (lower(r.keyword) === lower(r.same) ? `“${r.keyword}”` : `“${r.keyword}” (same words as “${r.same}”)`)).join(', ')}. Each of the ${MAX_KEYWORDS} keywords should bring different searches.`)
    if (k.some((x) => PROMO.test(x))) add('Medium', 'Search Keywords have offer or promotion words. Use words buyers search for the saree itself.')
  }

  // Other details (shown to buyers on flipkart.com, so they count for search).
  if (cols.otherDetails) {
    const o = parts(get(cols.otherDetails.header))
    if (!o.length) add('High', 'Other Details are empty. They show to buyers on Flipkart: add 3 to 5 short points (fabric, work, blouse, occasion).')
    else if (o.length < 3) add('Medium', `Other Details have ${o.length} point${o.length === 1 ? '' : 's'}. Add at least 3.`)
    if (o.some((x) => PROMO.test(x))) add('High', 'Other Details have offer or promotion words. Flipkart doesn\'t allow them.')
  }
  if (cols.keyFeatures) {
    const f = parts(get(cols.keyFeatures.header))
    if (!f.length) add('Low', 'Key Features are empty. Add 3 short features, or press “Fill empty details”.')
    else if (f.length < 3) add('Low', `Key Features have ${f.length} point${f.length === 1 ? '' : 's'}. Add 3.`)
    if (f.some((x) => PROMO.test(x))) add('High', 'Key Features have offer or promotion words. Flipkart doesn\'t allow them.')
  }

  // Empty specifications: every filled detail counts for Flipkart's catalogue quality score and its filters.
  const textCols = new Set(Object.values(cols).filter(Boolean).map((c) => c.header))
  const empty = template.columns.filter((c) => c.recommended && !c.hidden && !textCols.has(c.header) && !isDescriptionField(c.header) && !get(c.header)).map((c) => c.header)
  if (empty.length) add(empty.length >= 3 ? 'High' : 'Medium', `${empty.length} detail${empty.length === 1 ? ' is' : 's are'} empty: ${empty.slice(0, 8).join(', ')}${empty.length > 8 ? '…' : ''}. Every filled detail raises Flipkart's catalogue quality score and puts the saree in more filters.`)
  const details = detailsFilled(template, get)
  const optional = details.emptyOptional
  if (optional.length) add('Low', `${details.filled} of ${details.total} details filled. Optional ones still empty: ${optional.slice(0, 8).join(', ')}${optional.length > 8 ? '…' : ''}. Top listings fill them too.`)

  // MRP and discount.
  const p = Number(price)
  const m = Number(mrp)
  if (Number.isFinite(p) && Number.isFinite(m) && p > 0 && m > 0) {
    if (p > m) add('Critical', 'Selling price is more than the MRP.')
    else {
      const off = Math.round(((m - p) / m) * 100)
      if (off === 0) add('Medium', 'Selling price equals the MRP, so no discount shows. Most saree listings on page 1 show a discount.')
      else if (off > 80) add('Medium', `${off}% off looks unreal and Flipkart may question the MRP. Keep the MRP close to the real price.`)
    }
  } else add('High', 'Type the selling price and the MRP.')

  issues.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity))
  const score = Math.max(0, 100 - issues.reduce((n, i) => n + WEIGHT[i.severity], 0))
  return { score, grade: score >= 85 ? 'Good' : score >= 60 ? 'Needs work' : 'Poor', issues, details: { filled: details.filled, total: details.total } }
}

/**
 * What "Fill empty details" writes for a design: { [header]: value } for the empty listing text fields it can
 * write (Search Keywords, Other Details, Key Features, Description), from the saree's details. Fields already filled are left alone.
 */
export function autoFill({ template, category, design }) {
  if (!template || !design) return {}
  const colour = design.colours?.[0] || { extra: {} }
  const get = valueReader({ template, category, design, colour })
  const cols = listingTextColumns(template)
  const out = {}
  if (cols.keywords && !get(cols.keywords.header)) {
    const v = suggestKeywords(get)
    if (v) out[cols.keywords.header] = v
  }
  if (cols.otherDetails && !get(cols.otherDetails.header)) {
    const v = suggestOtherDetails(get)
    if (v) out[cols.otherDetails.header] = v
  }
  if (cols.keyFeatures && !get(cols.keyFeatures.header)) {
    const v = suggestKeyFeatures(get)
    if (v) out[cols.keyFeatures.header] = v
  }
  const descCol = template.columns.find((c) => isDescriptionField(c.header) && !c.hidden && c.source === 'row')
  if (descCol && !get(descCol.header)) {
    const v = suggestDescription(get)
    if (v) out[descCol.header] = v
  }
  return out
}

