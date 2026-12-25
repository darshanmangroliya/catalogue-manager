// New Catalogue wizard: its steps, the state kept in the browser and in drafts, and what each step needs before
// the next one opens. Pure functions only (no React), so they are tested on their own in test/wizard.test.js.
//
// Each marketplace is New or Existing on its own: a saree can be a new catalogue on Meesho and an existing one on
// Flipkart. New marketplaces share the sarees typed in step 4; an Existing marketplace works with one catalogue
// already made for one of its accounts.
import { blankDesign, designsFromDraft, isColourField } from './designs.js'
import { PLATFORMS, allowedValue, designFields as fieldsOfDesign, fieldValue, flipkartPrice } from './platforms.js'

export const STEPS = [
  { id: 'accounts', title: 'Marketplace & accounts', short: 'Accounts', description: 'Where the catalogue goes' },
  { id: 'type', title: 'Catalogue type', short: 'Type', description: 'New or existing, per marketplace' },
  { id: 'details', title: 'Catalogue details', short: 'Details', description: 'Category, template or catalogue' },
  { id: 'sarees', title: 'Sarees & photos', short: 'Sarees', description: 'SKU, price, details, photos' },
  { id: 'review', title: 'Review & generate', short: 'Review', description: 'Check, then make the file' },
]
export const STEP = Object.fromEntries(STEPS.map((s, i) => [s.id, i]))

export const TYPE_LABEL = { new: 'New catalogue', existing: 'Existing catalogue' }

