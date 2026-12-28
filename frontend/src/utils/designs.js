// One saree design in several colours: the design's details are typed once, and each colour has only
// what changes (SKU, saree colour, blouse colour and its photos). On Save every colour becomes its own
// saree row, so each keeps its own SKU and the duplicate check works colour by colour.

import { isBrandColour, sareeColourName } from './sareeSwatch.js'

const newKey = () => Math.random().toString(36).slice(2)

// Template fields that change from colour to colour: Color, Blouse Color, Brand Color …
export const isColourField = (header) => /colou?r/i.test(String(header || ''))

// The description: written once for the design, naming the first colour; each other colour gets its own names.
export const isDescriptionField = (header) => /^(product )?description$/i.test(String(header || '').trim())

// Flipkart's listing text typed per design (Search Keywords, Other Details, Key Features): written for colour 1 too.
export const isListingTextField = (header) => /^(search keywords?|other details|key features?)$/i.test(String(header || '').trim())

const firstPart = (v) => String(v || '').split('::')[0].trim()
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const sameCase = (found, to) => (found === found.toLowerCase() ? to.toLowerCase() : found === found.toUpperCase() && found !== found.toLowerCase() ? to.toUpperCase() : to)

/**
 * Rewrites text written for the first colour so it names another colour: every colour name of the first colour
 * (saree colour, blouse colour …) is swapped for the same field of `to`, as whole words, keeping lower/upper case.
 * Saree "Color" goes first, so when the saree and blouse share a name the saree colour wins.
 */
