// One saree design in several colours: the design's details are typed once, and each colour has only
// what changes (SKU, saree colour, blouse colour and its photos). On Save every colour becomes its own
// saree row, so each keeps its own SKU and the duplicate check works colour by colour.

const newKey = () => Math.random().toString(36).slice(2)

// Template fields that change from colour to colour: Color, Blouse Color, Brand Color …
export const isColourField = (header) => /colou?r/i.test(String(header || ''))

// The description: written once for the design, naming the first colour; each other colour gets its own names.
export const isDescriptionField = (header) => /^(product )?description$/i.test(String(header || '').trim())

const firstPart = (v) => String(v || '').split('::')[0].trim()
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const sameCase = (found, to) => (found === found.toLowerCase() ? to.toLowerCase() : found === found.toUpperCase() && found !== found.toLowerCase() ? to.toUpperCase() : to)

/**
 * Rewrites text written for the first colour so it names another colour: every colour name of the first colour
 * (saree colour, blouse colour …) is swapped for the same field of `to`, as whole words, keeping lower/upper case.
 * Saree "Color" goes first, so when the saree and blouse share a name the saree colour wins.
 */
export function swapColourNames(text, from, to) {
  if (!text) return text
  const headers = [...new Set([...Object.keys(from || {}), ...Object.keys(to || {})])].filter(isColourField)
    .sort((a, b) => (a.toLowerCase() === 'color' ? -1 : b.toLowerCase() === 'color' ? 1 : 0))
  const map = new Map()
  for (const h of headers) {
    const a = firstPart(from?.[h])
    const b = firstPart(to?.[h])
    if (!a || !b || map.has(a.toLowerCase())) continue
    map.set(a.toLowerCase(), b)
  }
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

/** How a colour is named on screen and in messages. */
export function labelFor(designs, d, c) {
  const many = designs[d].colours.length > 1
  return many ? `design ${d + 1}, colour ${c + 1}` : `design ${d + 1}`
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
      const shared = pick(d.extra, (k) => !isColourField(k))
      // The description is written for colour 1; the others get their own colour names in it.
      if (ci > 0) for (const k of Object.keys(shared)) if (isDescriptionField(k)) shared[k] = swapColourNames(shared[k], d.colours[0].extra, c.extra)
      rows.push({
        sku: c.sku,
        // The name is written for colour 1 too: the other colours get their own colour names in it.
        productName: ci > 0 ? swapColourNames(d.productName, d.colours[0].extra, c.extra) : d.productName,
        price: d.price,
        mrp: d.mrp,
        images: c.images,
        extra: { ...shared, ...pick(c.extra, isColourField) },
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
