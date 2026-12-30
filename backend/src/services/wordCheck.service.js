import { DEFAULT_WORD_RULES } from '../../../shared/defaultWordRules.js'
import { compileRules, findIssues, groupIssues, isCritical, isListingText } from '../../../shared/wordCheck.js'
import { valuesFor } from './catalogueBuilder.service.js'

// The blocked words check of an Excel file: which columns are text that buyers read, and what is wrong in them.

// A caller that forgets the rules gets the app's own list, never no check at all.
const fallback = new Map()
const rulesOf = (template, sources) => {
  if (sources?.wordRules) return sources.wordRules
  if (!fallback.has(template.marketplace)) fallback.set(template.marketplace, compileRules(DEFAULT_WORD_RULES, { marketplace: template.marketplace }))
  return fallback.get(template.marketplace)
}

/** The risky words of one saree: [{ field, name, from, text, … }]. `from`: where the text is kept (row, category, fixed). */
export function rowIssues(template, sources, row) {
  const rules = rulesOf(template, sources)
  // The text as it was typed: replacing "desi" first would hide "Global Desi".
  const typed = valuesFor(template, { ...sources, meeshoWords: [] }, row)
  const inFile = sources?.meeshoWords?.length ? valuesFor(template, sources, row) : typed
  const details = Object.fromEntries(typed)
  const out = []
  for (const c of template.columns.filter(isListingText)) {
    const text = typed.get(c.header) || ''
    const own = c.rowField === 'productName' ? row.productName : row.extra?.[c.header]
    const at = { field: c.header, name: c.rowField === 'productName', from: String(own ?? '').trim() ? 'row' : c.source === 'row' ? 'category' : c.source, text }
    const found = findIssues(text, rules, details).map((x) => ({ ...x, ...at }))
    out.push(...found)
    // A replacement from the Meesho list can be a blocked word itself.
    const final = inFile.get(c.header) || ''
    if (final !== text) out.push(...findIssues(final, rules, details).filter((x) => !found.some((f) => f.ruleId === x.ruleId)).map((x) => ({ ...x, ...at, replaced: true })))
  }
  return out
}

/** One issue as a sentence, for places that show plain messages. */
export function issueMessage(x) {
  const what = x.what ? `${x.field} has ${x.what} (“${x.found}”).` : `${x.field} has “${x.found}”.`
  const where = x.replaced ? ' It comes from what Settings → Listing words writes instead of another word.' : x.from === 'row' ? '' : ' It is saved on Platform Templates.'
  return `${what} ${x.reason || `${x.marketplace} may refuse it.`}${where} ${x.alternatives.length ? `Write ${x.alternatives.slice(0, 3).map((a) => `“${a}”`).join(' or ')} instead, or take it out.` : 'Take it out.'}`
}

/** The report of one marketplace's file: { marketplace, critical, warnings, issues }. issue.rows: the sarees it is in. */
export function wordReport(template, sources, rows) {
  const issues = groupIssues(rows.flatMap((row, i) => rowIssues(template, sources, row).map((x) => ({ ...x, row: i }))))
  const critical = issues.filter(isCritical).length
  return { marketplace: template.marketplace, critical, warnings: issues.length - critical, issues }
}
