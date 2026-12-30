// Blocked words: finds risky words in a listing's text and offers safe ones instead. Plain rules, no AI and no
// network. The website uses it while you type; the backend uses the same code before it makes an Excel file.
//
// A rule: { word, marketplace, category, severity, classification, reason, alternatives, language, matchType,
//   variants, exceptions, unlessField, unlessValue, source, sourceUrl, verification, isActive }

export const MARKETPLACES = ['Meesho', 'Flipkart']
// Only "critical" stops the Excel file.
export const SEVERITIES = ['critical', 'high', 'medium', 'low']
export const CLASSIFICATIONS = {
  official: 'Officially prohibited',
  restricted: 'Restricted',
  high_risk: 'High-risk',
  seo: 'SEO improvement',
}
export const VERIFICATIONS = { verified: 'Verified', unverified: 'Not verified' }
export const MATCH_TYPES = { word: 'Whole word or phrase', part: 'Also inside other words' }
export const LANGUAGES = { en: 'English', hi: 'Hindi', hinglish: 'Hindi in English letters' }

const str = (v) => (v === null || v === undefined ? '' : String(v).trim())
const low = (v) => str(v).toLowerCase()
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
const START = '(?<![\\p{L}\\p{M}\\p{N}])'
const END = '(?![\\p{L}\\p{M}\\p{N}])'
// "first copy", "first-copy", "First  Copy" and "firstcopy" are one phrase.
const GAP = '[\\s\\-\\u2010-\\u2015_.]*'

const tokensOf = (word) => str(word).normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}'’]+|[^\s\-‐-―_.\p{L}\p{M}\p{N}'’]/gu) || []

/** One spelling for comparing rules: "First-Copy" and "first  copy" are the same rule. */
export const ruleKey = (word) => tokensOf(word).join(' ')

function patternOf(word, { plural = true } = {}) {
  const tokens = tokensOf(word)
  if (!tokens.length) return ''
  const last = tokens[tokens.length - 1]
  // "replica" also finds "replicas" and "replica's". Only words like "box" take "es", so "cod" doesn't find "codes".
  const ending = plural && /^[a-z]{3,}$/.test(last) && !last.endsWith('s') ? `(?:${/(?:[xzo]|ch|sh)$/.test(last) ? 'e?s' : 's'}|['’]s)?` : ''
  return tokens.map(escapeRe).join(GAP) + ending
}
const regexOf = (words, flags, { whole = true, plural = true } = {}) => {
  const patterns = [...new Set(words.map((w) => patternOf(w, { plural })).filter(Boolean))].sort((a, b) => b.length - a.length)
  if (!patterns.length) return null
  return new RegExp(whole ? `${START}(?:${patterns.join('|')})${END}` : `(?:${patterns.join('|')})`, flags)
}

