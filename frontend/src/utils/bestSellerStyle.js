// "Best seller style" on New Catalogue: reads the order of the parts in the title of a listing that sells well (fabric,
// main design, work, border, blouse, colours, occasion), and writes this saree's title in that order, with a matching
// description. Only the saree's own details are used: the words of the example are never copied. No AI.
import { blousePhrase, detailsOf, valueReader } from './flipkartAudit.js'
import { REGIONAL } from './meeshoAudit.js'
import { colourText, ownText, swapColourNames } from './designs.js'
import { coloursNamed, sareeColourName } from './sareeSwatch.js'

// The two listings the style started from. The seller can add more; those are kept in the app's settings.
export const EXAMPLES = [
  { name: 'NEW MORLO 006', title: 'Kanjivaram Soft Silk Saree Peacock Zari Woven Big Border with Contrast Blouse (Cream & Green) | Party Wear' },
  { name: 'New Morlo 001', title: 'Royal Peacock & Floral Jacquard Banarasi Silk Saree with Antique Gold Zari' },
]
export const MAX_NAME = 150 // when the template has no limit of its own
export const MAX_TITLES = 20

// The details asked in the window: [key, label, example].
export const PARTS = [
  ['type', 'Saree type', 'e.g. Banarasi'], ['fabric', 'Fabric', 'e.g. Soft Silk'], ['design', 'Main design', 'e.g. Peacock'], ['work', 'Work', 'e.g. Zari Woven'],
  ['border', 'Border', 'e.g. Big Border'], ['blouse', 'Blouse', 'e.g. Contrast Blouse'], ['occasion', 'Occasion', 'e.g. Party Wear'],
]

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
const lower = (v) => clean(v).toLowerCase()
const titleCase = (v) => clean(v).replace(/(^|[\s(&])\p{Ll}/gu, (c) => c.toUpperCase())
const uniq = (list) => [...new Map(list.filter(Boolean).map((x) => [x.toLowerCase(), x])).values()]
const listText = (list) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
const withArticle = (t) => (/(?:motifs|designs|prints|flowers|checks|stripes)$/i.test(t) ? t : `${/^[aeiou]/i.test(t) ? 'an' : 'a'} ${t}`)
// Small letters for a sentence, but names of places keep their capital: "Banarasi silk".
const inSentence = (t) => lower(t).replace(new RegExp(FIND.type.source, 'gi'), (w) => w.replace(/^./, (c) => c.toUpperCase()))
// Meesho's Blouse Color list spells it "Lavendar".
const colourName = (v) => clean(v).replace(/^lavendar$/i, 'Lavender')
const same = (a, b) => lower(a) === lower(b)

// ---- Reading the example ----
const FIND = {
  type: /\b(?:kanjivaram|kanjeevaram|kanchipuram|banarasi|paithani|patola|pochampally|chanderi|bandhani|jamdani|maheshwari|gadwal|kasavu|leheriya|chikankari|tussar|mysore|assam)\b(?:[- ]style\b)?/i,
  fabric: /\b(?:(?:soft|art|cotton|litchi|dola|satin|khadi|pure|raw|kora|jute|poly|tissue|organza|vichitra)\s+)?(?:silk|cotton|georgette|chiffon|crepe|satin|organza|linen|velvet|tissue|net|khadi|viscose|rayon|polyester|mulmul)\b/i,
  saree: /\b(?:sarees?|saris?)\b/i,
  design: /\b(?:peacock|floral|flowers?|paisley|motifs?|butt[ai]s?|butis?|elephant|geometric|leaf|lotus|bird|parrot|checks?|checked|stripes?|striped|dots?|temple|mango|jaal|jaali)\b/gi,
  work: [/\bzari\b(?:\s+(?:woven|weaving|work))?/i, /\b(?:woven|weaving|jacquard|embroider\w*|sequins?|printed|digital print|stone work|mirror work|gota)\b/i],
  border: /\bborder\b/i,
  blouse: /\bblouse\b(?:\s+piece\b)?/i,
  occasion: /\b(?:party|wedding|bridal|festive|festival|casual|daily|office|traditional|pooja|function)\b(?:\s*(?:&|and)\s*\w+)?(?:\s+wear\b)?/i,
}

/** The order of the parts in a title: { order: [part], joins: { part: 'with' | '|' | 'for' }, brackets, designs }, or null if it can't be read. */
export function readStyle(title) {
  const t = clean(title)
  const at = []
  const add = (part, m) => { if (m) at.push({ part, from: m.index, to: m.index + m[0].length }) }
  const designs = [...t.matchAll(FIND.design)].filter((m) => !/^\s*border\b/i.test(t.slice(m.index + m[0].length)))
  for (const part of ['type', 'fabric', 'saree', 'border', 'blouse', 'occasion']) add(part, FIND[part].exec(t))
  add('design', designs[0])
  add('work', FIND.work[0].exec(t) || FIND.work[1].exec(t))
  const bracket = /\([^)]*\)/.exec(t)
  const colour = bracket ? null : coloursNamed(t)[0]
  add('colour', bracket || (colour && Object.assign([colour], { index: t.indexOf(colour) })))
  if (!at.some((x) => x.part === 'saree') || at.length < 3) return null
  at.sort((a, b) => a.from - b.from)
  const joins = {}
  at.forEach((x, i) => {
    const between = t.slice(i ? at[i - 1].to : 0, x.from)
    if (between.includes('|')) joins[x.part] = '|'
    else if (/\bwith\b/i.test(between)) joins[x.part] = 'with'
    else if (/\bfor\b/i.test(between)) joins[x.part] = 'for'
  })
  return { order: at.map((x) => x.part), joins, brackets: !colour, designs: Math.min(designs.length || 1, 2) }
}

