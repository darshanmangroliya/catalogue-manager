import { createRequire } from 'node:module'
import { CLASSIFICATIONS, LANGUAGES, MATCH_TYPES, VERIFICATIONS } from '../../../shared/wordCheck.js'

const XLSX = createRequire(import.meta.url)('xlsx')

// The blocked words list as an Excel or CSV file, one word per row. Lists go in one cell, separated by "|".
const LIST = new Set(['alternatives', 'variants', 'exceptions'])
const NAMES = { classification: CLASSIFICATIONS, verification: VERIFICATIONS, matchType: MATCH_TYPES, language: LANGUAGES }
export const COLUMNS = [
  ['word', 'Word or phrase'], ['marketplace', 'Marketplace'], ['category', 'Category'], ['severity', 'Severity'],
  ['classification', 'Classification'], ['reason', 'Reason'], ['alternatives', 'Suggestions'], ['variants', 'Other spellings'],
  ['exceptions', 'Fine in these phrases'], ['unlessField', 'Fine when this field'], ['unlessValue', 'Has one of these values'],
  ['matchType', 'Match'], ['language', 'Language'], ['source', 'Source'], ['sourceUrl', 'Source link'],
  ['verification', 'Verification'], ['isActive', 'Active'],
]
export const MAX_ROWS = 3000

const low = (v) => String(v ?? '').trim().toLowerCase()

export function toFile(rules, format) {
  const rows = rules.map((r) => COLUMNS.map(([k]) => (LIST.has(k) ? (r[k] || []).join(' | ') : NAMES[k] ? NAMES[k][r[k]] || '' : k === 'isActive' ? (r.isActive ? 'Yes' : 'No') : r[k] || '')))
  const ws = XLSX.utils.aoa_to_sheet([COLUMNS.map(([, name]) => name), ...rows])
  ws['!cols'] = COLUMNS.map(([k]) => ({ wch: ['reason', 'sourceUrl', 'alternatives', 'variants', 'exceptions'].includes(k) ? 40 : 20 }))
  if (format === 'csv') return Buffer.from(`\uFEFF${XLSX.utils.sheet_to_csv(ws)}`, 'utf8') // the mark makes Excel read Hindi correctly
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Blocked words')
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}

/** The rows of an exported (or hand-made) file: [{ line, data }]. Throws a readable error when it is another kind of file. */
export function fromFile(buffer, fileName) {
  let table
  try {
    // A CSV is read as text, or Hindi words would be garbled.
    const wb = /\.csv$/i.test(fileName) ? XLSX.read(buffer.toString('utf8').replace(/^\uFEFF/, ''), { type: 'string', raw: true }) : XLSX.read(buffer, { type: 'buffer', sheetRows: MAX_ROWS + 2 })
    table = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' })
  } catch {
    throw new Error('This file could not be read. Save it as .xlsx or .csv and try again.')
  }
  const head = (table[0] || []).map(low)
  const at = new Map(COLUMNS.map(([k, name]) => [k, head.findIndex((h) => h === low(name) || h === low(k))]))
  if (at.get('word') < 0 || at.get('marketplace') < 0) throw new Error('The first row needs the columns “Word or phrase” and “Marketplace”. Export the list first to get the right columns.')
  if (table.length - 1 > MAX_ROWS) throw new Error(`At most ${MAX_ROWS} rows at a time.`)
  return table.slice(1).map((cells, i) => {
    const data = {}
    for (const [k, col] of at) {
      const v = col < 0 ? '' : String(cells[col] ?? '').trim()
      if (LIST.has(k)) data[k] = v.split('|').map((x) => x.trim()).filter(Boolean)
      else if (k === 'isActive') data[k] = !/^(no|n|false|0|off)$/i.test(v)
      else if (!v) continue // left empty: the default
      else if (NAMES[k]) data[k] = Object.entries(NAMES[k]).find(([code, name]) => low(code) === low(v) || low(name) === low(v))?.[0] || v
      else if (k === 'severity') data[k] = low(v)
      else if (k === 'marketplace') data[k] = v.charAt(0).toUpperCase() + v.slice(1).toLowerCase()
      else data[k] = v
    }
    return { line: i + 2, data }
  }).filter(({ data }) => data.word || data.marketplace)
}
