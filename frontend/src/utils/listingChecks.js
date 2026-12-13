import { isColourField, isDescriptionField, isListingTextField } from './designs.js'

const filled = (v) => String(v ?? '').trim() !== ''

// Optional details that are still empty before Save. They don't block the file, but buyers filter and search by
// them (Occasion, Pattern, Pallu …), so filling them helps the sarees show up. Also lists the fabric fields
// (HSN, net weight, Sari Purity) that use the template's default because the category has no value of its own.
//   recommended: [{ field, where }]   where = 'category' | 'every listing' | account name | 'designs 1, 3'
//   defaults:    [{ field, value }]
export function detailGaps({ template, category, accounts = [], designs = [] }) {
  if (!template) return { recommended: [], defaults: [] }
  const categoryValues = category?.presets?.find((p) => p.template === template.id)?.values || {}
  const recommended = []
  const defaults = []
  for (const c of template.columns) {
    if (c.hidden) continue
    if (c.source === 'category' && c.fabric && category && !filled(categoryValues[c.header]) && filled(c.defaultValue)) {
      defaults.push({ field: c.header, value: c.defaultValue })
    }
    if (!c.recommended) continue
    // Search Keywords / Other Details written for every design (Flipkart listing check) don't need a saved value.
    if (isListingTextField(c.header) && designs.length && designs.every((d) => filled(d.extra?.[c.header]))) continue
    if (c.source === 'category') {
      if (category && !filled(categoryValues[c.header])) recommended.push({ field: c.header, where: 'category' })
    } else if (c.source === 'fixed') {
      if (!filled(c.fixedValue)) recommended.push({ field: c.header, where: 'every listing' })
    } else if (c.source === 'account') {
      for (const a of accounts) if (!filled((a.listingDefaults || {})[c.header])) recommended.push({ field: c.header, where: a.storeName || a.label })
    } else if (c.source === 'row' && !c.rowField) {
      const colour = isColourField(c.header)
      const empty = []
      designs.forEach((d, i) => {
        const values = colour ? d.colours.map((cz) => cz.extra?.[c.header]) : [d.extra?.[c.header]]
        // A description saved on the category is used for designs that leave it empty.
        const fallback = isDescriptionField(c.header) && filled(categoryValues[c.header])
        if (!fallback && values.some((v) => !filled(v))) empty.push(i + 1)
      })
      if (empty.length) recommended.push({ field: c.header, where: `design${empty.length === 1 ? '' : 's'} ${empty.join(', ')}` })
    }
  }
  return { recommended, defaults }
}