// ---- This saree's details ----
const isPart = (v) => Boolean(clean(v)) && !/^(?:no|without)\b|^not applicable$/i.test(clean(v))
const NOT_A_DESIGN = /zari|woven|solid|plain|self|embellish|embroider|^printed$|dyed|jacquard|brocade/i
const NEEDS_PRINT = /^(?:block|digital|foil|abstract|graphic|animal|leopard|tiger|zebra)$/i

/** The details of one colour from Meesho's fields, and from Flipkart's where Meesho has none. */
function detailsFor({ used, category, design, colour }) {
  const all = ['Meesho', 'Flipkart'].filter((m) => used[m]).map((m) => detailsOf(valueReader({ template: used[m], category, design, colour, platform: m })))
  const out = { ...all[0] }
  for (const [k, v] of Object.entries(all[1] || {})) if (!out[k]?.length) out[k] = v
  return out
}

const coloursOf = (d) => ({ shade: colourName(d.shade), blouse: isPart(d.blouseColour) ? colourName(d.blouseColour) : '' })

/** The words for each part, from the form and the saree category: { type, fabric, … }. `body` is the body colour, when Color names another one. */
function partsFrom(details, body, designs) {
  const d = details[0]
  const fabric = titleCase(d.fabric[0])
  let type = isPart(d.type) ? titleCase(d.type).replace(/\s+sarees?$/i, '') : ''
  if (type && lower(fabric).includes(lower(type))) type = ''
  // Only a pure silk saree is the real regional weave; others are "-style" (the same rule as the Meesho listing check).
  if (type && REGIONAL.test(type) && !/^silk$|pure/i.test(fabric)) type = `${type}-style`
  const patterns = [...d.print, ...d.pattern].filter(isPart)
  const design = uniq(patterns.filter((p) => !NOT_A_DESIGN.test(p)).map((p) => titleCase(NEEDS_PRINT.test(p) ? `${p} Print` : p))).slice(0, designs).join(' & ')
  const isWoven = patterns.some((p) => /woven/i.test(p))
  const zari = patterns.find((p) => /zari/i.test(p)) || (d.decorative.some((x) => /zari/i.test(x)) ? (isWoven ? 'Zari Woven' : 'Zari Work') : '')
  const work = titleCase(zari || (isWoven ? 'Woven' : patterns.some((p) => /embroider/i.test(p)) ? 'Embroidered' : ''))
  const size = /big|broad|wide|large/i.test(d.borderWidth) ? 'Big' : /small|narrow|thin/i.test(d.borderWidth) ? 'Small' : ''
  const kind = d.border.filter(isPart).map((b) => titleCase(b.replace(/\s*\b(?:border|design)\b/gi, ''))).find((b) => b && !/^(?:solid|embellished)$/i.test(b) && !lower(work).includes(lower(b))) || ''
  const noBorder = /^no\b/i.test(d.borderWidth) || (d.border.length > 0 && !d.border.some(isPart))
  const border = noBorder || (!size && !d.border.some(isPart)) ? '' : clean(`${size} ${kind} Border`)
  const hasBlouse = Boolean(blousePhrase(d.blouseType))
  const contrast = (d.blouseType ? hasBlouse : true) && details.every((x) => { const c = coloursOf(x); return c.blouse && c.shade && !same(c.blouse, body || c.shade) })
  const blouse = contrast ? 'Contrast Blouse' : !hasBlouse ? '' : /running/i.test(d.blouseType) ? 'Running Blouse' : /^stitched/i.test(d.blouseType) ? 'Stitched Blouse' : 'Blouse Piece'
  const occ = clean(d.occasion.filter(isPart)[0]).replace(/\s+sarees?$/i, '')
  const occasion = !occ ? '' : /wear$/i.test(occ) ? titleCase(occ) : /daily|casual/i.test(occ) ? 'Daily Wear' : `${titleCase(occ)} Wear`
  return { type, fabric, design, work, border, blouse, occasion }
}

