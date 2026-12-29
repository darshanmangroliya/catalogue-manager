// Blocked words on New Catalogue: checks the typed text with the same rules as the backend, and changes the right
// box when a suggestion is used.
import { SEVERITIES, findIssues, groupIssues, isCritical, isListingText, replaceFound } from '../../../shared/wordCheck.js'
import { flattenDesigns, isColourField, isDescriptionField, isListingTextField, ownText } from './designs.js'
import { PLATFORMS, platformRows } from './platforms.js'

const str = (v) => String(v ?? '').trim()

/**
 * The risky words typed in each design, while typing: { [design index]: [issue] }. A word both marketplaces mind in
 * the same box is one issue with both names in `marketplaces`. rules: { Meesho, Flipkart } from compileRules.
 */
export function liveIssues(designs, { used, category, rules }) {
  const { place } = flattenDesigns(designs)
  const all = []
  for (const m of PLATFORMS) {
    const template = used[m]
    if (!template || !rules[m]) continue
    const saved = category?.presets?.find((p) => p.template === template.id)?.values || {}
    const base = Object.fromEntries(template.columns.map((c) => [c.header, c.source === 'category' ? saved[c.header] || c.fixedValue : c.source === 'fixed' ? c.fixedValue : '']).filter(([, v]) => v))
    const columns = template.columns.filter(isListingText)
    platformRows(designs, m, template).forEach((row, i) => {
      const details = { ...base, ...row.extra }
      for (const c of columns) {
        const name = c.rowField === 'productName'
        const text = name ? row.productName : row.extra[c.header]
        if (str(text)) all.push(...findIssues(text, rules[m], details).map((x) => ({ ...x, field: c.header, name, from: 'row', text, row: i })))
      }
    })
  }
  const by = new Map()
  for (const x of groupIssues(all)) {
    const d = place[x.rows[0]].d
    const key = [d, x.found.toLowerCase(), isDescriptionField(x.field) ? 'description' : x.field].join('|')
    const seen = by.get(key)
    if (!seen) by.set(key, { ...x, key, d, marketplaces: [x.marketplace] })
    else if (!seen.marketplaces.includes(x.marketplace)) by.set(key, { ...(SEVERITIES.indexOf(x.severity) < SEVERITIES.indexOf(seen.severity) ? x : seen), key, d, rows: seen.rows, marketplaces: [...seen.marketplaces, x.marketplace] })
  }
  const out = {}
  for (const x of by.values()) (out[x.d] ||= []).push(x)
  return out
}

const inText = (text, found) => String(text ?? '').toLowerCase().includes(found.toLowerCase())

/**
 * The boxes of the form an issue's text is typed in: [{ key, label, value, write(designs, value) => designs }].
 * descriptionHeaders: the description field of every template in use (typed once for both unless dSame is off).
 * Text saved on the category (keywords, key features …) can be written for the design, which then wins over it.
 */
export function spotsOf(designs, issue, descriptionHeaders = []) {
  const { place } = flattenDesigns(designs)
  const at = issue.rows.map((i) => place[i]).filter(Boolean)
  const spots = []
  const change = (d, fn) => (ds) => ds.map((x, j) => (j === d ? fn(x) : x))
  const changeColour = (d, c, fn) => change(d, (x) => ({ ...x, colours: x.colours.map((y, k) => (k === c ? fn(y) : y)) }))
  const h = issue.field
  for (const d of new Set(at.map((p) => p.d))) {
    const dz = designs[d]
    const where = `Design ${d + 1}`
    const colours = at.filter((p) => p.d === d).map((p) => p.c)
    const add = (key, label, value, write) => spots.push({ key: `${d}:${key}`, label, value: String(value ?? ''), write: (ds, v) => write(v)(ds) })
    if (isColourField(h)) {
      for (const c of colours) add(`c${c}`, `${where}, colour ${c + 1}: ${h}`, dz.colours[c].extra[h], (v) => changeColour(d, c, (y) => ({ ...y, extra: { ...y.extra, [h]: v } })))
      continue
    }
    if (issue.name) add('name', `${where}: product name`, dz.productName, (v) => change(d, (x) => ({ ...x, productName: v })))
    else if (str(dz.extra[h]) || issue.from === 'row' || isListingTextField(h) || isDescriptionField(h)) {
      const headers = isDescriptionField(h) && dz.dSame !== false && descriptionHeaders.length ? descriptionHeaders : [h]
      add('design', `${where}: ${h}`, str(dz.extra[h]) ? dz.extra[h] : issue.from === 'row' ? '' : issue.text, (v) => change(d, (x) => ({ ...x, extra: { ...x.extra, ...Object.fromEntries(headers.map((k) => [k, v])) } })))
    }
    for (const c of colours) {
      const own = c > 0 && ownText(dz.colours[c])
      if (!own) continue
      const put = (patch) => changeColour(d, c, (y) => ({ ...y, text: { ...y.text, ...patch(y.text) } }))
      if (issue.name && str(own.productName)) add(`own${c}`, `${where}, colour ${c + 1}: own product name`, own.productName, (v) => put(() => ({ productName: v })))
      for (const part of issue.name ? [] : ['extra', 'append']) {
        if (str(own[part]?.[h])) add(`own${c}${part}`, `${where}, colour ${c + 1}: own ${h}`, own[part][h], (v) => put((t) => ({ [part]: { ...t[part], [h]: v } })))
      }
    }
  }
  // Only the boxes that have the word; all of them when it comes from somewhere else (a colour name put in, a swap).
  const having = spots.filter((s) => inText(s.value, issue.found))
  return having.length ? having : spots
}

/** Whether a suggestion can be put in with one click. */
export const canApply = (designs, issue, descriptionHeaders) => !issue.replaced && spotsOf(designs, issue, descriptionHeaders).some((s) => inText(s.value, issue.found))

/** The designs with the word replaced in every box it is typed in. An empty `to` takes it out. */
export const applySuggestion = (designs, issue, to, descriptionHeaders) => spotsOf(designs, issue, descriptionHeaders)
  .reduce((ds, s) => s.write(ds, replaceFound(s.value, issue.found, to, issue.part)), designs)

export const countIssues = (issues) => {
  const critical = issues.filter(isCritical).length
  return { critical, warnings: issues.length - critical }
}
