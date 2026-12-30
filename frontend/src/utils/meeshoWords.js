// Words Meesho's QC refuses (Settings → Listing words): what its file will say instead, shown before the file is made.
// The backend does the real replacing, with the same rule (replaceWords in catalogueBuilder.service.js).
import { colourText, flattenDesigns, isDescriptionField } from './designs.js'
import { valueReader } from './flipkartAudit.js'
import { sareeColourName } from './sareeSwatch.js'

const str = (v) => String(v ?? '').trim()
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Meesho writes a phrase as "Elegant_Accessories": a space, a hyphen and an underscore between words count as the same.
const wordKey = (w) => str(w).toLowerCase().replace(/(?<=[\p{L}\p{N}])[\s_-]+(?=[\p{L}\p{N}])/gu, ' ')
const phraseRe = (w) => wordKey(w).split(' ').map(escapeRe).join('[\\s_-]+')
const wholeWord = (inner) => new RegExp(`(?<![\\p{L}\\p{N}])(${inner})(?![\\p{L}\\p{N}])`, 'giu')

/** The refused words in the names and descriptions of these designs' Meesho file: [{ word, instead, sarees }]. */
export function wordSwaps(designs, words = []) {
  const map = new Map(words.filter((w) => str(w?.word)).map((w) => [wordKey(w.word), str(w.instead)]))
  if (!map.size) return []
  // Longer phrases first, as in the file: "navy blue" before "navy".
  const re = wholeWord([...map.keys()].sort((a, b) => b.length - a.length).map(phraseRe).join('|'))
  const found = new Map()
  for (const row of flattenDesigns(designs).rows) {
    const text = [row.productName, ...Object.entries(row.extra).filter(([k]) => /^product description$/i.test(k) && isDescriptionField(k)).map(([, v]) => v)].join('\n')
    for (const word of new Set([...text.matchAll(re)].map((m) => wordKey(m[1])))) found.set(word, (found.get(word) || 0) + 1)
  }
  return [...found].map(([word, sarees]) => ({ word, instead: map.get(word), sarees }))
}

// Entries of Meesho's brand list that only describe a saree ("Georgette Saree", "Woven Saree").
// Maroon is replaced by the default Listing words.
const PLAIN = new Set('maroon saree sarees sari silk cotton georgette mulmul woven printed soft zari ethnic royal traditional jaipuri banarasi khadi dori assam the of just'.split(' '))
const BRAND_CHECKS = new WeakMap()

/** The brands of the template's own brand list that a text names. */
export function brandsNamed(text, brands = []) {
  if (!BRAND_CHECKS.has(brands)) {
    const names = brands.map(str).filter((b) => b.length > 2 && !b.toLowerCase().split(/\s+/).every((w) => PLAIN.has(w)))
    BRAND_CHECKS.set(brands, names.length ? wholeWord(names.sort((a, b) => b.length - a.length).map(escapeRe).join('|')) : null)
  }
  const re = BRAND_CHECKS.get(brands)
  return re ? [...new Set([...str(text).matchAll(re)].map((m) => m[1].toLowerCase()))] : []
}

const sameCase = (found, to) => (found === found.toUpperCase() && found !== found.toLowerCase() ? to.toUpperCase() : /^\p{Lu}/u.test(found) ? to.charAt(0).toUpperCase() + to.slice(1) : to)

/** The text as Meesho's file gets it: every refused word replaced (the backend's replaceWords). */
export function replaceWords(text, words = []) {
  const map = new Map(words.filter((w) => str(w?.word)).map((w) => [wordKey(w.word), str(w.instead)]))
  if (!text || !map.size) return text
  const re = wholeWord([...map.keys()].sort((a, b) => b.length - a.length).map(phraseRe).join('|'))
  const once = (t) => {
    const out = t.replace(re, (found) => sameCase(found, map.get(wordKey(found))))
    return out !== t && [...map.values()].includes('') ? out.replace(/ {2,}/g, ' ').replace(/ +([.,;!?])/g, '$1').trim() : out
  }
  const first = once(String(text))
  let now = first
  for (let i = 0; i < 5; i++) {
    const next = once(now)
    if (next === now) return now
    now = next
  }
  return first
}

/**
 * The title and description every colour gets in the files, whoever wrote them:
 * [{ colour, texts: [{ marketplaces, title, description }] }]. Flipkart writes its own title (null).
 */
export function finalTexts({ design, used, category, words }) {
  return design.colours.map((colour, i) => {
    const { productName, extra } = colourText(design, i)
    const texts = []
    for (const m of ['Meesho', 'Flipkart']) {
      const template = used[m]
      if (!template) continue
      const column = template.columns.find((c) => isDescriptionField(c.header) && !c.hidden)
      const fix = (t) => (m === 'Meesho' ? replaceWords(str(t), words) : str(t))
      const description = column ? fix(valueReader({ template, category, design: { extra }, colour, platform: m })(column.header)) : null
      const title = template.columns.some((c) => c.rowField === 'productName') ? fix(productName) : null
      const same = texts.find((t) => title === null && t.description === description)
      if (same) same.marketplaces.push(m)
      else texts.push({ marketplaces: [m], title, description })
    }
    return { colour: sareeColourName(colour.extra), texts }
  })
}
