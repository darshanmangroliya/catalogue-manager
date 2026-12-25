// "Use in this design": puts the generated text into one design of New Catalogue. Only the product name (Meesho), the
// description, and Flipkart's search keywords and key features are filled. SKU, prices, colours, photos and every other
// detail stay as they are.
import { isDescriptionField } from '../utils/designs.js'
import { typedColumns } from '../utils/platforms.js'
import { listingTextColumns, MAX_KEYWORDS } from '../utils/flipkartAudit.js'

const str = (v) => String(v ?? '').trim()
const lines = (v, max) => (Array.isArray(v) ? v : []).map(str).filter(Boolean).slice(0, max).join('::')
const sectionOf = (marketplace) => marketplace.toLowerCase()
const descriptionColumn = (template) => typedColumns(template).find((c) => isDescriptionField(c.header))

/** What still has to be done before the button works: [] when ready. `used` is { Meesho: template, Flipkart: template }. */
export function textIssues({ content, platforms, used }) {
  const out = []
  for (const m of platforms) {
    const text = content?.[sectionOf(m)]
    if (m === 'Meesho' && !str(text?.productName)) out.push('Fill the Meesho product name.')
    const column = descriptionColumn(used[m])
    if (!column) continue
    const description = str(text?.description)
    const limit = column.maxLength
    if (!description) out.push(`Fill the ${m} description.`)
    else if (limit && description.length > limit) out.push(`Shorten the ${m} description to ${limit} characters (it has ${description.length}).`)
  }
  return out
}

/** Marketplaces whose template has no description to type, so that text can only be copied. */
export const withoutDescription = (platforms, used) => platforms.filter((m) => !descriptionColumn(used[m]))

/** The changes to the design: { productName?, extra, dSame? }. */
export function textPatch({ design, content, platforms, used }) {
  const patch = { extra: { ...design.extra } }
  const descriptions = []
  for (const m of platforms) {
    const text = content[sectionOf(m)]
    if (m === 'Meesho') patch.productName = str(text.productName)
    const column = descriptionColumn(used[m])
    if (column) {
      patch.extra[column.header] = str(text.description)
      descriptions.push([column.header, str(text.description)])
    }
    if (m === 'Flipkart') {
      const { keywords, keyFeatures } = listingTextColumns(used[m])
      const k = lines(text.searchKeywords, MAX_KEYWORDS)
      const f = lines(text.keyFeatures, 5)
      if (keywords && k) patch.extra[keywords.header] = k
      if (keyFeatures && f) patch.extra[keyFeatures.header] = f
    }
  }
  // Each marketplace has its own text now, so the form shows a description box for each.
  if (descriptions.length > 1 && descriptions[0][0] !== descriptions[1][0]) patch.dSame = false
  return patch
}

/** Whether the design already has all of this text. */
export const alreadyUsed = (design, patch) => (patch.productName === undefined || str(design.productName) === patch.productName) && Object.entries(patch.extra).every(([k, v]) => str(design.extra?.[k]) === str(v))

/** What the button would replace: the names of filled parts whose text would change. */
export function replacedParts(design, patch) {
  const out = []
  if (str(design.productName) && patch.productName !== undefined && str(design.productName) !== patch.productName) out.push('product name')
  for (const [header, value] of Object.entries(patch.extra)) if (str(design.extra?.[header]) && str(design.extra[header]) !== str(value)) out.push(header)
  return out
}
