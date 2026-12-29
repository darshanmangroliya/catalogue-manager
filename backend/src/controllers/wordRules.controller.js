import WordRule from '../models/WordRule.js'
import ApiError from '../utils/ApiError.js'
import { zodFields } from '../middleware/validate.js'
import { listWordRules, serializeRule } from '../services/wordRules.service.js'
import { MAX_ROWS, fromFile, toFile } from '../services/wordRulesFile.service.js'
import { wordRuleSchema } from '../validators/wordRule.schemas.js'
import { ruleKey } from '../../../shared/wordCheck.js'

// Settings → Listing words → Blocked words. A change counts from the next check on; nothing needs a restart.

const low = (v) => String(v ?? '').trim().toLowerCase()
const FILTERS = ['marketplace', 'severity', 'classification', 'verification', 'category', 'language']

function filtered(rules, query) {
  const q = low(query.q)
  return rules.filter((r) => FILTERS.every((k) => !query[k] || low(r[k]) === low(query[k]))
    && (!query.active || r.isActive === (query.active === 'yes'))
    && (!q || [r.word, r.reason, ...r.variants, ...r.alternatives].some((t) => low(t).includes(q))))
}

const clash = (err, rule) => {
  if (err?.code !== 11000) throw err
  throw ApiError.conflict(`“${rule.word}” is already in the ${rule.marketplace} list${rule.category ? ` for ${rule.category}` : ''}.`, { word: 'Already in the list' })
}

// GET /api/word-rules?marketplace=&severity=&classification=&verification=&active=yes|no&q=
export async function list(req, res) {
  const all = await listWordRules()
  res.json({ rules: filtered(all, req.query), total: all.length })
}

// POST /api/word-rules
export async function create(req, res) {
  await listWordRules() // the starting list first, so an own word is never mistaken for it
  if (await WordRule.countDocuments() >= MAX_ROWS) throw ApiError.badRequest(`The list can hold ${MAX_ROWS} words.`)
  const rule = await WordRule.create(req.body).catch((err) => clash(err, req.body))
  res.status(201).json({ rule: serializeRule(rule.toObject()) })
}

async function find(id) {
  const rule = await WordRule.findById(id)
  if (!rule) throw ApiError.notFound('This word is no longer in the list.')
  return rule
}

// PUT /api/word-rules/:id
export async function update(req, res) {
  const rule = await find(req.params.id)
  rule.set(req.body)
  await rule.save().catch((err) => clash(err, req.body))
  res.json({ rule: serializeRule(rule.toObject()) })
}

// PATCH /api/word-rules/:id  { isActive }
export async function setActive(req, res) {
  const rule = await find(req.params.id)
  rule.isActive = req.body.isActive
  await rule.save()
  res.json({ rule: serializeRule(rule.toObject()) })
}

// DELETE /api/word-rules/:id
export async function remove(req, res) {
  await (await find(req.params.id)).deleteOne()
  res.json({ ok: true })
}

// GET /api/word-rules/export?format=xlsx|csv  (and the filters of the list)
export async function exportFile(req, res) {
  const format = req.query.format === 'csv' ? 'csv' : 'xlsx'
  const file = toFile(filtered(await listWordRules(), req.query), format)
  res.attachment(`blocked-words.${format}`).type(format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(file)
}

// POST /api/word-rules/import  (multipart: file)  — adds new words and updates those already there. Rows with a
// mistake are left out and reported; words missing from the file stay in the list.
export async function importFile(req, res) {
  if (!req.file) throw ApiError.badRequest('Choose the Excel or CSV file.')
  let rows
  try {
    rows = fromFile(req.file.buffer, req.file.originalname)
  } catch (err) {
    throw ApiError.badRequest(err.message)
  }
  if (!rows.length) throw ApiError.badRequest('There are no words in this file.')
  await listWordRules()
  const errors = []
  const good = new Map()
  for (const { line, data } of rows) {
    const parsed = wordRuleSchema.safeParse(data)
    if (!parsed.success) { errors.push({ line, word: data.word || '', message: Object.values(zodFields(parsed.error))[0] }); continue }
    const key = ruleKey(parsed.data.word)
    good.set(`${parsed.data.marketplace}|${low(parsed.data.category)}|${key}`, { ...parsed.data, key }) // twice in the file: the last one counts
  }
  let added = 0
  if (good.size) {
    const result = await WordRule.bulkWrite([...good.values()].map((r) => ({
      updateOne: { filter: { marketplace: r.marketplace, category: r.category, key: r.key }, update: { $set: r }, upsert: true },
    })), { ordered: false })
    added = result.upsertedCount
  }
  res.json({ added, updated: good.size - added, errors: errors.slice(0, 50), errorCount: errors.length })
}
