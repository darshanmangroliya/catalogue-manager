import AccountCatalogue from '../models/AccountCatalogue.js'
import CatalogueBatch from '../models/CatalogueBatch.js'
import SellerAccount from '../models/SellerAccount.js'
import { writeCells } from './xlsx.service.js'
import { emptyValueFor, isDescriptionHeader, isFabricField, isListingTextHeader, isRequired } from './templateImport.service.js'
import { fingerprintsFor, lookalikePhoto, samePhoto } from './photoMatch.service.js'

// Builds the upload-ready file for a "New Catalogue": the platform template, filled with
//   fixed values (same on every listing) < seller account details < saree category details < what was typed per saree.

const str = (v) => (v === null || v === undefined ? '' : String(v).trim())
export const skuKey = (sku) => str(sku).toUpperCase()
const NUMERIC = /^-?\d+(\.\d+)?$/

// The text Meesho's QC reads for refused words, wherever it was typed: this saree, its category or the template.
const isBuyerText = (c) => !['formula', 'system'].includes(c.source) && (c.rowField === 'productName' || isDescriptionHeader(c.header))

/** The value each column gets for one saree row, before checks. */
export function valuesFor(template, { accountValues = {}, categoryValues = {}, meeshoWords = [] }, row) {
  const out = new Map()
  for (const c of template.columns) {
    let v = ''
    switch (c.source) {
      case 'fixed': v = c.fixedValue; break
      case 'account': v = accountValues[c.header]; break
      case 'category':
        v = categoryValues[c.header]
        // HSN, weight, purity: the category's own value, else the default saved on the template.
        if (!str(v) && isFabricField(template.marketplace, c.header)) v = c.fixedValue
        break
      case 'row':
        if (c.rowField === 'sku') v = row.sku
        else if (c.rowField === 'productName') v = row.productName
        else if (c.rowField === 'price') v = row.price
        else if (c.rowField === 'mrp') v = row.mrp
        else if (c.rowField?.startsWith('image')) v = row.images?.[Number(c.rowField.slice(5)) - 1]
        else v = row.extra?.[c.header]
        // A description saved on the category before it was typed per saree is still used when left empty.
        if (!str(v) && isDescriptionHeader(c.header)) v = categoryValues[c.header]
        break
      default: v = '' // formula / system columns are left to the template
    }
    // Search Keywords / Other Details written for this saree on New Catalogue win over the category's saved value.
    if (['category', 'fixed'].includes(c.source) && isListingTextHeader(c.header) && str(row.extra?.[c.header])) v = row.extra[c.header]
    // Meesho refuses some brand-like words in the name and description: its file gets the listed word instead.
    if (template.marketplace === 'Meesho' && isBuyerText(c)) v = replaceWords(v, meeshoWords)
    // Colours of one design: Flipkart shows them as one product with colour choices when they share a Group ID.
    if (GROUP_HEADERS.includes(c.header.toLowerCase()) && str(row.group)) v = row.group
    if (!str(v) && !['formula', 'system'].includes(c.source)) v = emptyValueFor(template.marketplace, c.header)
    out.set(c.header, str(v))
  }
  // Flipkart's "Brand Color" is the saree's Color unless typed separately.
  for (const [to, from] of Object.entries(FALLBACKS)) {
    const target = template.columns.find((c) => c.header.toLowerCase() === to)
    const source = template.columns.find((c) => c.header.toLowerCase() === from)
    if (target && source && !out.get(target.header)) out.set(target.header, out.get(source.header) || '')
  }
  return out
}

const FALLBACKS = { 'brand color': 'color' }
export const GROUP_HEADERS = ['group id']

// Flipkart takes several values in one cell, joined with "::" (e.g. "Casual::Wedding").
export const MULTI_SEPARATOR = '::'
const partsOf = (c, v) => (c.multi ? v.split(MULTI_SEPARATOR).map((x) => x.trim()).filter(Boolean) : [v])