export function swapColourNames(text, from, to, textShade = '') {
  if (!text) return text
  const headers = [...new Set([...Object.keys(from || {}), ...Object.keys(to || {})])].filter(isColourField)
    .sort((a, b) => (a.toLowerCase() === 'color' ? -1 : b.toLowerCase() === 'color' ? 1 : 0))
  const map = new Map()
  // A real shade typed in Brand Color (Rama) is what the text says, so it is swapped even if only one side has one.
  const shades = [from, to].map(sareeColourName)
  if (shades.every(Boolean) && [from, to].some((x) => Object.entries(x || {}).some(([k, v]) => isBrandColour(k) && firstPart(v)))) map.set(shades[0].toLowerCase(), shades[1])
  for (const h of headers) {
    const a = firstPart(from?.[h])
    const b = firstPart(to?.[h])
    if (!a || !b || map.has(a.toLowerCase())) continue
    map.set(a.toLowerCase(), b)
  }
  // The text calls colour 1 by another name than the form ("Mauve" for Purple).
  if (textShade && shades[1]) map.set(textShade.toLowerCase(), shades[1])
  if (![...map].some(([a, b]) => a !== b.toLowerCase())) return text
  // Longer names first, so "Navy Blue" is swapped before "Blue".
  const names = [...map.keys()].sort((a, b) => b.length - a.length).map(escapeRe)
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${names.join('|')})(?![\\p{L}\\p{N}])`, 'giu')
  return text.replace(re, (found) => sameCase(found, map.get(found.toLowerCase())))
}

export const blankColour = () => ({ key: newKey(), sku: '', images: [], extra: {} })
export const blankDesign = () => ({ key: newKey(), productName: '', price: '', mrp: '', extra: {}, colours: [blankColour()] })

const pick = (obj, keep) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => keep(k)))

/** Designs from the saved draft. An older draft (one saree per row) becomes one design per saree. */
export function designsFromDraft(draft) {
  if (Array.isArray(draft?.designs) && draft.designs.length) {
    return draft.designs.map((d) => ({
      ...blankDesign(),
      ...d,
      extra: d.extra || {},
      colours: Array.isArray(d.colours) && d.colours.length ? d.colours.map((c) => ({ ...blankColour(), ...c, images: c.images || [], extra: c.extra || {} })) : [blankColour()],
    }))
  }
  if (Array.isArray(draft?.rows) && draft.rows.length) {
    return draft.rows.map((r) => ({
      key: r.key || newKey(),
      productName: r.productName || '',
      price: r.price ?? '',
      mrp: r.mrp ?? '',
      extra: pick(r.extra, (k) => !isColourField(k)),
      colours: [{ key: newKey(), sku: r.sku || '', images: r.images || [], extra: pick(r.extra, isColourField) }],
    }))
  }
  return [blankDesign()]
}

/** Adds a blank colour (SKU, colours and photos to fill) to a design. */
export const addColour = (design) => ({ ...design, colours: [...design.colours, blankColour()] })

/**
 * The SKU for the n-th extra listing (n = 1, 2, 3 …), cut to fit the SKU length limit.
 * A SKU ending in a number counts on from it and keeps its zeros: "DOT SQUARE - BLACK 001" → 002, 003, 004.
 * Any other SKU gets -2, -3 …: "A1-X" → "A1-X-2".
 */
export function copySku(sku, n, maxLength) {
  const base = String(sku || '').trim()
  const m = /^(.*?)(\d+)$/.exec(base)
  const [head, end] = m ? [m[1], String(Number(m[2]) + n).padStart(m[2].length, '0')] : [base, `-${n + 1}`]
  return maxLength && head.length + end.length > maxLength ? head.slice(0, Math.max(0, maxLength - end.length)) + end : head + end
}

/**
 * "One listing per photo": colour c with photos 1, 2, 3, 4 gets extra listings right after it, each with
 * another photo first and the rest in their order (2,1,3,4 · 3,1,2,4 · 4,1,2,3), with SKUs from copySku
 * (… 001 → … 002, 003, 004). A SKU already used on the page is skipped to the next free one.
 * Returns the new designs list.
 */
export function listingPerPhoto(designs, d, c, maxLength) {
  const src = designs[d].colours[c]
  const used = new Set(designs.flatMap((x) => x.colours.map((y) => String(y.sku || '').trim().toUpperCase())))
  let n = 0
  const copies = src.images.slice(1).map((first, k) => {
    let sku
    do sku = copySku(src.sku, ++n, maxLength)
    while (used.has(sku.toUpperCase()))
    used.add(sku.toUpperCase())
    const rest = src.images.filter((_, j) => j !== k + 1)
    return { ...src, key: newKey(), sku, images: [first, ...rest], extra: { ...src.extra } }
  })
  return designs.map((x, j) => (j === d ? { ...x, colours: [...x.colours.slice(0, c + 1), ...copies, ...x.colours.slice(c + 1)] } : x))
}

/** How a colour is named on screen and in messages. */
export function labelFor(designs, d, c) {
  const many = designs[d].colours.length > 1
  return many ? `design ${d + 1}, colour ${c + 1}` : `design ${d + 1}`
}

/**
 * A colour's own text (Write with AI): { colour, productName, extra: { header: value }, append: { header: sentences } }.
 * It was written for one colour name, so it stops counting when another colour is picked.
 */
export const ownText = (c) => (c?.text && c.text.colour === sareeColourName(c.extra) ? c.text : null)

const joinSentence = (text, more) => `${text}${/[.!?]$/.test(text) ? '' : '.'} ${more}`

/**
 * The name and design fields one colour gets. They are written for colour 1; each other colour gets its own colour
 * names in them, and its own text where it has some.
 */
export function colourText(design, ci) {
  const extra = pick(design.extra, (k) => !isColourField(k))
  if (ci === 0) return { productName: design.productName, extra }
  const [first, c] = [design.colours[0], design.colours[ci]]
  for (const k of Object.keys(extra)) if (isDescriptionField(k) || isListingTextField(k)) extra[k] = swapColourNames(extra[k], first.extra, c.extra, design.textShade)
  const own = ownText(c)
  for (const [k, v] of Object.entries(own?.extra || {})) if (String(v || '').trim()) extra[k] = v
  for (const [k, v] of Object.entries(own?.append || {})) if (String(v || '').trim() && String(extra[k] || '').trim()) extra[k] = joinSentence(String(extra[k]).trim(), v.trim())
  return { productName: own?.productName?.trim() || swapColourNames(design.productName, first.extra, c.extra, design.textShade), extra }
}

/**
 * The saree rows sent on Save, one per colour, in screen order. `place[i]` says which design and colour row i is.
 * Colours of a design with two or more colours share a design code (the first colour's SKU), which Flipkart
 * uses as the Group ID so the colours show as one product.
 */
export function flattenDesigns(designs) {
  const rows = []
  const place = []
  designs.forEach((d, di) => {
    const group = d.colours.length > 1 ? String(d.colours[0].sku || '').trim() : ''
    d.colours.forEach((c, ci) => {
      const text = colourText(d, ci)
      rows.push({
        sku: c.sku,
        productName: text.productName,
        price: d.price,
        mrp: d.mrp,
        images: c.images,
        extra: { ...text.extra, ...pick(c.extra, isColourField) },
        group,
        where: labelFor(designs, di, ci),
      })
      place.push({ d: di, c: ci })
    })
  })
  return { rows, place }
}

/** Total number of sarees (colours) across all designs. */
export const countSarees = (designs) => designs.reduce((n, d) => n + d.colours.length, 0)
