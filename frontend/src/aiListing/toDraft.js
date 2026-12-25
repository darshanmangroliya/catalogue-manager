// "Use in Catalogue": turns the generated text into a New Catalogue draft. Only the product name (Meesho), the
// description, Flipkart's search keywords and key features, and the photos are filled. SKU, MRP, price, GST, colour,
// fabric and every other detail stay empty for you, and no existing draft or catalogue is changed.
import { blankDesign, countSarees, isDescriptionField } from '../utils/designs.js'
import { imageSlotsOf, typedColumns } from '../utils/platforms.js'
import { listingTextColumns, MAX_KEYWORDS } from '../utils/flipkartAudit.js'
import { savedState, STEP, wizardFromSaved } from '../utils/wizard.js'

const str = (v) => String(v ?? '').trim()
const lines = (v, max) => (Array.isArray(v) ? v : []).map(str).filter(Boolean).slice(0, max).join('::')

/** The front photo first (it becomes the main photo), then the others in the order they were added. */
export const orderedPhotos = (photos) => [...photos.filter((p) => p.role === 'front'), ...photos.filter((p) => p.role !== 'front')].map((p) => p.url)

/** The template New Catalogue will use for a marketplace: the first one, as the wizard itself picks. */
export const templateFor = (templates, marketplace) => templates.find((t) => t.marketplace === marketplace) || null

/** What still has to be done before the button works: [] when ready. */
export function transferIssues({ content, photos, marketplace, account, template }) {
  if (!marketplace) return ['Pick Meesho or Flipkart.']
  const out = []
  if (!account) out.push('Pick a seller account.')
  if (!template) out.push(`There is no ${marketplace} template yet. Upload it on Platform Templates.`)
  if (!photos?.length) out.push('Add at least one photo.')
  if (marketplace === 'Meesho' && !str(content?.meesho?.productName)) out.push('Fill the Meesho product name.')
  if (!str(content?.[marketplace.toLowerCase()]?.description)) out.push(`Fill the ${marketplace} description.`)
  const column = template && typedColumns(template).find((c) => isDescriptionField(c.header))
  const length = str(content?.[marketplace.toLowerCase()]?.description).length
  if (column?.maxLength && length > column.maxLength) out.push(`Shorten the ${marketplace} description to ${column.maxLength} characters (it has ${length}).`)
  return out
}

/** The draft for POST /catalogue-drafts: { name, state, summary }. */
export function buildDraft({ content, photos, marketplace, account, template }) {
  const meesho = marketplace === 'Meesho'
  const text = (meesho ? content.meesho : content.flipkart) || {}
  const extra = {}
  const description = typedColumns(template).find((c) => isDescriptionField(c.header))
  if (description) extra[description.header] = str(text.description)
  if (!meesho) {
    const { keywords, keyFeatures } = listingTextColumns(template)
    const k = lines(text.searchKeywords, MAX_KEYWORDS)
    const f = lines(text.keyFeatures, 5)
    if (keywords && k) extra[keywords.header] = k
    if (keyFeatures && f) extra[keyFeatures.header] = f
  }
  const design = blankDesign()
  design.productName = meesho ? str(text.productName) : ''
  design.extra = extra
  design.colours[0].images = orderedPhotos(photos).slice(0, imageSlotsOf(template))

  const w = {
    ...wizardFromSaved({}),
    platforms: [marketplace],
    accountIds: [account.id],
    types: { Meesho: '', Flipkart: '', [marketplace]: 'new' },
    templateIds: { [marketplace]: template.id },
    designs: [design],
    // The wizard opens at the first step that still needs something: the category, then the sarees.
    step: STEP.sarees,
    furthest: STEP.sarees,
  }
  const { draftId, draftName, ...state } = savedState(w)
  return {
    name: `AI: ${str(text.productName || text.title) || 'saree'} (${marketplace})`.slice(0, 120),
    state,
    summary: { step: w.step, platforms: w.platforms, types: { [marketplace]: 'new' }, accountIds: w.accountIds, sarees: countSarees(w.designs) },
  }
}
