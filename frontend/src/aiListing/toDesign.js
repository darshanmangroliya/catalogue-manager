// "Approve and insert": puts the generated text into one design of New Catalogue. Only the product name (Meesho), the
// description, and Flipkart's search keywords and key features are filled. SKU, prices, colours, photos and every other
// detail stay as they are.
import { isDescriptionField, ownText } from '../utils/designs.js'
import { sareeColourName } from '../utils/sareeSwatch.js'
import { typedColumns } from '../utils/platforms.js'
import { listingTextColumns, MAX_KEYWORDS } from '../utils/flipkartAudit.js'

const LINE = { Meesho: 'line', Flipkart: 'flipkartLine' } // the field with a colour's own end of the description
const str = (v) => String(v ?? '').trim()
const lines = (v, max) => (Array.isArray(v) ? v : []).map(str).filter(Boolean).slice(0, max).join('::')
const sectionOf = (marketplace) => marketplace.toLowerCase()
export const descriptionColumn = (template) => typedColumns(template).find((c) => isDescriptionField(c.header))

/** What still has to be done before the button works: [] when ready. `used` is { Meesho: template, Flipkart: template }. */
export function textIssues({ content, platforms, used }) {
  const out = []
  for (const m of platforms) {
    const text = content?.[sectionOf(m)]
    if (m === 'Meesho') {
      const name = str(text?.productName)
      const max = used.Meesho?.columns.find((c) => c.rowField === 'productName')?.maxLength
      if (!name) out.push('Fill the Meesho product name.')
      else if (max && name.length > max) out.push(`Shorten the Meesho product name to ${max} characters (it has ${name.length}).`)
      for (const c of content.colours || []) if (max && str(c.productName).length > max) out.push(`${c.name}: shorten the Meesho product name to ${max} characters.`)
    }
    const column = descriptionColumn(used[m])
    if (!column) continue
    const description = str(text?.description)
    const limit = column.maxLength
    if (!description) out.push(`Fill the ${m} description.`)
    else if (limit && description.length > limit) out.push(`Shorten the ${m} description to ${limit} characters (it has ${description.length}).`)
    else if (limit) {
      for (const c of content.colours || []) if (str(c[LINE[m]]) && description.length + str(c[LINE[m]]).length + 2 > limit) out.push(`${c.name}: the ${m} description with its own ending is over ${limit} characters. Shorten one of them.`)
    }
  }
  return out
}

/** Marketplaces whose template has no description to type, so that text can only be copied. */
export const withoutDescription = (platforms, used) => platforms.filter((m) => !descriptionColumn(used[m]))

/** The own text of one colour from its set, or null: { colour, productName?, extra, append }. See ownText in designs.js. */
function colourPatch(set, platforms, used, now) {
  // Text of a marketplace that is not filled this time stays.
  const text = { colour: set.name, ...(now?.productName && { productName: now.productName }), extra: { ...now?.extra }, append: { ...now?.append } }
  const done = new Set()
  if (platforms.includes('Meesho') && str(set.productName)) text.productName = str(set.productName)
  for (const m of platforms) {
    const column = descriptionColumn(used[m])
    if (column && str(set[LINE[m]]) && !done.has(column.header)) text.append[column.header] = str(set[LINE[m]])
    done.add(column?.header)
  }
  if (platforms.includes('Flipkart')) {
    const { keywords } = listingTextColumns(used.Flipkart)
    const k = lines(set.keywords, MAX_KEYWORDS)
    if (keywords && k) text.extra[keywords.header] = k
  }
  return text.productName || Object.keys(text.extra).length || Object.keys(text.append).length ? text : null
}

/**
 * The changes to the design: { productName?, extra, textShade?, dSame?, colours? }. `baseColour` is the colour name the text
 * was written with; when it is not the one in the form, the design keeps it, so the other colours still get their own. `platforms` are the ones to fill; `used` has the
 * template of every marketplace of the catalogue.
 */
export function textPatch({ design, content, platforms, used, baseColour = '' }) {
  const patch = { extra: { ...design.extra } }
  const textShade = str(baseColour).toLowerCase() === sareeColourName(design.colours[0].extra).toLowerCase() ? '' : str(baseColour)
  if (textShade || design.textShade) patch.textShade = textShade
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
  const both = ['Meesho', 'Flipkart'].map((m) => descriptionColumn(used[m])?.header)
  if (descriptions.length && both.every(Boolean) && both[0] !== both[1]) {
    patch.dSame = false // filling only one leaves the other's text as it was
  }
  // The other colours: only their own text is added; SKU, colour and photos stay.
  const setOf = (c) => (content.colours || []).find((s) => s.name === sareeColourName(c.extra))
  if (design.colours.slice(1).some(setOf)) {
    patch.colours = design.colours.map((c, i) => {
      const text = i > 0 && setOf(c) ? colourPatch(setOf(c), platforms, used, ownText(c)) : null
      return text ? { ...c, text } : c
    })
  }
  return patch
}

const sameTexts = (design, patch) => !patch.colours || JSON.stringify(patch.colours) === JSON.stringify(design.colours)

/** Whether the design already has all of this text. */
export const alreadyUsed = (design, patch) => (patch.productName === undefined || str(design.productName) === patch.productName) && Object.entries(patch.extra).every(([k, v]) => str(design.extra?.[k]) === str(v)) && sameTexts(design, patch)

/** What the button would replace: the names of filled parts whose text would change. */
export function replacedParts(design, patch) {
  const out = []
  if (str(design.productName) && patch.productName !== undefined && str(design.productName) !== patch.productName) out.push('product name')
  for (const [header, value] of Object.entries(patch.extra)) if (str(design.extra?.[header]) && str(design.extra[header]) !== str(value)) out.push(header)
  if (!sameTexts(design, patch) && design.colours.some(ownText)) out.push('text of the other colours')
  return out
}
