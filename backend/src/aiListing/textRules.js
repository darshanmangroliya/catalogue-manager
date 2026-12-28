// Checks on the text, whoever wrote it. The AI is told these rules too, but a rule that matters is checked here:
// claims the seller has not confirmed, words the marketplaces refuse, and promises.
import { findWords, replaceWords } from '../services/catalogueBuilder.service.js'
import { ALWAYS_CONFIRM, COLOUR_TEXT, SELLER_ATTRIBUTES, TEXT } from './schemas.js'

// Words that state a material, a technique or an origin. Allowed only when a confirmed detail says the same.
const CLAIMS = [
  'silk', 'cotton', 'georgette', 'chiffon', 'crepe', 'satin', 'organza', 'linen', 'khadi', 'velvet', 'tissue', 'net', 'jacquard', 'chanderi', 'viscose', 'rayon', 'polyester', 'tussar', 'modal', 'mulmul', 'brocade', 'lycra', 'artsilk', 'cottonsilk', 'silkblend', 'cottonblend',
  'zari', 'embroidery', 'embroidered', 'handwork', 'hand work', 'handmade', 'handcrafted', 'hand embroidered', 'handloom', 'handwoven', 'hand woven', 'hand painted', 'hand block', 'block print', 'woven', 'sequin', 'sequins', 'sequinned', 'stone work', 'mirror work', 'gota patti', 'zardozi', 'chikankari', 'bandhani', 'kalamkari', 'ajrakh', 'ikat',
  'kanjivaram', 'kanjeevaram', 'kanchipuram', 'banarasi', 'paithani', 'patola', 'jamdani', 'maheshwari', 'pochampally',
  'resham', 'reshmi', 'pattu', 'suti', 'sooti', 'jari', 'kasab', 'kadhai', 'kadhaai', 'asli', 'shuddh',
  'pure', 'authentic', 'original', 'lightweight', 'washable', 'wrinkle free', 'fade resistant', 'skin friendly', 'breathable',
]
// Local words for the same claims: allowed when the English one is confirmed.
const SAME_AS = { resham: 'silk', reshmi: 'silk', pattu: 'silk', suti: 'cotton', sooti: 'cotton', jari: 'zari', kasab: 'zari', kadhai: 'embroidery', kadhaai: 'embroidery', asli: 'original', shuddh: 'pure' }
const PROMISES = /\b(best ?sell(?:er|ing)|top ?sell(?:er|ing)|no\.? ?1|number one|guarantee[ds]?|100 ?%|cheapest|lowest price|free (?:gift|shipping|delivery)|discount|limited (?:stock|offer))\b/i

// "Art silk" is not silk: these phrases are claims of their own, so confirming one never allows the plain word.
const PHRASES = [['art silk', 'artsilk'], ['cotton silk', 'cottonsilk'], ['silk blend', 'silkblend'], ['cotton blend', 'cottonblend']]
const joined = (text) => PHRASES.reduce((t, [a, b]) => t.replace(new RegExp(`\\b${a.replace(' ', '[ -]')}\\b`, 'gi'), b), String(text || ''))
const shown = (word) => PHRASES.find(([, b]) => b === word)?.[0] || word

const words = (v) => (Array.isArray(v) ? v.join(' \n ') : String(v || ''))

// "No zari" or "not pure silk" must not allow the word it rules out.
const withoutNegations = (t) => String(t || '').replace(/\b(?:no|not|non|without)\b[^,.;\n]*/gi, ' ')

/** The confirmed details as one text: what the listing may state as fact. */
export function confirmedText(attributes = {}) {
  return Object.values(attributes).filter((a) => a?.confirmed).map((a) => withoutNegations(a.value)).join(' \n ')
}

/** Claim words in a text that no confirmed detail contains, e.g. ["silk"]. */
export function unconfirmedClaims(text, attributes) {
  const known = findWords(joined(confirmedText(attributes)), CLAIMS)
  return findWords(joined(text), CLAIMS).filter((w) => !known.includes(w) && !known.includes(SAME_AS[w])).map(shown)
}

const wordsOf = (t) => String(t).toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) || []

/**
 * The analysis as the page's details: { key: { value, confirmed, source } }. A detail starts confirmed when it is
 * plainly visible, or when the seller's own description says it. The AI's word for the latter is not enough: the
 * description must share a word with it. A material or technique the description doesn't name is never confirmed.
 */
