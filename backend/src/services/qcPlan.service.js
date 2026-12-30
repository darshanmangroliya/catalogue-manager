import { GROUP_HEADERS, MULTI_SEPARATOR, checkRows, findWords, replaceWords, wordKey } from './catalogueBuilder.service.js'
import { isDescriptionHeader } from './templateImport.service.js'

// Works out, for each saree QC refused, why it was refused in plain words and what can honestly be done about it:
//   changes  what Fix writes by itself (a value from your own saved settings, the right spelling of a listed value,
//            a Meesho word swap, colours split into groups)
//   asks     what only the seller knows (a price, a photo, the true fabric …). mayKeep: the value in the file can be
//            right already, because sellers also correct the result file in Excel before adding it here
//   confirm  nothing to change in the file: something to sort out on the seller panel first
//   duplicate  the saree is on the account already: it is left out. It is never reworded to get past that check.
// The messages were taken from real Flipkart result files. Meesho's are matched by the same general wording.

const str = (v) => (v === null || v === undefined ? '' : String(v).trim())
const low = (v) => str(v).toLowerCase()
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** One QC cell → its separate messages, without Flipkart's "1 error(s) found" line and numbering. */
export function splitReasons(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/^\s*\d+ error\(s\) found[ \t]*\n?/i, '')
    .split(/(?:^|\n)\s*\d+\.\s+/)
    .map((s) => s.replace(/(\[errors\]:?\s*)+/gi, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

const TYPES = [
  ['duplicate', /matches an existing product|already (listed|exists?|live)|duplicate (product|catalog(ue)?|listing|sku|style)/i],
  ['group', /grouping failed|matching variant attributes/i],
  ['approval', /not approved to sell|check for approvals|brand (approval|authori[sz]ation)|not authori[sz]ed to sell/i],
  ['words', /\((warning|error)\)\s*detected|error keyword|prohibited (word|keyword)|restricted (word|keyword)|keywords? (found|detected)/i],
  ['missing', /mandatory|missing|\brequired\b|(cannot|can't|can not|should not|must not) be (blank|empty)|is (blank|empty)/i],
  ['image', /image|photo|picture|watermark|blurr?|pixel|resolution/i],
  ['price', /(price|mrp).*(greater|more|less|higher|lower|exceed|above|below)/i],
  ['value', /invalid|not (an? )?(allowed|valid|supported)|allowed values?|incorrect|exceed|at most|max(imum)?\b|too long|too short|characters?/i],
]

/** The words a message names: "next(Warning) detected in …" → ["next"], "Elegant_Accessories(Warning) …" → ["Elegant Accessories"]. */
export const wordsNamed = (message) => [...String(message || '').matchAll(/([\p{L}\p{N}_' &-]+?)\s*\((?:warning|error)\)\s*detected/giu)].map((m) => m[1].replace(/_/g, ' ').trim()).filter(Boolean)

/** The words Meesho refused in a result file that are not in Settings → Listing words yet. */
export function newRefusedWords(reasons, known = []) {
  const have = new Set(known.map((w) => wordKey(w.word)))
  return [...new Set(reasons.flatMap((r) => splitReasons(r)).flatMap(wordsNamed).map(low))].filter((w) => w.length <= 60 && !have.has(wordKey(w)))
}
export const reasonType = (message) => TYPES.find(([, re]) => re.test(message))?.[0] || 'other'

// Names a marketplace uses in its messages for one or more of the template's columns.
const FIELD_NAMES = [
  [/\bdimensions?\b/i, /^((length|breadth|height) \(cm\)|weight \(kg\))$/i],
  [/\bimages?\b|\bphotos?\b/i, /^(main image url|image 1\b.*)$/i],
  [/selling[_ ]price|meesho price/i, /^(your selling price|meesho price)/i],
  [/\bmrp\b/i, /^mrp\b/i],
  [/\bhsn\b/i, /^hsn\b/i],
  [/\btax[_ ]?code\b|\bgst\b/i, /^(tax code|gst %)/i],
]
const plain = (h) => low(h).replace(/\((inr|cm|kg|gms|day|front|₹)\)/g, '').replace(/[_\s]+/g, ' ').trim()

/** The template columns a message talks about. */
export function fieldsIn(message, columns) {
  const usable = columns.filter((c) => !['system', 'formula'].includes(c.source))
  const found = new Set()
  for (const [said, header] of FIELD_NAMES) if (said.test(message)) usable.filter((c) => header.test(c.header)).forEach((c) => found.add(c))
  // Longest names first, so "Blouse Fabric" isn't also read as "Fabric".
  let rest = message.replace(/_/g, ' ')
  for (const c of [...usable].sort((a, b) => plain(b.header).length - plain(a.header).length)) {
    const name = plain(c.header)
    if (name.length < 3) continue
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(name)}(?![\\p{L}\\p{N}])`, 'iu')
    if (re.test(rest)) { found.add(c); rest = rest.replace(new RegExp(re, 'giu'), ' ') }
  }
  return usable.filter((c) => found.has(c))
}

const partsOf = (c, v) => (c.multi ? str(v).split(MULTI_SEPARATOR).map(str).filter(Boolean) : [str(v)].filter(Boolean))

/** The value spelled as the template lists it ("cotton silk" → "Cotton Silk"), or null when it isn't in the list. */
export function listedValue(c, value) {
  if (!c.options?.length) return str(value)
  const squash = (s) => low(s).replace(/[\s_-]+/g, '')
  const out = partsOf(c, value).map((p) => c.options.find((o) => squash(o) === squash(p)))
  return out.length && out.every(Boolean) ? out.join(c.multi ? MULTI_SEPARATOR : '') : null
}

// The template as a plain list of cells: every value comes from the row itself, not from the saved settings.
export const asRowTemplate = (template) => ({
  marketplace: template.marketplace,
  sheetName: template.sheetName,
  firstDataRow: template.firstDataRow,
  lastDataRow: template.lastDataRow,
  columns: template.columns.map((col) => {
    const c = typeof col.toObject === 'function' ? col.toObject() : col
    return ['system', 'formula'].includes(c.source) ? c : { ...c, source: 'row', fixedValue: '', rowField: c.rowField === 'productName' ? 'productName' : null }
  }),
})

const headerOf = (template, field) => template.columns.find((c) => c.rowField === field)?.header
const isGroup = (h) => GROUP_HEADERS.includes(low(h))

/** { header: value } → the row shape the file builder takes. `template` is the real one (with its row fields). */
export function toRow(template, values) {
  const extra = Object.fromEntries(Object.entries(values).filter(([h]) => !isGroup(h)))
  const at = (field) => str(values[headerOf(template, field)])
  return {
    sku: at('sku'),
    productName: at('productName'),
    price: Number(at('price')),
    mrp: Number(at('mrp')),
    images: Array.from({ length: 8 }, (_, i) => at(`image${i + 1}`)).filter(Boolean),
    extra,
    group: str(Object.entries(values).find(([h]) => isGroup(h))?.[1]),
  }
}

/** What is still wrong with one saree's values: [{ header, message }]. */
export function problemsWith(template, values, words = {}) {
  const priceHeader = headerOf(template, 'price')
  return checkRows(asRowTemplate(template), { wordRules: words.rules, meeshoWords: words.meesho || [] }, [toRow(template, values)])
    .map((p) => ({ header: p.field === 'price' ? priceHeader : p.field, message: p.message.replace(/ \(fill it in this saree\)/, '') }))
}

// The listing text sometimes says one thing and the columns another ("Fabric: Cotton" with Fabric "Cotton Silk").
// That isn't what QC refused, but buyers return sarees over it, so it is pointed out. Nothing is changed.
const FACTS = [['Fabric', /^(saree |sari )?fabric$/i], ['Border', /^border( details)?$/i], ['Pattern', /^pattern$/i], ['Type', /^(type|saree type)$/i]]
export function contradictions(columns, values) {
  const text = str(Object.entries(values).find(([h]) => isDescriptionHeader(h))?.[1])
  const out = []
  for (const [label, re] of FACTS) {
    const said = new RegExp(`(?:^|[.\\n|;]\\s*)${label}\\s*:\\s*([^.\\n|;]+)`, 'i').exec(text)?.[1]?.trim()
    const c = columns.find((x) => re.test(x.header) && str(values[x.header]))
    if (!said || !c) continue
    const cell = str(values[c.header]).split(MULTI_SEPARATOR).map(low)
    const parts = said.split(/,|\band\b|&/i).map(low).filter(Boolean)
    // Cotton isn't Cotton Silk, but "Woven Design" and "Zari Woven" agree: only the fabric must be named exactly.
    const tokens = new Set(cell.flatMap((v) => v.split(/\s+/)))
    const agree = parts.some((p) => cell.includes(p) || (label !== 'Fabric' && p.split(/\s+/).some((w) => tokens.has(w))))
    if (!agree) out.push(`The description says “${label}: ${said}”, but ${c.header} is “${str(values[c.header]).split(MULTI_SEPARATOR).join(', ')}”.`)
  }
  return out
}

/**
 * The plan for one refused saree.
 * values: { header: value } as in the refused file. configured: Map(header → value) of the account's and template's
 * saved settings. words: { meesho, rules }. heldBy: SKUs of the same colour group that have a real error.
 */
export function planRow({ template, values, reason, configured = new Map(), words = {}, heldBy = [] }) {
  const { marketplace } = template
  const columns = template.columns.filter((c) => !['system', 'formula'].includes(c.source))
  const messages = splitReasons(reason)
  const now = { ...values }
  const issues = []
  const changes = []
  const asks = []
  let live = null
  let confirm = null

  const change = (header, to, why) => {
    if (str(now[header]) === str(to)) return
    const before = changes.find((x) => x.header === header)
    if (before) Object.assign(before, { to, why })
    else changes.push({ header, from: str(values[header]), to, why })
    now[header] = to
  }
  const ask = (c, why, extra = {}) => {
    if (!c || asks.some((a) => a.header === c.header)) return
    asks.push({ header: c.header, value: str(now[c.header]), options: c.options || [], multi: Boolean(c.multi), maxLength: c.maxLength || null, maxValues: c.maxValues || null, why, mustChange: false, mayKeep: false, mayKeepWord: false, image: /^image/.test(c.rowField || ''), long: isDescriptionHeader(c.header), ...extra })
  }
  const add = (type, title, text, help) => issues.push({ type, title, text, help })
  const saved = (c) => {
    const v = str(configured.get(c.header))
    return v && listedValue(c, v)
  }

  if (!messages.length) {
    const held = heldBy.length > 0
    add('none', held ? 'Held back by another colour of the same design' : `${marketplace} gave no error for this saree`, '',
      held ? `Nothing is wrong with this saree itself. ${heldBy.join(', ')} in the same colour group was refused, and the group was refused with it. Fix sends it again.`
        : 'Nothing to correct. Fix sends it again as it is.')
  }

  for (const text of messages) {
    const type = reasonType(text)
    const fields = fieldsIn(text, columns)
    if (type === 'duplicate') {
      live = {
        sku: /\bSKU:\s*(.+?)(?=\s*(?:,\s*FSN:|Listing duplicate|$))/i.exec(text)?.[1]?.trim() || null,
        fsn: /\bFSN:\s*([A-Z0-9]{10,20})/i.exec(text)?.[1]?.toUpperCase() || null,
      }
      add(type, live.sku ? `Already listed on this account as ${live.sku}` : 'Already listed on this account', text,
        `${marketplace} allows one listing per product, so a second one is refused. A new description, photo or SKU doesn't make it a new product. Change the live listing instead.`)
    } else if (type === 'group') {
      add(type, 'Two sarees of one colour share a Group ID', text, 'A Group ID may hold each colour once. Fix puts the repeated colours into groups of their own.')
    } else if (type === 'approval') {
      const brand = columns.find((c) => /^brand( name)?$/i.test(c.header))
      const mine = brand && saved(brand)
      add(type, `This account can't sell ${brand && str(now[brand.header]) ? `the brand “${str(now[brand.header])}”` : 'this brand or category'} yet`, text,
        mine && low(mine) !== low(now[brand.header])
          ? `Fix uses “${mine}”, the brand saved for this account.`
          : `No change in the file helps. Apply for the brand on the seller panel first, then send this saree again.`)
      if (mine && low(mine) !== low(now[brand.header])) change(brand.header, mine, 'the brand saved for this account')
      else confirm = `${marketplace} has approved the brand for this account now`
    } else if (type === 'words') {
      const said = wordsNamed(text)
      // "Aqua(Warning) … You can keep warning keywords except for brands / prohibited listings"
      const warning = said.length > 0 && !/\(error\)\s*detected/i.test(text) && /can keep warning keywords/i.test(text)
      const targets = (fields.length ? fields : columns).filter((c) => isDescriptionHeader(c.header) || c.rowField === 'productName')
      let swapped = false
      for (const c of targets) {
        const to = marketplace === 'Meesho' ? replaceWords(str(now[c.header]), words.meesho || []) : str(now[c.header])
        if (to !== str(now[c.header])) { change(c.header, to, 'words replaced from Settings → Listing words'); swapped = true }
        const left = findWords(now[c.header], said)
        if (left.length) ask(c, `Take out “${left.join('”, “')}”`, { mustChange: true, avoid: left, mayKeep: warning, mayKeepWord: warning })
      }
      if (!swapped && !asks.length) targets.forEach((c) => ask(c, 'Take out the word it names', { mustChange: true, mayKeep: true }))
      add(type, warning ? `${marketplace} gives a warning for the word “${said.join('”, “')}”` : said.length ? `${marketplace} doesn't allow “${said.join('”, “')}”` : `${marketplace} doesn't allow a word in the text`, text, !asks.length ? 'Fix replaces the word.' : warning ? `It is a warning, not an error. The sure way is another true word, such as a different name for the colour. ${marketplace} lets you keep the word if it isn't a brand or a prohibited item, but may show the warning again.` : 'Rewrite the text without the word.')
    } else if (type === 'missing') {
      const empty = fields.filter((c) => !str(now[c.header]))
      const need = empty.length ? empty : fields
      for (const c of need) {
        if (!str(now[c.header]) && saved(c)) change(c.header, saved(c), 'from your saved settings')
        else ask(c, 'Compulsory', { mustChange: true, mayKeep: Boolean(str(now[c.header])) })
      }
      add(type, need.length ? `${need.map((c) => c.header).join(', ')} ${need.length === 1 ? 'is' : 'are'} missing` : 'A compulsory detail is missing', text, 'Every compulsory detail needs a value.')
    } else if (type === 'image') {
      const targets = columns.filter((c) => /^image/.test(c.rowField || '') && (str(now[c.header]) || c.rowField === 'image1'))
      const named = targets.filter((c) => fields.includes(c))
      for (const c of (named.length ? named : targets).slice(0, 1)) ask(c, 'Add a photo that meets the rule', { mustChange: true, mayKeep: Boolean(str(now[c.header])) })
      add(type, 'The photo was refused', text, 'Upload a clean photo: no watermark, text or logo, sharp, and large enough.')
    } else if (type === 'price') {
      for (const f of ['price', 'mrp']) ask(columns.find((c) => c.rowField === f), 'Check the amount')
      add(type, 'The price or MRP was refused', text, 'The selling price must not be above the MRP.')
      confirm = null
    } else if (type === 'value' && fields.length) {
      for (const c of fields) {
        const right = listedValue(c, now[c.header])
        if (right && right !== str(now[c.header])) change(c.header, right, 'spelled as the template lists it')
        else ask(c, c.options?.length ? 'Pick a value from the list' : 'Correct this value', { mustChange: true, mayKeep: Boolean(right) })
      }
      add(type, `${fields.map((c) => c.header).join(', ')} ${fields.length === 1 ? "isn't" : "aren't"} accepted`, text, 'Give the true value in the form the template accepts.')
    } else {
      add('other', `${marketplace} refused it for the reason below`, text, 'The app doesn\'t know this reason yet. Correct the detail it names, or sort it out on the seller panel, then send it again.')
      confirm = 'I sorted this out on the seller panel: send it again as it is'
    }
  }

  if (!live) {
    // Anything else that would be refused next time (an empty compulsory field, a value the current list doesn't have).
    for (const p of problemsWith(template, now, words)) {
      const c = columns.find((x) => x.header === p.header)
      if (!c || asks.some((a) => a.header === c.header)) continue
      const right = str(now[c.header]) ? listedValue(c, now[c.header]) : saved(c)
      if (right && right !== str(now[c.header])) change(c.header, right, str(now[c.header]) ? 'spelled as the template lists it' : 'from your saved settings')
      else ask(c, p.message, { mustChange: true })
    }
  }

  const kind = live ? 'duplicate' : asks.length ? 'ask' : confirm ? 'confirm' : 'ready'
  return { kind, issues, changes: live ? [] : changes, asks: live ? [] : asks, confirm: live ? null : confirm, live, notes: contradictions(columns, values), values: now }
}