/** The colours a title names: the body colour first when there is one, or the saree with its contrast blouse. */
function pairOf({ shade, blouse }, body, parts) {
  if (!shade) return []
  if (body) return uniq([titleCase(body), titleCase(shade)])
  return uniq([titleCase(shade), /contrast/i.test(parts.blouse) ? titleCase(blouse) : ''])
}

// ---- Writing ----
const NOUN = /(?:design|work|prints?|motifs?|butt[ai]s?|butis?|border|zari|weave|checks|stripes)$/i

/** This saree's title in the example's order. Too long: the occasion goes first, then work, type and blouse. */
export function writeTitle({ style, parts, pair, limit = MAX_NAME }) {
  const order = [...style.order]
  if (!order.includes('fabric')) order.splice(order.indexOf('saree'), 0, 'fabric')
  // Every colour of a design needs a name of its own, so the colours are always in.
  if (!order.includes('colour')) order.splice(order.at(-1) === 'occasion' ? order.length - 1 : order.length, 0, 'colour')
  const write = (left) => {
    const value = (p) => (p === 'saree' ? 'Saree' : p === 'colour' ? pair.join(' & ') : left.has(p) ? '' : titleCase(parts[p]))
    const present = order.filter(value)
    const saree = present.indexOf('saree')
    let joined = false
    return present.reduce((out, p, i) => {
      let v = value(p)
      const after = i > saree
      const next = present[i + 1]
      if (after && ['design', 'work'].includes(p) && !['work', 'design', 'border'].includes(next) && !NOUN.test(v)) v += ' Design'
      if (p === 'colour' && (style.brackets || after)) return `${out} (${v})`
      if (p === 'occasion' && after) return style.joins.occasion === 'for' ? `${out} for ${v}` : `${out} | ${v}`
      if (after && style.joins[p] === 'with') {
        v = `${joined ? 'and' : 'with'} ${v}`
        joined = true
      }
      return `${out} ${v}`
    }, '').trim()
  }
  const left = new Set()
  let t = write(left)
  for (const p of ['occasion', 'work', 'type', 'blouse']) {
    if (t.length <= limit) break
    left.add(p)
    t = write(left)
  }
  return t.length <= limit ? t : t.slice(0, limit).trim()
}

/** The matching description: the same facts as the title, then blouse, length, washing and the honest colour note. */
export function writeDescription({ parts, details: d, colours, body, pair, limit }) {
  const what = [body ? lower(pair.join(' and ')) : lower(colours.shade), parts.type, inSentence(parts.fabric)].filter(Boolean).join(' ')
  const lines = []
  const look = lower([parts.design.replace(/\s*&\s*/g, ' and '), parts.work].filter(Boolean).join(' '))
  const has = [look && withArticle(NOUN.test(look) ? look : `${look} design`), parts.border && withArticle(lower(parts.border))].filter(Boolean)
  lines.push(has.length ? `This ${what} saree has ${listText(has)}.` : `This is ${withArticle(clean(`${what} saree`))} for women.`)
  if (parts.blouse) {
    const contrast = /contrast/i.test(parts.blouse)
    // The Blouse field says exactly what is in the parcel; other words typed in the window are used as they are.
    const typed = lower(parts.blouse.replace(/\bcontrast\b/gi, ''))
    const kind = /^(?:blouse|blouse piece|running blouse|stitched blouse)?$/.test(typed) ? blousePhrase(d.blouseType) || typed || 'blouse' : typed
    lines.push(`It comes with ${withArticle([d.blouseLength, contrast && 'contrast', lower(colours.blouse), kind].filter(Boolean).join(' '))}.`)
  } else if (d.blouseType && !blousePhrase(d.blouseType)) lines.push('It comes without a blouse piece.')
  if (d.length) lines.push(`The saree is ${d.length} long.`)
  if (parts.occasion) lines.push(`A good choice for ${lower(parts.occasion).replace(/\s*&\s*/g, ' and ')}.`)
  // No "Care:" label: Meesho refuses "Care" as a brand word.
  if (d.care.length) lines.push(`${lower(d.care.join(', ')).replace(/^./, (c) => c.toUpperCase())}.`)
  if (pair.length) lines.push(`Colour: ${lower(pair.join(' and '))}; it may look slightly different on some screens.`)
  lines.push('Pair it with matching jewellery for a complete traditional look.')
  const facts = [
    parts.fabric && `Fabric: ${parts.fabric}`, parts.type && `Type: ${parts.type}`, look && `Design: ${[parts.design, parts.work].filter(Boolean).join(', ')}`,
    parts.border && `Border: ${parts.border}`, d.length && `Saree length: ${d.length}`, parts.blouse && `Blouse: ${parts.blouse}`,
  ].filter(Boolean)
  if (facts.length >= 2) lines.push(`${facts.join('. ')}.`)
  while (limit && lines.length > 1 && lines.join(' ').length > limit) lines.pop()
  return lines.join(' ')
}

