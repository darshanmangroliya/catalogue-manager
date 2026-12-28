// New Catalogue with Meesho and Flipkart together: which fields are typed once for both platforms, which
// belong to one platform only, and the rows each platform's file is made from.
//
// Values are kept by template field name (as before), so a field both templates have under the same name
// (Color, …) is one value for both. The description has a different name on each (Meesho "Product
// Description", Flipkart "Description"): it is typed once and kept under both names.
// When a shared dropdown value is not in one platform's list, that platform gets its own value, kept as
// "@Flipkart/Color" (for example), and used only while the shared value isn't allowed there.
import { flattenDesigns, isColourField, isDescriptionField, isListingTextField } from './designs.js'
import { isBrandColour, sareeColourName } from './sareeSwatch.js'

export const PLATFORMS = ['Meesho', 'Flipkart']

const SEP = '::'
const str = (v) => (v === null || v === undefined ? '' : String(v).trim())

/** Fields typed on the New Catalogue screen for a template: per saree, not SKU/name/price/MRP/photos. */
export const typedColumns = (template) => (template ? template.columns.filter((c) => c.source === 'row' && !c.rowField && !c.hidden) : [])

/** How many photos a template takes. */
export const imageSlotsOf = (template) => (template ? template.columns.filter((c) => c.rowField?.startsWith('image')).length : 4)

/** Whether a value is allowed by a column's dropdown (every part of a several-value field). Empty is allowed. */
export function allowedValue(column, value) {
  const v = str(value)
  if (!v || !column?.options?.length) return true
  const parts = column.multi ? v.split(SEP).map((x) => x.trim()).filter(Boolean) : [v]
  return parts.every((p) => column.options.some((o) => String(typeof o === 'object' ? o.value : o).toLowerCase() === p.toLowerCase()))
}

export const overrideKey = (platform, header) => `@${platform}/${header}`

/** Whether Flipkart gets its nearest colour in Color, because the shade picked is not in its list. */
export function nearestUsed(columns, extra) {
  const c = columns.find((x) => /^colou?r$/i.test(x.header.trim()))
  return Boolean(c && str(extra?.[overrideKey('Flipkart', c.header)]) && !allowedValue(c, extra?.[c.header]))
}

// Meesho's "Wrong/Defective Return Discount(₹)": optional on Meesho, so the form doesn't ask for it and the file leaves it empty.
export const isReturnDiscount = (header) => /^wrong\/defective return discount/i.test(String(header || '').trim())

const fieldKey = (c) => (isDescriptionField(c.header) ? 'description' : c.header.toLowerCase())

/**
 * The fields to show for the chosen templates ({ Meesho: template|null, Flipkart: template|null }).
 * Each field: { key, column, links: [{ platform, column }], platforms, colour }, where `column` is what the
 * input shows (for a shared field: both lists of choices together) and `links` are the template fields it fills.
 * Returns { shared, only: { Meesho, Flipkart } } in template order (Meesho's first).
 */
export function formFields(templates) {
  const byKey = new Map()
  for (const platform of PLATFORMS) {
    for (const c of typedColumns(templates[platform])) {
      if (isReturnDiscount(c.header)) continue
      const key = fieldKey(c)
      if (!byKey.has(key)) byKey.set(key, { key, links: [] })
      byKey.get(key).links.push({ platform, column: c })
    }
  }
  const shared = []
  const only = { Meesho: [], Flipkart: [] }
  for (const f of byKey.values()) {
    const cols = f.links.map((l) => l.column)
    const options = []
    for (const c of cols) for (const o of c.options || []) if (!options.some((x) => String(x).toLowerCase() === String(o).toLowerCase())) options.push(o)
    const limits = cols.map((c) => c.maxLength).filter(Boolean)
    const column = {
      ...cols[0],
      header: cols.length > 1 && f.key === 'description' ? 'Description' : cols[0].header,
      options,
      multi: cols.some((c) => c.multi),
      required: cols.some((c) => c.required),
      maxLength: limits.length ? Math.min(...limits) : cols[0].maxLength,
    }
    const field = { ...f, column, platforms: f.links.map((l) => l.platform), colour: isColourField(cols[0].header) }
    if (f.links.length > 1) shared.push(field)
    else only[f.links[0].platform].push(field)
  }
  return { shared, only }
}