// Contact details, links and price cuts can't be listed word by word. They are always checked.
const CONTACT = { classification: 'high_risk', verification: 'unverified', source: '', sourceUrl: '', severity: 'critical' }
const TEMPLATE = 'Flipkart’s own saree template, help text of the Description column'
const FLIPKART_TEXT = { classification: 'official', verification: 'verified', source: TEMPLATE, sourceUrl: '', severity: 'critical' }
const PATTERNS = [
  { id: 'email', re: /\b[\w.+-]+@[\w-]+\.[\w.]+\b/giu, what: 'an email address', ...CONTACT },
  { id: 'link', re: /(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|in|net|org|shop|store)\b/giu, what: 'a web link', ...CONTACT, Flipkart: FLIPKART_TEXT },
  { id: 'phone', re: /(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/giu, what: 'a phone number', ...CONTACT },
  { id: 'contact', re: /\b(?:whats\s?app|call\s+(?:me|us|now)|contact\s+(?:me|us))\b/giu, what: 'a request to contact you', ...CONTACT },
  { id: 'percent-off', re: /\b(?:flat\s+|up\s?to\s+)?\d{1,2}\s*(?:%|percent)\s*(?:off|discount)\b/giu, what: 'a price offer', ...CONTACT, severity: 'high', Flipkart: FLIPKART_TEXT },
].map(({ re, what, id, Flipkart, Meesho, ...rest }) => ({ id, re, what, by: { Flipkart: { ...rest, ...Flipkart }, Meesho: { ...rest, ...Meesho } } }))

/**
 * Rules made ready for one marketplace and one saree category.
 * avoid: more words a suggestion must never contain (the words Meesho refuses and the app replaces).
 */
export function compileRules(rules, { marketplace, category = '', avoid = [] } = {}) {
  const mine = (rules || []).filter((r) => r.isActive !== false && r.marketplace === marketplace && str(r.word) && (!str(r.category) || low(r.category) === low(category)))
  const compiled = mine.map((rule) => {
    const whole = rule.matchType !== 'part'
    const words = [rule.word, ...(rule.variants || [])]
    return { rule, whole, words, re: regexOf(words, 'giu', { whole }), except: regexOf(rule.exceptions || [], 'giu', { plural: false }) }
  }).filter((c) => c.re)
  const quick = compiled.length ? new RegExp([regexOf(compiled.filter((c) => c.whole).flatMap((c) => c.words), 'iu'), regexOf(compiled.filter((c) => !c.whole).flatMap((c) => c.words), 'iu', { whole: false })].filter(Boolean).map((r) => r.source).join('|'), 'iu') : null
  return { marketplace, compiled, quick, avoid: regexOf(avoid, 'iu', { plural: false }), seen: new Map(), safe: new Map() }
}

const isException = (text, except, start, end) => Boolean(except) && [...text.matchAll(except)].some((m) => m.index <= start && m.index + m[0].length >= end)

/** The suggestions of a rule that are not risky words themselves. */
export function safeAlternatives(rules, rule) {
  const id = rule.id || `${rule.word}`
  if (!rules.safe.has(id)) {
    rules.safe.set(id, (rule.alternatives || []).map(str).filter((a, i, all) => a && all.indexOf(a) === i
      && !rules.avoid?.test(a) && !rules.compiled.some((c) => [...a.matchAll(c.re)].some((m) => !isException(a, c.except, m.index, m.index + m[0].length)))))
  }
  return rules.safe.get(id)
}

// Every hit in one text, before looking at the saree's own details. The same text is on every colour, so it is kept.
function hitsIn(rules, text) {
  if (rules.seen.has(text)) return rules.seen.get(text)
  const hits = []
  if (rules.quick?.test(text)) {
    for (const c of rules.compiled) {
      for (const m of text.matchAll(c.re)) {
        const end = m.index + m[0].length
        if (!isException(text, c.except, m.index, end)) hits.push({ start: m.index, end, found: m[0], rule: c.rule, part: !c.whole })
      }
    }
  }
  for (const p of PATTERNS) {
    for (const m of text.matchAll(p.re)) {
      hits.push({ start: m.index, end: m.index + m[0].length, found: m[0], part: true, rule: { id: `builtin:${p.id}`, what: p.what, alternatives: [], ...p.by[rules.marketplace], reason: `${rules.marketplace} does not allow ${p.id === 'percent-off' ? 'offers and promotion text' : 'contact details or links'} in listings.` } })
    }
  }
  // Where two rules hit the same words, the more serious one is shown, then the longer one.
  hits.sort((a, b) => SEVERITIES.indexOf(a.rule.severity) - SEVERITIES.indexOf(b.rule.severity) || (b.end - b.start) - (a.end - a.start))
  const kept = []
  for (const h of hits) if (!kept.some((k) => h.start < k.end && k.start < h.end)) kept.push(h)
  kept.sort((a, b) => a.start - b.start)
  if (rules.seen.size > 5000) rules.seen.clear()
  rules.seen.set(text, kept)
  return kept
}

// "Handloom" is fine when Loom Type says Handloom: the rule names the detail and the values that make it true.
function isTrue(rule, details) {
  const fields = str(rule.unlessField).split(',').map(low).filter(Boolean)
  const wanted = str(rule.unlessValue).split(',').map(low).filter(Boolean)
  if (!fields.length || !wanted.length) return false
  return Object.entries(details || {}).some(([h, v]) => fields.includes(low(h)) && str(v).split('::').some((x) => wanted.includes(low(x))))
}

// What the saree's own details say instead: "pure silk" on an Art Silk saree becomes "Art Silk".
function fromDetails(rules, rule, details) {
  const fields = str(rule.unlessField).split(',').map(low).filter(Boolean)
  const value = str(Object.entries(details || {}).find(([h, v]) => fields.includes(low(h)) && str(v))?.[1]).split('::')[0].trim()
  return value && safeAlternatives(rules, { id: `${rule.id || rule.word}|${value}`, alternatives: [value] })
}

// The sentence around a hit, cut to a readable length.
function around(text, start, end) {
  // lastIndexOf counts a negative place as 0, so nothing is looked up before the first letter.
  const afterLast = (x) => { const i = start > 0 ? text.lastIndexOf(x, start - 1) : -1; return i < 0 ? 0 : i + x.length }
  const from = Math.max(afterLast('. '), afterLast('\n'), afterLast('::'), start - 90)
  const s = Math.min(from, start)
  const stops = ['. ', '\n', '::'].map((x) => text.indexOf(x, end)).filter((i) => i >= 0)
  const e = Math.min(...stops.map((i) => i + (text[i] === '.' ? 1 : 0)), end + 90, text.length)
  return { before: `${s > 0 && s === start - 90 ? '…' : ''}${text.slice(s, start)}`, match: text.slice(start, end), after: `${text.slice(end, e)}${e === end + 90 && e < text.length ? '…' : ''}` }
}

/**
 * The risky words in one text: [{ ruleId, word, found, start, end, part, sentence, severity, classification, reason,
 * source, sourceUrl, verification, alternatives, what }]. details: the saree's own { field: value }.
 */
export function findIssues(text, rules, details = {}) {
  const t = String(text ?? '')
  if (!t.trim() || !rules) return []
  return hitsIn(rules, t).filter((h) => !isTrue(h.rule, details)).map(({ start, end, found, rule, part }) => ({
    ruleId: String(rule.id || rule.word),
    word: rule.word || found,
    what: rule.what || '',
    found, start, end, part,
    sentence: around(t, start, end),
    marketplace: rules.marketplace,
    severity: rule.severity,
    classification: rule.classification,
    reason: rule.reason || '',
    source: rule.source || '',
    sourceUrl: rule.sourceUrl || '',
    verification: rule.verification || 'unverified',
    alternatives: [...new Set([...(fromDetails(rules, rule, details) || []), ...safeAlternatives(rules, rule)])].slice(0, 5),
  }))
}

export const isCritical = (issue) => issue.severity === 'critical'

/** The same word in the same field of several sarees, as one issue with the rows it is in. */
export function groupIssues(issues) {
  const by = new Map()
  for (const { row, ...x } of issues) {
    const key = [x.marketplace, x.ruleId, x.field, low(x.found)].join('|')
    if (!by.has(key)) by.set(key, { ...x, key, rows: [] })
    if (!by.get(key).rows.includes(row)) by.get(key).rows.push(row)
  }
  return [...by.values()].sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || a.rows[0] - b.rows[0])
}

