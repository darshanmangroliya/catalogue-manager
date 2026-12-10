// One saree design in several colours: the design's details are typed once, and each colour has only
// what changes (SKU, saree colour, blouse colour and its photos). On Save every colour becomes its own
// saree row, so each keeps its own SKU and the duplicate check works colour by colour.

const newKey = () => Math.random().toString(36).slice(2)

// Template fields that change from colour to colour: Color, Blouse Color, Brand Color …
export const isColourField = (header) => /colou?r/i.test(String(header || ''))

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
      rows.push({
        sku: c.sku,
        productName: d.productName,
        price: d.price,
        mrp: d.mrp,
        images: c.images,
        extra: { ...pick(d.extra, (k) => !isColourField(k)), ...pick(c.extra, isColourField) },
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