const str = (v) => (v === null || v === undefined ? '' : String(v).trim())
const num = (v) => (str(v) === '' ? NaN : Number(str(v).replace(/[₹,\s]/g, '')))
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * The wizard state from a saved copy (this browser's autosave or a draft). An older copy from the one-page screen
 * ({ accountIds, categoryId, templateIds, designs }) opens as New on the marketplaces of its accounts.
 */
export function wizardFromSaved(saved, accounts = []) {
  const s = saved && typeof saved === 'object' ? saved : {}
  const accountIds = Array.isArray(s.accountIds) ? s.accountIds.filter((x) => typeof x === 'string') : []
  const fromAccounts = PLATFORMS.filter((m) => accounts.some((a) => a.marketplace === m && accountIds.includes(a.id)))
  const platforms = Array.isArray(s.platforms) ? PLATFORMS.filter((m) => s.platforms.includes(m)) : fromAccounts
  const older = !s.types && accountIds.length > 0
  const types = Object.fromEntries(PLATFORMS.map((m) => [m, ['new', 'existing'].includes(s.types?.[m]) ? s.types[m] : older && platforms.includes(m) ? 'new' : '']))
  return {
    step: Number.isInteger(s.step) ? Math.min(Math.max(s.step, 0), STEPS.length - 1) : 0,
    furthest: Number.isInteger(s.furthest) ? Math.min(Math.max(s.furthest, 0), STEPS.length - 1) : 0,
    platforms,
    accountIds,
    types,
    existing: Object.fromEntries(PLATFORMS.map((m) => [m, typeof s.existing?.[m] === 'string' ? s.existing[m] : ''])),
    categoryId: typeof s.categoryId === 'string' ? s.categoryId : '',
    templateIds: s.templateIds && typeof s.templateIds === 'object' ? s.templateIds : s.marketplace && s.templateId ? { [s.marketplace]: s.templateId } : {},
    designs: designsFromDraft(s),
    draftId: typeof s.draftId === 'string' ? s.draftId : '',
    draftName: typeof s.draftName === 'string' ? s.draftName : '',
  }
}

/** A fresh wizard. The marketplaces and accounts picked can stay (startNew keeps them for the next catalogue). */
export const blankWizard = (keep = {}) => ({ ...wizardFromSaved({}), ...keep, designs: [blankDesign()], existing: { Meesho: '', Flipkart: '' }, step: keep.step ?? 0, furthest: keep.furthest ?? 0, draftId: '', draftName: '' })

/**
 * Which accounts and marketplaces are in use. Only active accounts of a picked marketplace count, so an account
 * of a marketplace that was un-picked never gets a file.
 */
export function selectionOf(w, activeAccounts) {
  const chosenBy = Object.fromEntries(PLATFORMS.map((m) => [m, w.platforms.includes(m) ? activeAccounts.filter((a) => a.marketplace === m && w.accountIds.includes(a.id)) : []]))
  const newPlatforms = w.platforms.filter((m) => w.types[m] === 'new')
  const existingPlatforms = w.platforms.filter((m) => w.types[m] === 'existing')
  return { chosenBy, chosen: PLATFORMS.flatMap((m) => chosenBy[m]), newPlatforms, existingPlatforms }
}

// ---- What each step needs. Every check returns [{ message, ... }]: empty means the step is complete. ----

export function accountIssues(w, activeAccounts) {
  if (!activeAccounts.length) return [{ message: 'Add a seller account in Seller Accounts first.' }]
  if (!w.platforms.length) return [{ message: 'Pick Meesho, Flipkart or both.' }]
  const { chosenBy } = selectionOf(w, activeAccounts)
  return w.platforms.filter((m) => !chosenBy[m].length).map((m) => ({
    platform: m,
    message: activeAccounts.some((a) => a.marketplace === m) ? `Pick at least one ${m} account.` : `There is no active ${m} account. Add one in Seller Accounts, or un-pick ${m}.`,
  }))
}

export function typeIssues(w, activeAccounts) {
  const { chosenBy } = selectionOf(w, activeAccounts)
  const out = []
  for (const m of w.platforms) {
    if (!w.types[m]) out.push({ platform: m, message: `Choose New or Existing for ${m}.` })
    // A catalogue made before lives in one account: working on it with two accounts ticked would mix them.
    else if (w.types[m] === 'existing' && chosenBy[m].length > 1) out.push({ platform: m, step: STEP.accounts, message: `An existing ${m} catalogue belongs to one account. Keep one ${m} account ticked in step 1 (${chosenBy[m].length} are ticked).` })
  }
  return out
}

/**
 * Step 3. New marketplaces need the category and their template (and, on Flipkart, a template file not used
 * before); an Existing marketplace needs one catalogue of its account.
 *   used: { Meesho: template|null, Flipkart: template|null } for the New marketplaces
 *   reusedFiles: [[account, batch]] Flipkart accounts whose template file already made a catalogue
 *   batches: every catalogue made here (to check an Existing pick still belongs to the account)
 */
export function detailIssues(w, { sel, category, used, reusedFiles = [], batches = [] }) {
  const out = []
  if (sel.newPlatforms.length) {
    if (!category) out.push({ message: 'Choose the saree category.' })
    for (const m of sel.newPlatforms) if (!used[m]) out.push({ platform: m, message: `There is no ${m} template yet. Upload it on Platform Templates.` })
    for (const [a, b] of reusedFiles) out.push({ platform: 'Flipkart', message: `${a.storeName}'s Flipkart template file was already used for ${b.batchCode}. Add a fresh template for it.` })
  }
  for (const m of sel.existingPlatforms) {
    const account = sel.chosenBy[m][0]
    const b = batches.find((x) => x.id === w.existing[m])
    if (!w.existing[m]) out.push({ platform: m, message: `Pick the existing ${m} catalogue to work on.` })
    else if (!b || b.marketplace !== m || b.account?.id !== account?.id) out.push({ platform: m, message: `The ${m} catalogue picked is not in ${account?.storeName || 'this account'}. Pick it again.` })
  }
  return out
}

/**
 * Step 4 for the New marketplaces: everything a file needs, checked before Continue so the server rarely has to
 * refuse it. Each issue names its design and colour ({ d, c }) so it shows in the right place.
 *   fields: formFields(used); askName: a template takes a product name; skuLimit: shortest SKU limit;
 *   separatePrice: Meesho and Flipkart are both New (Flipkart may have its own price).
 */
export function designIssues(designs, { fields, askName, skuLimit, separatePrice = false, hasFlipkart = false } = {}) {
  const out = []
  if (!designs.length) return [{ message: 'Add at least one design.' }]
  const designFields = fields ? [...fields.shared, ...fields.only.Meesho, ...fields.only.Flipkart].filter((f) => !f.colour) : []
  const colourFields = fields ? [...fields.shared, ...fields.only.Meesho, ...fields.only.Flipkart].filter((f) => f.colour) : []
  const seen = new Map()
  const many = designs.length > 1
  designs.forEach((dz, d) => {
    const name = many ? `Design ${d + 1}` : 'The design'
    if (askName && !str(dz.productName)) out.push({ d, field: 'productName', message: `${name}: type the product name.` })
    const prices = [['', dz.price, dz.mrp]]
    if (separatePrice && hasFlipkart && dz.fSame === false) {
      const f = flipkartPrice(dz, true)
      prices.push(['Flipkart ', f.price, f.mrp])
    }
    for (const [tag, price, mrp] of prices) {
      const p = num(price)
      const m = num(mrp)
      if (!(p > 0)) out.push({ d, field: 'price', message: `${name}: enter the ${tag}selling price.` })
      if (!(m > 0)) out.push({ d, field: 'mrp', message: `${name}: enter the ${tag}MRP.` })
      if (p > 0 && m > 0 && p > m) out.push({ d, field: 'price', message: `${name}: the ${tag}selling price (₹${p}) is more than the MRP (₹${m}).` })
    }
    for (const f of fieldsOfDesign(designFields, dz)) {
      if (f.column.hasFormula) continue
      const v = fieldValue(f, dz.extra)
      if (f.column.required && !str(v)) out.push({ d, field: f.column.header, message: `${name}: fill ${f.label || f.column.header}.` })
      else if (str(v)) out.push(...ownValueIssues(f, dz.extra, name, d))
    }
    dz.colours.forEach((cz, c) => {
      const where = dz.colours.length > 1 ? `${name}, colour ${c + 1}` : name
      const sku = str(cz.sku)
      if (!sku) out.push({ d, c, field: 'sku', message: `${where}: type the SKU.` })
      else {
        if (skuLimit && sku.length > skuLimit) out.push({ d, c, field: 'sku', message: `${where}: the SKU is ${sku.length} characters; the template takes up to ${skuLimit}.` })
        const key = sku.toUpperCase()
        if (seen.has(key)) out.push({ d, c, field: 'sku', message: `${where}: SKU ${sku} is also used by ${seen.get(key)}. Every saree needs its own SKU.` })
        else seen.set(key, where.toLowerCase())
      }
      if (!(cz.images || []).length) out.push({ d, c, field: 'images', message: `${where}: add at least one photo (the first is the main photo).` })
      for (const f of colourFields) {
        const v = fieldValue(f, cz.extra)
        if (f.column.required && !str(v)) out.push({ d, c, field: f.column.header, message: `${where}: pick ${f.column.header}.` })
        else if (str(v)) out.push(...ownValueIssues(f, cz.extra, where, d, c))
      }
    })
  })
  return out
}

// A value typed once for both marketplaces that one of them doesn't allow needs that marketplace's own value.
function ownValueIssues(f, extra, where, d, c) {
  if (f.links.length < 2) return []
  return f.links.filter((l) => !allowedValue(l.column, fieldValue(f, extra)) && !str(extra?.[`@${l.platform}/${l.column.header}`]))
    .map((l) => ({ d, c, field: f.column.header, message: `${where}: “${fieldValue(f, extra)}” is not in ${l.platform}'s list for ${l.column.header}. Pick the ${l.platform} value.` }))
}

/** The step the wizard may show: the asked one, or the first earlier step that is not complete. */
export function reachableStep(want, issuesByStep) {
  for (let i = 0; i < want; i += 1) if (issuesByStep[i]?.length) return i
  return want
}

/** Short words for a design count, e.g. "2 designs, 5 sarees". */
export function sareeCountText(designs) {
  const n = designs.reduce((k, d) => k + d.colours.length, 0)
  return `${plural(designs.length, 'design')}, ${plural(n, 'saree')}`
}

/** What a draft is called when no name is typed: the first product name or SKU, else the date. */
export function draftNameFor(w, now = new Date()) {
  const d = w.designs?.[0]
  const base = str(d?.productName) || str(d?.colours?.[0]?.sku)
  return (base || `Catalogue ${now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`).slice(0, 120)
}

/** What is saved in a draft and in this browser (no screen-only fields). */
export function savedState(w) {
  const { platforms, accountIds, types, existing, categoryId, templateIds, designs, step, furthest, draftId, draftName } = w
  return { platforms, accountIds, types, existing, categoryId, templateIds, designs, step, furthest, draftId, draftName }
}

/** The part of the state that matters for "unsaved changes" (moving between steps is not a change). */
export const workOf = (w) => JSON.stringify({ ...savedState(w), step: undefined, furthest: undefined, draftId: undefined, draftName: undefined })

/** Whether anything worth keeping has been typed or picked. */
export function hasWork(w) {
  return w.designs.some((d) => str(d.productName) || str(d.price) || str(d.mrp) || Object.values(d.extra || {}).some(str) || d.colours.some((c) => str(c.sku) || c.images?.length || Object.values(c.extra || {}).some(str)))
    || PLATFORMS.some((m) => w.existing[m])
}

/**
 * The designs of a catalogue made before, rebuilt from its saved sarees, so the same listing checks used for a new
 * catalogue can audit an existing one. Colours of one design share their group (Flipkart Group ID); a saree
 * without a group is a design of its own.
 */
export function batchAsDesigns(batch) {
  const groups = new Map()
  for (const r of batch?.rows || []) {
    const k = r.group || `sku:${r.sku}`
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(r)
  }
  return [...groups.entries()].map(([k, rows]) => {
    const first = rows[0]
    const extra = Object.fromEntries(Object.entries(first.extra || {}).filter(([h]) => !isColourField(h)))
    return {
      key: k,
      productName: first.productName || '',
      price: first.price === undefined || first.price === null ? '' : String(first.price),
      mrp: first.mrp === undefined || first.mrp === null ? '' : String(first.mrp),
      extra,
      colours: rows.map((r) => ({ key: r.sku, sku: r.sku, images: r.images || [], extra: Object.fromEntries(Object.entries(r.extra || {}).filter(([h]) => isColourField(h))), live: Boolean(r.live), rejected: r.rejected || null })),
    }
  })
}

/** Whether a catalogue made before matches a search: its code, category, SKUs or product names. */
export function batchMatches(batch, q) {
  const s = str(q).toLowerCase()
  if (!s) return true
  return [batch.batchCode, batch.category?.name, batch.uploadStatus, ...batch.rows.flatMap((r) => [r.sku, r.productName])].some((x) => String(x || '').toLowerCase().includes(s))
}
