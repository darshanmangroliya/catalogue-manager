// Meesho listing check on New Catalogue, after the "Meesho Saree Growth Playbook": the product name formula
// ([Fabric] + [Work / Print] + [Saree style] + Saree with [Blouse type] + [Occasion]), every attribute filled with a
// true value, a description that prevents returns (fabric, length, blouse, work, care, occasion, colour), price below
// MRP, packed weight in the 0–500 g shipping slab, and all photos. Problems are marked Critical / High / Medium / Low
// with a score out of 100. It also suggests a product name and writes a description. No AI.
import { isDescriptionField } from './designs.js'
import { brandsNamed } from './meeshoWords.js'
import { coloursNamed, sareeColourName } from './sareeSwatch.js'
import { blousePhrase, detailsOf, SEVERITIES, suggestDescription, valueReader } from './flipkartAudit.js'

const str = (v) => (v === null || v === undefined ? '' : String(v).trim())
const lower = (v) => str(v).toLowerCase()
const WEIGHT = { Critical: 25, High: 12, Medium: 6, Low: 2 }
const titleCase = (v) => str(v).replace(/(^|[\s(])\p{L}/gu, (c) => c.toUpperCase())
const listText = (list) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`)

// Fabric words buyers type (playbook word bank). Longer ones first so "art silk" is found before "silk".
const FABRICS = ['cotton silk', 'art silk', 'aura silk', 'khadi silk', 'tussar silk', 'georgette', 'chiffon', 'cotton', 'satin', 'crepe', 'linen', 'organza', 'net', 'khadi', 'silk', 'velvet', 'tissue', 'chanderi']
// Regional weaves an art silk saree may only imitate: write "-style" or "look".
export const REGIONAL = /\b(kanjivaram|kanjeevaram|kanchipuram|paithani|patola|pochampally|bandhej silk)\b(?![-\s]?(style|look))/i
export const FESTIVALS = /\b(diwali|navratri|karwa ?chauth|raksha ?bandhan|rakhi|holi|eid|durga puja|ganesh|onam|pongal|teej|haldi|christmas|new year)\b/i
export const GENERIC = /\b(best ?seller|top ?selling|trending|catalogue|catalog|new arrival|hot|viral)\b/i
export const COMBO = /\b(combo|pack of [2-9]|set of [2-9]|2 sarees|two sarees)\b/i
// Brand words seen on Meesho QC reports that the app's word list can't safely swap in every sentence.
const MEESHO_BRAND_WORDS = /\bcare\b/gi
const SMALL = new Set(['saree', 'sarees', 'sari', 'with', 'and', 'for', 'the', 'a', 'of', 'in', 'wear', 'women', 'woman', '&', '|', '-'])

/** Fabric words in a text, e.g. "Cotton Saree" → ['cotton']. */
export function fabricWords(text) {
  let t = ` ${lower(text)} `
  const found = []
  for (const f of FABRICS) {
    const re = new RegExp(`(?<![\\p{L}])${f}(?![\\p{L}])`, 'u')
    if (re.test(t)) {
      found.push(f)
      t = t.replace(new RegExp(`(?<![\\p{L}])${f}(?![\\p{L}])`, 'gu'), ' ')
    }
  }
  return found
}

// "Party" → "Party Wear", "Wedding & Festive" → "Wedding & Festive", "Daily" → "Daily Wear".
const occasionLabel = (o) => {
  const v = str(o)
  if (/wedding|festive|haldi|bridal/i.test(v)) return v
  if (/casual|daily/i.test(v)) return 'Daily Wear'
  return /wear$/i.test(v) ? v : `${v} Wear`
}

/** A product name from the playbook formula (with the colour in front), using only the saree's own details. '' if the fabric isn't known. */
export function suggestName(get, maxLength = 0) {
  const d = detailsOf(get)
  const fabric = titleCase(d.fabric[0])
  if (!fabric) return ''
  let work = d.pattern[0] || ''
  if (!work && d.print[0]) work = /print/i.test(d.print[0]) ? d.print[0] : `${d.print[0]} Print`
  if (lower(work) === lower(fabric) || /^(solid|plain)$/i.test(work)) work = ''
  let style = d.type && !lower(fabric).includes(lower(d.type)) && lower(d.type) !== lower(work) ? d.type : ''
  // Only a pure silk saree is the real regional weave; others are "-style".
  if (style && REGIONAL.test(style) && !/^silk$|pure/i.test(fabric)) style = `${style}-style`
  const blouse = blousePhrase(d.blouseType).replace(' attached to the saree', '')
  // The colour goes first: buyers search by it, and each colour of a design then gets its own name.
  const head = [titleCase(d.shade), fabric, titleCase(work), titleCase(style), 'Saree', blouse && `with ${titleCase(blouse)}`].filter(Boolean).join(' ').replace(/\s+/g, ' ')
  const occasions = [...new Set(d.occasion.map(occasionLabel))]
  for (let n = Math.min(occasions.length, 2); n >= 0; n--) {
    const name = n ? `${head} | ${occasions.slice(0, n).join(' & ')}` : head
    if (!maxLength || name.length <= maxLength) return name
  }
  return maxLength ? head.slice(0, maxLength) : head
}

/**
 * The Meesho check for one design: { score, grade, issues: [{ severity, message }], suggestedName }.
 *   template: the Meesho template, category: the chosen saree category, design: the design on screen,
 *   imageSlots: photos the template takes (4 on Meesho's saree template).
 */
export function auditMeesho({ template, category, design, imageSlots = 4 }) {
  const issues = []
  const add = (severity, message) => issues.push({ severity, message })
  if (!template || !design) return { score: 0, grade: 'Poor', issues, suggestedName: '' }
  const colour = design.colours?.[0] || { extra: {} }
  const get = valueReader({ template, category, design, colour, platform: 'Meesho' })
  const d = detailsOf(get)
  const many = design.colours.length > 1
  const label = (c) => (many ? `Colour ${c + 1}` : 'This saree')
  const nameCol = template.columns.find((c) => c.rowField === 'productName')
  const name = str(design.productName)
  const fabric = lower(d.fabric.join(' '))
  const suggestedName = suggestName(get, nameCol?.maxLength || 0)

  // Product name: the formula, and nothing that isn't true.
  if (nameCol) {
    if (!name) add('Critical', 'Product name is empty. Use the suggested name below, or write: Fabric + Work + Style + Saree with Blouse + Occasion.')
    else {
      const words = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && !SMALL.has(w))
      if (words.length < 3) add('High', `Product name “${name}” is too short. Buyers can't tell this saree apart from others: add fabric, work and blouse.`)
      if (GENERIC.test(name)) add('High', `Product name has “${GENERIC.exec(name)[0]}”. Words like this don't help buyers: name the fabric, work and blouse instead.`)
      const counts = words.reduce((m, w) => m.set(w, (m.get(w) || 0) + 1), new Map())
      const repeated = [...counts].filter(([, n]) => n >= 3).map(([w]) => w)
      const sarees = (name.match(/\bsar(ee|i)s?\b/gi) || []).length
      if (repeated.length || sarees >= 3 || (name.match(/,/g) || []).length >= 2) add('High', 'Product name looks like a list of keywords. Write one clear name with the formula; Meesho and buyers skip keyword walls.')
      if (name.length > 100) add('Medium', `Product name is long (${name.length} characters). The app cuts it short in the grid: put fabric and work first.`)
      if (fabric) {
        const said = fabricWords(name).filter((w) => !fabric.includes(w) && !(w === 'silk' && /silk/.test(fabric)))
        if (said.length) add('Critical', `Product name says “${said.join('”, “')}” but Saree Fabric is ${d.fabric.join(', ')}. This mismatch causes “fabric not as shown” returns.`)
        else if (!fabricWords(name).length) add('Medium', `Product name doesn't say the fabric (${d.fabric.join(', ')}). It's the first word buyers type.`)
      }
      if (blousePhrase(d.blouseType) && !/blouse/i.test(name)) add('Low', 'Product name doesn\'t mention the blouse (e.g. “with Running Blouse”).')
      if (d.occasion.length && !d.occasion.some((o) => o.toLowerCase().split(/[^a-z]+/).some((w) => w.length > 3 && name.toLowerCase().includes(w))) && !/wear|wedding|festive|party/i.test(name)) add('Low', 'Product name has no occasion (e.g. “| Party Wear”).')
      if (FESTIVALS.test(name)) add('Low', `Product name has a festival word (“${FESTIVALS.exec(name)[0]}”). Remove it after the festival.`)
      if (REGIONAL.test(name) && !/^silk$|pure/i.test(fabric)) add('Medium', `Product name says “${REGIONAL.exec(name)[0]}” for ${d.fabric[0] || 'a non-silk'} saree. Write “${REGIONAL.exec(name)[0]}-style” unless it's the real weave.`)
      if (COMBO.test(name) && /single|^1$/i.test(d.netQuantity)) add('High', `Product name says “${COMBO.exec(name)[0]}” but Net Quantity is ${d.netQuantity}. Set Net Quantity to the number of sarees in the pack.`)
    }
  }

  // Claims that must be true: pure silk and handloom.
  const descCol = template.columns.find((c) => isDescriptionField(c.header) && !c.hidden)
  const desc = descCol ? get(descCol.header) : ''
  const text = `${name} ${desc}`
  // Words Meesho's QC refuses as brands ("Care(Warning) detected in PRODUCT DESCRIPTION … INVALID").
  const brandWords = [...new Set([...text.matchAll(MEESHO_BRAND_WORDS)].map((m) => m[0]))]
  if (brandWords.length) add('Critical', `Meesho refuses “${brandWords.join('”, “')}” as a brand word in the name or description, and marks the row INVALID. Write “Cold water wash only” or “Dry clean only” without the word “care”.`)

  // The other colours get this text with colour 1's name replaced by their own. Text that calls colour 1 something else
  // ("Mauve" while Color is Purple) would stay as it is, so a peach saree is sold as mauve.
  const shade = sareeColourName(colour.extra)
  if (many && shade) {
    const has = (t, w) => Boolean(w) && ` ${lower(t).replace(/[^\p{L}\p{N}]+/gu, ' ')} `.includes(` ${lower(w)} `)
    for (const [what, t] of [['Product name', name], ['Description', desc]]) {
      const other = has(t, shade) || has(t, design.textShade) ? [] : coloursNamed(t)
      if (other.length) add('Critical', `${what} says “${other[0]}” but Color is ${shade}, so all ${design.colours.length} colours would say “${other[0]}”. Write “${shade}” there; each other colour then gets its own name.`)
    }
  }

  // Other names in the template's own brand list. Meesho may read them as a brand, but doesn't always.
  const brandCol = template.columns.find((c) => /^brand( name)?$/i.test(c.header) && c.options?.length)
  const own = brandCol ? lower(get(brandCol.header)) : ''
  const brands = brandCol ? brandsNamed(text, brandCol.options).filter((b) => lower(b) !== own) : []
  if (brands.length) add('Medium', `“${brands.join('”, “')}” ${brands.length === 1 ? 'is' : 'are'} also in Meesho's brand list, so Meesho may flag it. Use another word if you can.`)

  if (/\bpure silk\b/i.test(text) && !/^silk$|pure/i.test(fabric)) add('High', `“Pure silk” is written but Saree Fabric is ${d.fabric.join(', ') || 'not set'}. Write it only for pure silk.`)
  if (/\bhand ?loom\b/i.test(text)) {
    if (/power/i.test(d.loom)) add('Critical', '“Handloom” is written but Loom Type is Powerloom. Buyers complain and return it.')
    else if (!d.loom) add('Medium', '“Handloom” is written but Loom Type is empty. Fill Loom Type honestly.')
  }

  // Description.
  if (descCol) {
    if (!desc) add('High', 'Product Description is empty. Write fabric, saree and blouse length, blouse type, work, washing and occasion, or press “Fill empty details”.')
    else {
      if (desc.length < 200) add('High', `Description is short (${desc.length} characters). Add fabric, saree and blouse length, blouse type, work, washing and occasion.`)
      if (/#\w/.test(desc) || ((desc.match(/,/g) || []).length >= 6 && (desc.match(/[.!?](\s|$)/g) || []).length <= 1)) add('High', 'Description looks like keywords or hashtags. Write real information in sentences.')
      const missing = [
        ['the fabric', d.fabric[0] && !lower(desc).includes(lower(d.fabric[0]))],
        ['the colour', d.shade && !lower(desc).includes(lower(d.shade))],
        ['the blouse', !/blouse/i.test(desc)],
        ['the length', !/\d(\.\d+)?\s*(m\b|mtr|metre|meter)/i.test(desc)],
      ].filter(([, miss]) => miss).map(([w]) => w)
      if (missing.length) add('Medium', `Description doesn't say ${listText(missing)}. Missing details lead to returns.`)
      if (!/wash|dry ?clean/i.test(desc)) add('Low', 'Description has no washing advice (e.g. “dry clean only” or “hand wash”).')
      // The blouse in the text must match the Blouse field (a shared description may have been written from Flipkart's).
      if (/running/i.test(d.blouseType) && /unstitched|separate blouse/i.test(desc)) add('High', `Description says “${/unstitched|separate blouse/i.exec(desc)[0]}” but Blouse is ${d.blouseType}. Make them match: a blouse that differs from the listing is returned.`)
      else if (/separate|unstitched/i.test(d.blouseType) && /running blouse/i.test(desc)) add('High', `Description says “running blouse” but Blouse is ${d.blouseType}. Make them match.`)
    }
  }

  // Empty attributes: fill every one, optional ones too, with the true value.
  const empty = template.columns.filter((c) => c.recommended && !c.hidden && !isDescriptionField(c.header) && !get(c.header)).map((c) => c.header)
  if (empty.length) add(empty.length >= 3 ? 'High' : 'Medium', `${empty.length} detail${empty.length === 1 ? ' is' : 's are'} empty: ${empty.slice(0, 8).join(', ')}${empty.length > 8 ? '…' : ''}. Fill every one with the true value: blanks make buyers ask or return.`)

  // Photos.
  design.colours.forEach((cz, c) => {
    const n = cz.images?.length || 0
    if (!n) add('Critical', `${label(c)} has no main photo.`)
    else if (n < Math.min(3, imageSlots)) add('High', `${label(c)} has only ${n} photo${n === 1 ? '' : 's'}. Add pallu, border close-up and blouse photos (Meesho takes ${imageSlots}).`)
    else if (n < imageSlots) add('Medium', `${label(c)} has ${n} of ${imageSlots} photos. Use all ${imageSlots}: drape, pallu, border or fabric close-up, blouse.`)
  })

  // Price and weight.
  const price = Number(design.price)
  const mrp = Number(design.mrp)
  if (Number.isFinite(price) && Number.isFinite(mrp) && price > 0 && mrp > 0) {
    if (price >= mrp) add('Critical', 'Meesho price must be below the MRP.')
  } else add('High', 'Type the Meesho price and the MRP.')
  const weight = Number(get('Net Weight (gms)'))
  if (Number.isFinite(weight) && weight > 500) add('Medium', `Net weight is ${weight} g, over the 0–500 g shipping slab, so each order pays more shipping. Weigh the packed parcel; a light mailer often keeps it under 500 g.`)

  issues.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity))
  const score = Math.max(0, 100 - issues.reduce((n, i) => n + WEIGHT[i.severity], 0))
  return { score, grade: score >= 85 ? 'Good' : score >= 60 ? 'Needs work' : 'Poor', issues, suggestedName }
}

/** What "Fill empty details" writes for Meesho: { [description header]: text } when the description is empty. */
export function autoFillMeesho({ template, category, design }) {
  if (!template || !design) return {}
  const colour = design.colours?.[0] || { extra: {} }
  const get = valueReader({ template, category, design, colour, platform: 'Meesho' })
  const descCol = template.columns.find((c) => isDescriptionField(c.header) && !c.hidden && c.source === 'row')
  if (!descCol || get(descCol.header)) return {}
  const v = suggestDescription(get, { colourNote: true })
  return v ? { [descCol.header]: v } : {}
}