/**
 * The title and description of every colour of a design, in the style of `example` (a title).
 *   used: { Meesho: template, Flipkart: template }; edits: { part: words } typed in the window; body: the body colour,
 *   for sarees where Color names the border and pallu ("Cream" for a cream saree with a green border).
 * Returns { parts, texts: [{ colour, title, description }] }, or null when the example can't be read.
 */
export function writeInStyle({ example, used, category, design, edits = {}, body = '', limits = {} }) {
  const style = readStyle(example)
  if (!style) return null
  const base = clean(body)
  const details = design.colours.map((colour) => detailsFor({ used, category, design, colour }))
  const parts = { ...partsFrom(details, base, style.designs), ...Object.fromEntries(Object.entries(edits).map(([k, v]) => [k, clean(v)])) }
  const texts = details.map((d) => {
    const colours = coloursOf(d)
    const pair = pairOf(colours, base, parts)
    return { colour: colours.shade, title: writeTitle({ style, parts, pair, limit: limits.name || MAX_NAME }), description: writeDescription({ parts, details: d, colours, body: base, pair, limit: limits.description }) }
  })
  return { parts, texts }
}

/**
 * The changes to the design. The form keeps colour 1's text and swaps its colour names for the other colours; where
 * that would not give a colour its own right text (no blouse colour, body colour the same …), the text is kept on that colour.
 *   title / description: colour 1's, as shown in the window and perhaps edited; headers: the description fields to fill;
 *   withName: whether a template takes a product name.
 */
export function stylePatch({ design, texts, title, description, headers, withName }) {
  const patch = { extra: { ...design.extra } }
  if (withName) patch.productName = clean(title)
  for (const h of headers) patch.extra[h] = clean(description)
  // An edited text is swapped for the other colours, so they get the edit too.
  const own = { title: withName && clean(title) === texts[0].title, description: clean(description) === texts[0].description }
  const first = design.colours[0]
  patch.colours = design.colours.map((c, i) => {
    if (i === 0) return c
    const shade = sareeColourName(c.extra)
    const now = ownText(c)
    const text = { colour: shade, extra: { ...now?.extra }, append: { ...now?.append } }
    if (!withName && now?.productName) text.productName = now.productName
    for (const h of headers) delete text.extra[h]
    const swapped = (t) => swapColourNames(t, first.extra, c.extra, design.textShade)
    if (own.title && shade && swapped(patch.productName) !== texts[i].title) text.productName = texts[i].title
    if (own.description && shade && swapped(clean(description)) !== texts[i].description) for (const h of headers) text.extra[h] = texts[i].description
    const { text: _old, ...rest } = c
    return text.productName || Object.keys(text.extra).length || Object.keys(text.append).length ? { ...rest, text } : rest
  })
  return patch
}

/** What each colour's file gets after the patch: [{ colour, title, description }]. */
export function textsAfter(design, patch, headers) {
  const next = { ...design, ...patch }
  return next.colours.map((c, i) => {
    const t = colourText(next, i)
    return { colour: sareeColourName(c.extra), title: t.productName || '', description: t.extra[headers[0]] || '' }
  })
}

/** The parts already filled in the form that the patch would change, for the question before replacing. */
export function replacedByStyle(design, patch, headers) {
  const out = []
  const changes = (a, b) => clean(a) && clean(a) !== clean(b)
  if (patch.productName !== undefined && changes(design.productName, patch.productName)) out.push('product name')
  if (headers.some((h) => changes(design.extra?.[h], patch.extra[h]))) out.push('description')
  if (design.colours.some((c, i) => ownText(c)?.productName && ownText(c).productName !== patch.colours[i].text?.productName)) out.push('names of the other colours')
  return out
}