export function detailsFrom(seen, notes) {
  const said = { notes: { value: notes, confirmed: true } }
  const noteWords = new Set(wordsOf(notes))
  const out = {}
  for (const [k, { value, clear, fromSeller }] of Object.entries(seen)) {
    const own = k in SELLER_ATTRIBUTES
    if (own && (!value || !notes)) continue
    const proven = Boolean(value) && !unconfirmedClaims(value, said).length
    const source = proven && fromSeller && wordsOf(value).some((w) => noteWords.has(w)) ? 'notes'
      : proven && clear && !own && !ALWAYS_CONFIRM.includes(k) ? 'photo' : 'check'
    out[k] = { value, confirmed: source !== 'check', source }
  }
  return out
}

/**
 * Tidies what the AI just wrote: Meesho text gets the seller's own replacements for refused words (the same list
 * the Meesho file uses), and keywords or highlights with an unconfirmed claim or a blocked word are dropped.
 */
export function cleanGenerated(sections, { attributes, meeshoWords, blockedWords }) {
  const bad = (t) => unconfirmedClaims(t, attributes).length || findWords(t, blockedWords).length || PROMISES.test(t)
  const out = {}
  const { colours, ...texts } = sections
  if (colours) out.colours = colours.map((c) => ({ ...c, keywords: c.keywords.filter((t) => !bad(t)), productName: replaceWords(c.productName, meeshoWords), line: replaceWords(c.line, meeshoWords) }))
  for (const [s, fields] of Object.entries(texts)) {
    out[s] = {}
    for (const [k, v] of Object.entries(fields)) {
      const fix = (t) => (s === 'meesho' ? replaceWords(t, meeshoWords) : t)
      if (!Array.isArray(v)) out[s][k] = fix(v)
      // The "please confirm" list and the tips talk about unconfirmed things on purpose.
      else if (s === 'tips' || k === 'confirm') out[s][k] = v
      else out[s][k] = [...new Set(v.map(fix))].filter((t) => !bad(t))
    }
  }
  return out
}

/** Words of 4 or more letters that a title has twice. */
const repeatedWords = (t) => [...new Set((String(t || '').toLowerCase().match(/\p{L}{4,}/gu) || []).filter((w, i, all) => w !== 'with' && all.indexOf(w) !== i))]

/** Warnings for the page: [{ path: "meesho.description", message }]. Nothing is blocked; the seller decides. */
export function checkContent(content = {}, { attributes, meeshoWords, blockedWords }) {
  const out = []
  const quote = (list) => list.map((w) => `“${w}”`).join(', ')
  const check = (path, t, forMeesho) => {
    if (!t) return
    const add = (message) => out.push({ path, message })
    const claims = unconfirmedClaims(t, attributes)
    if (claims.length) add(`Says ${quote(claims)}, which is not in your confirmed details. Confirm it above or remove it.`)
    const blocked = findWords(t, blockedWords)
    if (blocked.length) add(`${quote(blocked)} is on your list of words never allowed in a listing.`)
    if (forMeesho) {
      const refused = findWords(t, meeshoWords.map((w) => w.word))
      if (refused.length) add(`Meesho refuses ${quote(refused)}. The Meesho file replaces it, but better wording reads more naturally.`)
    }
    if (PROMISES.test(t)) add(`“${PROMISES.exec(t)[0]}” is a promise or an offer. Marketplaces don't allow it.`)
  }
  const checkTitle = (path, t) => {
    const twice = repeatedWords(t)
    if (twice.length) out.push({ path, message: `Uses ${quote(twice)} twice. Say it once and use the space for another word buyers search.` })
  }
  for (const k of Object.keys(TEXT.titles)) checkTitle(`titles.${k}`, content.titles?.[k])
  checkTitle('flipkart.title', content.flipkart?.title)
  checkTitle('meesho.productName', content.meesho?.productName)
  for (const c of content.colours || []) checkTitle(`colours.${c.name}.productName`, c.productName)
  for (const [s, fields] of Object.entries(TEXT)) {
    if (s === 'tips') continue
    for (const k of Object.keys(fields)) if (k !== 'confirm') check(`${s}.${k}`, words(content[s]?.[k]), s === 'meesho')
  }
  for (const c of content.colours || []) for (const k of Object.keys(COLOUR_TEXT)) check(`colours.${c.name}.${k}`, words(c[k]), ['productName', 'line'].includes(k))
  const same = (a, b) => a && b && a.trim().toLowerCase() === b.trim().toLowerCase()
  if (same(content.flipkart?.title, content.meesho?.productName)) out.push({ path: 'meesho.productName', message: 'Same as the Flipkart title. Use different wording on each marketplace.' })
  if (same(content.flipkart?.description, content.meesho?.description)) out.push({ path: 'meesho.description', message: 'Same as the Flipkart description. Use different wording on each marketplace.' })
  return out
}
