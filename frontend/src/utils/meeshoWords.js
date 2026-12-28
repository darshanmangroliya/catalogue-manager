// Words Meesho's QC refuses (Settings → Listing words): what its file will say instead, shown before the file is made.
// The backend does the real replacing, with the same rule (replaceWords in catalogueBuilder.service.js).
import { flattenDesigns, isDescriptionField } from './designs.js'

const str = (v) => String(v ?? '').trim()
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const wholeWord = (inner) => new RegExp(`(?<![\\p{L}\\p{N}])(${inner})(?![\\p{L}\\p{N}])`, 'giu')

/** The refused words in the names and descriptions of these designs' Meesho file: [{ word, instead, sarees }]. */
export function wordSwaps(designs, words = []) {
  const map = new Map(words.filter((w) => str(w?.word)).map((w) => [str(w.word).toLowerCase(), str(w.instead)]))
  if (!map.size) return []
  // Longer phrases first, as in the file: "navy blue" before "navy".
  const re = wholeWord([...map.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|'))
  const found = new Map()
  for (const row of flattenDesigns(designs).rows) {
    const text = [row.productName, ...Object.entries(row.extra).filter(([k]) => /^product description$/i.test(k) && isDescriptionField(k)).map(([, v]) => v)].join('\n')
    for (const word of new Set([...text.matchAll(re)].map((m) => m[1].toLowerCase()))) found.set(word, (found.get(word) || 0) + 1)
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