// Words Meesho's QC refuses as "Error keywords" in the product name or description (brand names), with what the
// Meesho file gets instead. The seller can change the list in Settings. Longer phrases are matched first, so
// "navy blue" becomes "dark blue" (not "dark blue blue").
// Seen on real Meesho QC reports: "navy" (Error), and "maroon" and "an" (brand warnings, which still made the rows
// INVALID: "You can keep warning keywords except for brands / prohibited listings"). Also flagged for other sellers
// as brand warnings: desi, real, chocolate, honey (github.com/pransu49/oms-sync pull 42).
export const DEFAULT_MEESHO_WORDS = [
  { word: 'navy blue', instead: 'dark blue' },
  { word: 'navy', instead: 'dark blue' },
  { word: 'maroon', instead: 'deep red' },
  { word: 'an', instead: 'one' },
  { word: 'desi', instead: 'traditional' },
  { word: 'real', instead: 'genuine' },
  { word: 'chocolate brown', instead: 'dark brown' },
  { word: 'chocolate', instead: 'dark brown' },
  { word: 'honey', instead: 'golden' },
  // "Care(Warning) detected in PRODUCT DESCRIPTION" (Luxaro, December 2026): "Care: cold water wash only".
  { word: 'care', instead: 'washing' },
  // "next(Warning) detected in PRODUCT DESCRIPTION" (December 2026): "your next party". NEXT is a clothing brand.
  { word: 'next to', instead: 'beside' },
  { word: 'next', instead: 'upcoming' },
  // "Aqua(Warning) detected in PRODUCT NAME" and in the description (Luxaro, December 2026): "Aqua Blue … Saree". The
  // Color column may still say Aqua Blue: Meesho's own list has it, and only the text was flagged.
  { word: 'aqua', instead: 'rama' },
]

// Words added to the defaults after sellers may have saved their own list: added to a saved list once (a seller who
// then deletes one keeps it deleted).
export const LATER_MEESHO_WORDS = ['care', 'next to', 'next', 'aqua']

// Words never allowed in a listing's name or description on either platform: copies and fakes (counterfeit and
// trademark rules), and well-known saree brands and designers, which only their owners may use.
export const DEFAULT_BLOCKED_WORDS = [
  'replica', 'first copy', '1st copy', 'master copy', 'copy of', 'dupe', 'fake', 'inspired by', 'look alike', 'lookalike',
  'Sabyasachi', 'Manish Malhotra', 'Nalli', 'Pothys', 'Kalki', 'Biba', 'Fabindia', 'Manyavar', 'Mohey', 'Global Desi',
  'Satya Paul', 'Ritu Kumar', 'Taneira', 'Kalamandir', 'Soch', 'Meena Bazaar',
]

/** The listed words found in a text (whole words, any case). */
export function findWords(text, words = []) {
  const t = String(text || '')
  return words.filter((w) => str(w) && new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(str(w))}(?![\\p{L}\\p{N}])`, 'iu').test(t))
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const sameCase = (found, to) => (found === found.toUpperCase() && found !== found.toLowerCase() ? to.toUpperCase() : found[0] === found[0].toUpperCase() && found[0] !== found[0].toLowerCase() ? to.charAt(0).toUpperCase() + to.slice(1) : to)

/**
 * Replaces each listed word or phrase (whole words, any case) with its "instead", keeping capitals. An "instead" that
 * is itself refused is replaced too. The same rule is in frontend/src/utils/meeshoWords.js, which shows it beforehand.
 */
export function replaceWords(text, words = []) {
  const list = words.filter((w) => str(w?.word)).map((w) => ({ word: str(w.word).toLowerCase(), instead: str(w.instead) }))
  if (!text || !list.length) return text
  const map = new Map(list.map((w) => [w.word, w.instead]))
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${[...map.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`, 'giu')
  const once = (t) => {
    let out = t.replace(re, (found) => sameCase(found, map.get(found.toLowerCase())))
    if (out !== t && list.some((w) => !w.instead)) out = out.replace(/ {2,}/g, ' ').replace(/ +([.,;!?])/g, '$1').trim()
    return out
  }
  const first = once(String(text))
  let now = first
  for (let i = 0; i < 5; i++) {
    const next = once(now)
    if (next === now) return now
    now = next
  }
  return first // words that keep bringing each other back: checkRows stops the file
}