const sameCase = (found, to) => {
  if (!to) return to
  if (found.length > 1 && found === found.toUpperCase() && found !== found.toLowerCase()) return to.toUpperCase()
  const first = found.match(/\p{L}/u)?.[0]
  return first && first !== first.toLowerCase() ? to.charAt(0).toUpperCase() + to.slice(1) : first ? to.charAt(0).toLowerCase() + to.slice(1) : to
}

/** Replaces a found word everywhere in a text, keeping capitals. An empty `to` takes it out and tidies the gap. */
export function replaceFound(text, found, to = '', part = false) {
  const t = String(text ?? '')
  if (!str(found)) return t
  const re = new RegExp(part ? escapeRe(found) : `${START}${escapeRe(found)}${END}`, 'giu')
  const out = t.replace(re, (m) => sameCase(m, str(to)))
  if (out === t || str(to)) return out
  return out
    .replace(/[^\S\n]{2,}/g, ' ')
    .replace(/[^\S\n]+([.,;:!?])/g, '$1')
    .replace(/([,;])(?=[.!?;,])/g, '')
    .replace(/(^|\n)[^\S\n]*[,;.]+[^\S\n]*/g, '$1').replace(/(^|\n)[^\S\n]+/g, '$1')
    .split('::').map((x) => x.trim()).filter(Boolean).join('::')
    .trim()
}

// Codes, links, addresses, numbers and account details. Dropdown columns are left out too: their values are the
// marketplace's own ("Navy Blue" in Meesho's Color list).
const NOT_TEXT = /\b(sku|id|fsn|url|link|ean|upc|hsn|code|pincode|address|manufacturer|packer|importer|country|provider|price|mrp|stock|inventory|weight|length|breadth|height|unit|status|sla|fee|gst|cess|quantity)\b|^(brand|brand name|image\b.*)$/i
/** Whether a template column is text that buyers read, so its words are checked. */
export const isListingText = (c) => ['row', 'category', 'fixed'].includes(c.source) && !c.options?.length && !['integer', 'decimal'].includes(c.kind)
  && (c.rowField ? c.rowField === 'productName' : !NOT_TEXT.test(c.header))