/** The value a field shows: the first template field it fills. */
export const fieldValue = (field, extra) => extra?.[field.links[0].column.header]

/** Sets a field's value on every template field it fills. Returns the new extra. */
export function setFieldValue(field, extra, value) {
  const next = { ...extra }
  for (const l of field.links) next[l.column.header] = value
  return next
}

/**
 * The fields a design shows. The description of both platforms is one box, or one for each platform once the design
 * has its own text for Flipkart (dSame: false).
 */
export function designFields(fields, design) {
  return fields.flatMap((f) => (f.links.length > 1 && f.key === 'description' && design?.dSame === false
    ? f.links.map((l) => ({ ...f, key: `description:${l.platform}`, label: `${l.platform} description`, column: l.column, links: [l], platforms: [l.platform] }))
    : [f]))
}

/** One description for both platforms again (Meesho's), or one for each. Flipkart's own text is kept for unticking. */
export function setSameDescription(field, design, same) {
  const text = fieldValue(field, design.extra)
  const flipkart = field.links.find((l) => l.platform === 'Flipkart').column.header
  return same
    ? { dSame: true, fDescription: design.extra?.[flipkart] || '', extra: setFieldValue(field, design.extra, text) }
    : { dSame: false, extra: { ...design.extra, [flipkart]: design.fDescription || design.extra?.[flipkart] || text || '' } }
}

/** The platforms whose list does not have this field's value (they need their own value). */
export const platformsNeedingOwn = (field, extra) => field.links.filter((l) => !allowedValue(l.column, fieldValue(field, extra)))

/**
 * The saree rows for one platform's file, one per colour, in screen order (row i is the same saree on every
 * platform). For a platform on its own these are the rows the one-platform screen sent:
 * the same SKU, name, price, MRP, photos, design code and fields.
 *   separatePrice: Flipkart has its own price boxes (Meesho and Flipkart chosen together).
 */
export function platformRows(designs, platform, template, { separatePrice = false } = {}) {
  const { rows, place } = flattenDesigns(designs)
  // Search Keywords and Other Details saved on the category (or the template) can be written per design by the
  // Flipkart listing check; a value typed for the design is sent and wins over the saved one.
  const columns = template.columns.filter((c) => (c.source === 'row' && !c.rowField) || (isListingTextField(c.header) && !c.hidden && ['category', 'fixed'].includes(c.source)))
  const slots = imageSlotsOf(template)
  return rows.map((r, i) => {
    const d = designs[place[i].d]
    const extra = {}
    for (const c of columns) {
      let v = r.extra[c.header]
      const own = r.extra[overrideKey(platform, c.header)]
      if (str(own) && !allowedValue(c, v)) v = own
      // Typed one per line: empty lines are dropped.
      if (isListingTextField(c.header) && v !== undefined) v = String(v).split(SEP).map((x) => x.trim()).filter(Boolean).join(SEP)
      if (v !== undefined) extra[c.header] = v
    }
    // Flipkart's list doesn't have the shade (Rama), so its nearest colour is sent: Brand Color then says the shade.
    const brand = columns.find((c) => isBrandColour(c.header))
    if (platform === 'Flipkart' && brand && !str(extra[brand.header]) && nearestUsed(columns, r.extra)) extra[brand.header] = sareeColourName(r.extra)
    const ownPrice = platform === 'Flipkart' && separatePrice && d.fSame === false
    return {
      ...r,
      price: ownPrice ? d.fPrice : r.price,
      mrp: ownPrice ? d.fMrp : r.mrp,
      images: r.images.slice(0, slots),
      extra,
    }
  })
}

/** Flipkart's price for a design on screen: its own when typed separately, else the main price. */
export const flipkartPrice = (d, separatePrice) => (separatePrice && d.fSame === false ? { price: d.fPrice, mrp: d.fMrp } : { price: d.price, mrp: d.mrp })