// Contact details and links, which Meesho and Flipkart do not allow in a listing's name or description.
const CONTACT_PATTERNS = [
  [/\b[\w.+-]+@[\w-]+\.[\w.]+\b/, 'an email address'],
  [/(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|in|net|org|shop|store)\b/i, 'a web link'],
  [/(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/, 'a phone number'],
  [/\b(?:whats\s?app|call\s+(?:me|us|now)|contact\s+(?:me|us))\b/i, 'a request to contact you'],
]

const colourKey = (r) => Object.entries(r.extra || {}).filter(([k]) => /^colou?r$/i.test(k)).map(([, v]) => str(v).toLowerCase()).join('|')

/**
 * The sarees that go into a platform's file. Meesho blocks the same saree listed again with the same photos as a
 * duplicate, so Meesho gets only the first listing of each colour of a design; the extra listings of the same
 * colour ("Make photo listings": 002, 003 …) go to Flipkart only, unless the Meesho account has photo listings
 * switched on (Seller Accounts). Other platforms get every row.
 */
/** Meesho's newer "Wrong/Defective Return Discount(₹)" column. Optional on Meesho: the app leaves it empty. */
export const isReturnDiscount = (header) => /^wrong\/defective return discount/i.test(String(header || '').trim())

export function listingsFor(marketplace, rows, account = null) {
  if (marketplace !== 'Meesho' || account?.meeshoPhotoListings) return rows
  const seen = new Set()
  return rows.filter((r) => {
    if (!str(r.group)) return true
    const key = `${str(r.group)}|${colourKey(r)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Flipkart shows listings that share a Group ID as one product with colour choices, so no two of them may have the
 * same colour ("Grouping Failed. This product has matching variant attributes"). Listings of one design that repeat
 * a colour (e.g. "Make photo listings": 002, 003 … of the same colour) are split into groups by their place among
 * that colour's listings: every colour's 1st listing is one group, every colour's 2nd listing the next, and so on,
 * each named after its first SKU. A listing left alone in its group gets no Group ID. Groups whose colours are all
 * different are left as they are.
 */
export function variantGroups(rows) {
  const colourOf = colourKey
  const byGroup = new Map()
  rows.forEach((r, i) => { if (str(r.group)) byGroup.set(str(r.group), [...(byGroup.get(str(r.group)) || []), i]) })
  const out = rows.map((r) => ({ ...r }))
  for (const idxs of byGroup.values()) {
    const colours = idxs.map((i) => colourOf(rows[i]))
    if (new Set(colours).size === colours.length) continue
    const seen = new Map()
    const sets = []
    idxs.forEach((i, k) => {
      const n = seen.get(colours[k]) || 0
      seen.set(colours[k], n + 1)
      ;(sets[n] ||= []).push(i)
    })
    for (const set of sets) for (const i of set) out[i].group = set.length > 1 ? str(rows[set[0]].sku) : ''
  }
  return out
}

/** Checks the merged values of every row against the template: compulsory fields and dropdown values. */
export function checkRows(template, sources, rows) {
  const problems = []
  rows.forEach((row, i) => {
    const values = valuesFor(template, sources, row)
    for (const c of template.columns) {
      if (c.source === 'formula' || c.source === 'system') continue
      if (isReturnDiscount(c.header)) continue // Meesho's "Return Discount": optional, always left empty
      const v = values.get(c.header)
      const where = { fixed: 'template settings', account: 'seller account details', category: 'category details', row: 'this saree' }[c.source]
      if (!v) {
        if (isRequired(template.marketplace, c)) problems.push({ row: i, field: c.header, source: c.source, message: `${c.header} is required (fill it in ${where}).` })
        continue
      }
      // Group ID is a code we make up (the first colour's SKU); Flipkart's file lists example values for it, not a rule.
      if (c.options.length && !GROUP_HEADERS.includes(c.header.toLowerCase())) {
        for (const part of partsOf(c, v)) {
          if (!c.options.some((o) => o.toLowerCase() === part.toLowerCase())) {
            problems.push({ row: i, field: c.header, source: c.source, message: `“${part}” is not an allowed ${c.header}. Pick one from the list.` })
          }
        }
      }
      if (c.multi && c.maxValues && partsOf(c, v).length > c.maxValues) {
        problems.push({ row: i, field: c.header, source: c.source, message: `${c.header} takes at most ${c.maxValues} values.` })
      }
      if (c.kind === 'integer' && !/^\d+$/.test(v)) {
        problems.push({ row: i, field: c.header, source: c.source, message: `${c.header} must be a whole number (no decimals), e.g. 1299.` })
      } else if (c.kind === 'decimal' && !NUMERIC.test(v)) {
        problems.push({ row: i, field: c.header, source: c.source, message: `${c.header} must be a number.` })
      }
      if (c.maxLength && v.length > c.maxLength) {
        problems.push({ row: i, field: c.header, source: c.source, message: `${c.header} can be at most ${c.maxLength} characters (it has ${v.length}).` })
      }
    }
    for (const c of template.columns) {
      if (c.source !== 'row' || !c.formula || isReturnDiscount(c.header) || !/return/i.test(c.header)) continue
      const v = values.get(c.header)
      if (!v) continue
      const n = Number(v)
      if (!Number.isFinite(n) || n <= 0) problems.push({ row: i, field: c.header, source: 'row', message: `${c.header} must be a number above 0.` })
      else if (n > Number(row.price)) problems.push({ row: i, field: c.header, source: 'row', message: `${c.header} must not be more than the selling price.` })
    }
    // Flipkart: with procurement type "express" the SLA is in hours and may only be 1 or 2.
    const typeCol = template.columns.find((c) => c.header.toLowerCase() === 'procurement type')
    const slaCol = template.columns.find((c) => /^procurement sla/i.test(c.header))
    if (typeCol && slaCol && values.get(typeCol.header).toLowerCase() === 'express' && !['1', '2'].includes(values.get(slaCol.header))) {
      problems.push({ row: i, field: slaCol.header, source: slaCol.source, message: 'With Express, Procurement SLA is in hours: use 1 or 2 (hours).' })
    }
    // Marketplaces refuse contact details and links in the name and description (buyers must order through them),
    // and copies, fakes and other brands' names.
    for (const c of template.columns) {
      if (c.source !== 'row' || !(c.rowField === 'productName' || isDescriptionHeader(c.header))) continue
      const v = values.get(c.header) || ''
      const blocked = findWords(v, sources.blockedWords || [])
      if (blocked.length) problems.push({ row: i, field: c.header, source: 'row', message: `${c.header} has “${blocked.join('”, “')}”. ${template.marketplace} can block listings that name other brands or copies: take it out (Settings → Listing words).` })
      const found = CONTACT_PATTERNS.find(([re]) => re.test(v))
      if (found) problems.push({ row: i, field: c.header, source: 'row', message: `${c.header} has ${found[1]}. ${template.marketplace} does not allow contact details or links in listings: take it out.` })
    }
    // The last check of a Meesho file: no refused word is left in it, whoever wrote the text.
    if (template.marketplace === 'Meesho') {
      for (const c of template.columns.filter(isBuyerText)) {
        const left = findWords(values.get(c.header), (sources.meeshoWords || []).map((w) => w.word))
        if (left.length) problems.push({ row: i, field: c.header, source: 'row', message: `${c.header} would still have “${left.join('”, “')}”, which Meesho refuses. Change what is written instead of it in Settings → Listing words.` })
      }
    }
    const price = Number(row.price)
    const mrp = Number(row.mrp)
    if (Number.isFinite(price) && Number.isFinite(mrp) && price > mrp) {
      problems.push({ row: i, field: 'price', source: 'row', message: 'Selling price must not be more than MRP.' })
    }
  })
  return problems
}

// The saree's own colour as typed (Color, Colour, Saree Color …; not Blouse Color), in capitals; '' when not typed.
const SAREE_COLOUR = /^(saree |sari |brand |primary )?colou?r$/i
export function sareeColour(row) {
  const extra = row?.extra instanceof Map ? Object.fromEntries(row.extra) : row?.extra || {}
  const keys = Object.keys(extra).filter((k) => SAREE_COLOUR.test(k.trim()))
  // Plain "Color" first; Flipkart's "Brand Color" only when Color is empty.
  keys.sort((a, b) => (/^colou?r$/i.test(a.trim()) ? -1 : /^colou?r$/i.test(b.trim()) ? 1 : 0))
  for (const k of keys) {
    const v = str(extra[k]).split(MULTI_SEPARATOR)[0].trim().replace(/\s+/g, ' ').toUpperCase()
    if (v) return v
  }
  return ''
}
const otherColour = (a, b) => Boolean(a) && Boolean(b) && a !== b

/**
 * The SKUs that can't be used yet for a new saree, looked up in EVERY account on both platforms: imported or added
 * listings, and catalogues made here. Returns Map(SKU key → { sku, accounts, confirm, message }).
 *   In an account the new catalogue goes to (accountIds; every account when not given): always stopped.
 *   Only in other accounts: stopped until the seller says it is the same saree (`sameSaree` has its SKU), so one
 *   saree keeps one SKU everywhere, and another saree can't take that SKU by mistake.
 */
export async function takenSkus(skus, { accountIds = null, sameSaree = [], exceptBatchId } = {}) {
  const typed = new Map()
  for (const sku of skus) if (skuKey(sku) && !typed.has(skuKey(sku))) typed.set(skuKey(sku), str(sku))
  if (!typed.size) return new Map()
  const keys = [...typed.keys()]
  const [accounts, listings, batches] = await Promise.all([
    SellerAccount.find().select('label marketplace').lean(),
    AccountCatalogue.find({ sellerSkuKey: { $in: keys } }).select('account sellerSkuKey').lean(),
    CatalogueBatch.find({ 'rows.skuKey': { $in: keys }, ...(exceptBatchId ? { _id: { $ne: exceptBatchId } } : {}) }).select('account rows.skuKey').lean(),
  ])
  // Stores can have the same name on both platforms, so the platform is said unless the name already has it.
  const names = new Map(accounts.map((a) => [String(a._id), a.label.toLowerCase().includes(a.marketplace.toLowerCase()) ? a.label : `${a.label} (${a.marketplace})`]))
  const chosen = accountIds && new Set(accountIds.map(String))
  const confirmed = new Set(sameSaree.map(skuKey))
  const found = new Map(keys.map((k) => [k, { chosen: new Set(), other: new Set() }]))
  const add = (key, account) => found.get(key)?.[!chosen || chosen.has(String(account)) ? 'chosen' : 'other'].add(names.get(String(account)) || 'a deleted account')
  for (const l of listings) add(l.sellerSkuKey, l.account)
  for (const b of batches) for (const r of b.rows) add(r.skuKey, b.account)

  const taken = new Map()
  for (const [key, where] of found) {
    const sku = typed.get(key)
    if (where.chosen.size) {
      const list = [...where.chosen].sort()
      taken.set(key, { sku, accounts: list, confirm: false, message: `SKU ${sku} already exists in ${list.join(', ')}. Untick ${list.length === 1 ? 'that account' : 'those accounts'} in step 1, or use a new SKU.` })
    } else if (where.other.size && !confirmed.has(key)) {
      const list = [...where.other].sort()
      taken.set(key, { sku, accounts: list, confirm: true, message: `SKU ${sku} already exists in ${list.join(', ')}. Say if it is the same saree, or use a new SKU.` })
    }
  }
  return taken
}

/**
 * The duplicate check on Save: every SKU, and the main (first) photo of every saree, is checked against what is
 * already recorded and against the other rows. Any clash blocks the whole batch. Photos after the first one are
 * never a clash.
 *
 * SKUs: see takenSkus. `skuAccountIds` are all the accounts of this Save, when `accountIds` has one platform's only.
 *
 * Main photos are checked in every account: a photo already used by ANOTHER SKU blocks wherever it is. The same
 * saree (same SKU) may reuse its own photos in any account it isn't listed in yet, and on the other platform.
 */
export async function findDuplicates(rows, { exceptBatchId, marketplace, accountIds = null, skuAccountIds = accountIds, sameSaree = [] } = {}) {
  const duplicates = []
  const keys = rows.map((r) => skuKey(r.sku))
  const accountDocs = await SellerAccount.find().select('label')
  const accounts = new Map(accountDocs.map((a) => [String(a._id), a.label]))
  const otherPlatform = (m) => Boolean(marketplace) && Boolean(m) && m !== marketplace
  const chosen = accountIds ? new Set(accountIds.map(String)) : null

  // Same SKU twice in this catalogue.
  const firstRow = new Map()
  keys.forEach((k, i) => {
    if (!k) return
    if (firstRow.has(k)) duplicates.push({ row: i, kind: 'sku', sku: rows[i].sku, message: `SKU ${rows[i].sku} is used twice in this catalogue (also ${rows[firstRow.get(k)].where || `saree ${firstRow.get(k) + 1}`}).`, accounts: [] })
    else firstRow.set(k, i)
  })

  const taken = await takenSkus(rows.map((r) => r.sku), { accountIds: skuAccountIds, sameSaree, exceptBatchId })
  for (const [key, x] of taken) duplicates.push({ row: firstRow.get(key), kind: 'sku', ...x })

  // Same MAIN (first) photo as another saree, here or in any account. Only the first photo counts: the
  // other photos may be shared, so one design can be listed several times with its photos in a different
  // order and a different first photo. "Same" means the same link, or the same picture (same shot and angle,
  // even saved again, resized or slightly cropped), but not the same pose in another colour.
  // Two sarees whose saree colours are typed differently (NAVY BLUE and BLACK) are different colours of a
  // design, so they never clash by look, only when the very same photo link is used for both.
  const mains = rows.map((r) => str(r.images?.[0]))
  const colours = rows.map(sareeColour)
  if (mains.some(Boolean)) {
    const batches = await CatalogueBatch.find(exceptBatchId ? { _id: { $ne: exceptBatchId } } : {}).select('account marketplace rows.sku rows.skuKey rows.images rows.extra').lean()
    const older = []
    for (const b of batches) for (const old of b.rows) {
      const url = str(old.images?.[0])
      if (url) older.push({ url, sku: old.sku, skuKey: old.skuKey, colour: sareeColour(old), marketplace: b.marketplace, account: String(b.account), label: accounts.get(String(b.account)) || 'a deleted account' })
    }
    const prints = await fingerprintsFor([...mains, ...older.map((o) => o.url)])
    const same = (a, b, colourA, colourB) => a === b || (!otherColour(colourA, colourB) && samePhoto(prints.get(a), prints.get(b)))

    mains.forEach((u, i) => {
      if (!u) return
      // Same main photo as an earlier saree in this catalogue (the same SKU twice is reported above).
      const j = mains.findIndex((v, k) => k < i && v && keys[k] !== keys[i] && same(v, u, colours[k], colours[i]))
      if (j >= 0) {
        duplicates.push({ row: i, kind: 'photo', sku: rows[i].sku, message: `The main (first) photo of SKU ${rows[i].sku} is the same as the main photo of ${rows[j].where || `saree ${j + 1}`} (SKU ${rows[j].sku}). Put a different photo first.`, accounts: [] })
        return
      }
      const reported = new Set()
      for (const old of older) {
        // The same saree (same SKU) on the other platform may use the same photos.
        if (otherPlatform(old.marketplace) && old.skuKey === keys[i]) continue
        // The same saree (same SKU) listed in an account that isn't ticked may use its own photos here.
        if (chosen && !chosen.has(old.account) && old.skuKey === keys[i]) continue
        if (!same(old.url, u, old.colour, colours[i])) continue
        const key = `${old.sku}:${old.label}`
        if (reported.has(key)) continue
        reported.add(key)
        duplicates.push({ row: i, kind: 'photo', sku: rows[i].sku, message: `The main (first) photo of SKU ${rows[i].sku} is the same as the main photo of SKU ${old.sku} in ${old.label}. Put a different photo first.`, accounts: [old.label] })
      }
    })
  }
  return duplicates.sort((a, b) => a.row - b.row)
}

// Formulas the templates use, worked out so the file has the answers even if it is uploaded without
// opening it in Excel first. Unknown formulas are left for Excel to calculate.
export function evaluateFormula(formula, rowValues) {
  try {
    return new FormulaParser(String(formula).replace(/^=/, ''), rowValues).run()
  } catch {
    return undefined // a formula this small evaluator doesn't know: left to the template
  }
}

// The few Excel formulas marketplace templates put in their data rows, worked out for one row so the file carries
// the value (uploaders read the saved value, not the formula): numbers, "text", cells of the same row (F5),
// + - * /, comparisons (= <> > < >= <=), and IF, INT, MIN, MAX, ROUND, ABS.
// e.g. Meesho: IF(F5>28,F5-28,"") (returns price) and IF(INT(MIN(F5*30/100,28))=0,"",INT(MIN(F5*30/100,28))) (return discount).
class FormulaParser {
  constructor(text, rowValues) {
    this.toks = text.match(/\s+|"[^"]*"|\d+(?:\.\d+)?|[A-Z]+\d+|[A-Z]+(?=\()|<>|>=|<=|[-+*/=<>(),]|./g).filter((t) => !/^\s+$/.test(t))
    this.i = 0
    this.rowValues = rowValues
  }
  peek() { return this.toks[this.i] }
  next() { return this.toks[this.i++] }
  expect(t) { if (this.next() !== t) throw new Error('bad formula') }
  run() {
    const v = this.compare()
    if (this.i !== this.toks.length) throw new Error('bad formula')
    return typeof v === 'number' ? Math.round(v * 100) / 100 : v
  }
  compare() {
    const a = this.add()
    const op = this.peek()
    if (!['=', '<>', '>', '<', '>=', '<='].includes(op)) return a
    this.next()
    const b = this.add()
    if (op === '=' || op === '<>') {
      const same = typeof a === 'number' || typeof b === 'number' ? num(a) === num(b) : String(a).toLowerCase() === String(b).toLowerCase()
      return op === '=' ? same : !same
    }
    const [x, y] = [num(a), num(b)]
    return op === '>' ? x > y : op === '<' ? x < y : op === '>=' ? x >= y : x <= y
  }
  add() {
    let v = this.mul()
    while (this.peek() === '+' || this.peek() === '-') v = this.next() === '+' ? num(v) + num(this.mul()) : num(v) - num(this.mul())
    return v
  }
  mul() {
    let v = this.unary()
    while (this.peek() === '*' || this.peek() === '/') {
      const op = this.next()
      const b = num(this.unary())
      if (op === '/' && b === 0) throw new Error('divide by zero')
      v = op === '*' ? num(v) * b : num(v) / b
    }
    return v
  }
  unary() {
    if (this.peek() === '-') { this.next(); return -num(this.unary()) }
    return this.primary()
  }
  primary() {
    const t = this.next()
    if (t === undefined) throw new Error('bad formula')
    if (t === '(') { const v = this.compare(); this.expect(')'); return v }
    if (/^\d/.test(t)) return Number(t)
    if (t.startsWith('"')) return t.slice(1, -1)
    if (/^[A-Z]+\d+$/.test(t)) {
      const v = this.rowValues.get(t.replace(/\d+$/, ''))
      return v === undefined || v === null ? '' : NUMERIC.test(String(v)) ? Number(v) : v
    }
    if (this.peek() === '(') {
      this.next()
      const args = []
      if (this.peek() !== ')') { args.push(this.compare()); while (this.peek() === ',') { this.next(); args.push(this.compare()) } }
      this.expect(')')
      if (t === 'IF') return args[0] === true || (typeof args[0] === 'number' && args[0] !== 0) ? args[1] : (args.length > 2 ? args[2] : false)
      const n = args.map(num)
      switch (t) {
        case 'INT': return Math.floor(n[0])
        case 'MIN': return Math.min(...n)
        case 'MAX': return Math.max(...n)
        case 'ABS': return Math.abs(n[0])
        case 'ROUND': { const f = 10 ** (n[1] || 0); return Math.round(n[0] * f) / f }
        default: throw new Error(`unknown function ${t}`)
      }
    }
    throw new Error('bad formula')
  }
}
// A value as a number, the way Excel does sums: empty is 0, text that isn't a number can't be added.
function num(v) {
  if (v === '' || v === false) return 0
  if (v === true) return 1
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) throw new Error('not a number')
  return n
}


/** Writes the rows into the stored template file and returns the new .xlsx. */
export async function buildFile(template, fileBuffer, sources, rows) {
  if (rows.length > template.lastDataRow - template.firstDataRow + 1) {
    throw new Error(`This template takes at most ${template.lastDataRow - template.firstDataRow + 1} sarees at a time.`)
  }
  const cells = new Map()
  variantGroups(rows).forEach((row, i) => {
    const r = template.firstDataRow + i
    const values = valuesFor(template, sources, row)
    const byCol = new Map()
    const rowCells = new Map()
    for (const c of template.columns) {
      if (c.source === 'formula' || c.source === 'system') continue
      // Meesho's "Return Discount" stays empty, without the template's formula (it's optional on Meesho).
      if (isReturnDiscount(c.header)) {
        rowCells.set(c.col, { clear: true })
        continue
      }
      const v = values.get(c.header)
      if (!v) continue
      // Numbers go in as numbers unless the column is a dropdown (its values are text, e.g. HSN "006117")
      // or the template says the column is text.
      let value = v
      if (c.kind === 'integer' || c.kind === 'decimal') value = NUMERIC.test(v) ? Number(v) : v
      else if (c.kind !== 'text') value = NUMERIC.test(v) && (!c.options.length || GROUP_HEADERS.includes(c.header.toLowerCase())) && !/^0\d/.test(v) ? Number(v) : v
      byCol.set(c.col, value)
      rowCells.set(c.col, value)
    }
    for (const c of template.columns) {
      if (!c.formula || rowCells.has(c.col) || !['formula', 'row'].includes(c.source)) continue
      if (isReturnDiscount(c.header)) continue // left empty
      const formula = c.formula.replace(new RegExp(`([A-Z]+)${template.firstDataRow}(?!\\d)`, 'g'), `$1${r}`)
      const value = evaluateFormula(formula, byCol)
      if (value !== undefined) rowCells.set(c.col, { value, formula })
    }
    cells.set(r, rowCells)
  })
  return writeCells(fileBuffer, template.sheetName, cells)
}

/**
 * Photo listings that a marketplace may refuse as "the same product as one of yours" (Flipkart: "matches an
 * existing product of yours … Listing duplicate products is not permitted"), which on Flipkart fails its whole
 * colour group. A saree's main photo is compared with the main photos of the other listings of the same colour:
 * earlier rows of this list, and listings made before on the same accounts and platform. Exactly the same
 * picture is already a duplicate (blocked); this finds photos that only LOOK close (a near shot of the same view).
 * Rows: { sku, images, extra, group, where }. Returns warnings: [{ row, sku, message, like }].
 */
export async function findLookalikes(rows, { marketplace, accountIds = [], exceptBatchId, also = [] } = {}) {
  const mains = rows.map((r) => str(r.images?.[0]))
  if (!mains.some(Boolean)) return []
  const colours = rows.map(sareeColour)
  const older = []
  if (accountIds.length) {
    const batches = await CatalogueBatch.find({ account: { $in: accountIds }, marketplace, ...(exceptBatchId ? { _id: { $ne: exceptBatchId } } : {}) }).select('account rows.sku rows.skuKey rows.images rows.extra').lean()
    const labels = new Map((await SellerAccount.find({ _id: { $in: accountIds } }).select('label').lean()).map((a) => [String(a._id), a.label]))
    for (const b of batches) for (const old of b.rows) {
      const url = str(old.images?.[0])
      if (url) older.push({ url, sku: old.sku, skuKey: old.skuKey, colour: sareeColour(old), label: labels.get(String(b.account)) || '' })
    }
  }
  // e.g. on Remake: this catalogue's sarees already live (left out of the new file) still count.
  for (const r of also) if (str(r.images?.[0])) older.push({ url: str(r.images[0]), sku: r.sku, skuKey: skuKey(r.sku), colour: sareeColour(r), label: r.label || '' })
  const prints = await fingerprintsFor([...mains, ...older.map((o) => o.url)])
  const close = (a, b, ca, cb) => a !== b && !otherColour(ca, cb) && Boolean(ca || cb) && !samePhoto(prints.get(a), prints.get(b)) && lookalikePhoto(prints.get(a), prints.get(b))
  const warnings = []
  const keys = rows.map((r) => skuKey(r.sku))
  mains.forEach((u, i) => {
    if (!u) return
    const j = mains.findIndex((v, k) => k < i && v && keys[k] !== keys[i] && close(v, u, colours[k], colours[i]))
    if (j >= 0) {
      warnings.push({ row: i, sku: rows[i].sku, like: rows[j].sku, message: `${rows[i].sku}: its main photo looks very close to the main photo of ${rows[j].sku}. ${marketplace} may refuse it as the same product${marketplace === 'Flipkart' ? ', which fails its whole colour group' : ''}. Leave it out, or put a clearly different photo first.` })
      return
    }
    const old = older.find((o) => o.skuKey !== keys[i] && close(o.url, u, o.colour, colours[i]))
    if (old) warnings.push({ row: i, sku: rows[i].sku, like: old.sku, message: `${rows[i].sku}: its main photo looks very close to the main photo of ${old.sku}${old.label ? `, already made for ${old.label}` : ''}. ${marketplace} may refuse it as the same product${marketplace === 'Flipkart' ? ', which fails its whole colour group' : ''}. Leave it out, or put a clearly different photo first.` })
  })
  return warnings
}
