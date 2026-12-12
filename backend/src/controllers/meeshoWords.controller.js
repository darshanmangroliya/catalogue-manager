import AppSetting from '../models/AppSetting.js'
import { DEFAULT_BLOCKED_WORDS, DEFAULT_MEESHO_WORDS } from '../services/catalogueBuilder.service.js'

// Words Meesho's QC refuses in the product name and description ("Error keywords", e.g. brand names like
// "navy"), each with what the Meesho file gets instead. Saved once for the app; until saved, the defaults.
const ID = 'meeshoWords'

export async function loadMeeshoWords() {
  const doc = await AppSetting.findById(ID).lean()
  return Array.isArray(doc?.data?.words) ? doc.data.words : DEFAULT_MEESHO_WORDS
}

// GET /api/settings/meesho-words
export async function get(_req, res) {
  res.json({ words: await loadMeeshoWords() })
}

// PUT /api/settings/meesho-words  { words: [{ word, instead }] }
export async function save(req, res) {
  const doc = await AppSetting.findByIdAndUpdate(ID, { data: { words: req.body.words } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean()
  res.json({ words: doc.data.words })
}

// Words never allowed in any listing's name or description (copies, fakes, other brands). Until saved, the defaults.
const BLOCKED_ID = 'blockedWords'

export async function loadBlockedWords() {
  const doc = await AppSetting.findById(BLOCKED_ID).lean()
  return Array.isArray(doc?.data?.words) ? doc.data.words : DEFAULT_BLOCKED_WORDS
}

// GET /api/settings/blocked-words
export async function getBlocked(_req, res) {
  res.json({ words: await loadBlockedWords() })
}

// PUT /api/settings/blocked-words  { words: ["replica", …] }
export async function saveBlocked(req, res) {
  const doc = await AppSetting.findByIdAndUpdate(BLOCKED_ID, { data: { words: req.body.words } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean()
  res.json({ words: doc.data.words })
}
