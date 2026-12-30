import AppSetting from '../models/AppSetting.js'
import WordRule from '../models/WordRule.js'
import ApiError from '../utils/ApiError.js'
import { DEFAULT_WORD_RULES } from '../../../shared/defaultWordRules.js'
import { MARKETPLACES, compileRules, ruleKey } from '../../../shared/wordCheck.js'

// The blocked words in the database. The starting list is copied in once, word by word: a word the seller deletes
// stays deleted, and a word a later version of the app adds joins the list once.
const STATE = 'wordRules' // AppSetting { data: { added: ["Meesho|replica", …] } }
const OLD_LIST = 'blockedWords' // the "never allowed" list before this feature: { data: { words: ["replica", …] } }

const idOf = (r) => `${r.marketplace}|${ruleKey(r.word)}`
// What the app shipped with in the old list. A word missing from a saved old list was deleted by the seller.
const OLD_DEFAULTS = [
  'replica', 'first copy', '1st copy', 'master copy', 'copy of', 'dupe', 'fake', 'inspired by', 'look alike', 'lookalike',
  'Sabyasachi', 'Manish Malhotra', 'Nalli', 'Pothys', 'Kalki', 'Biba', 'Fabindia', 'Manyavar', 'Mohey', 'Global Desi',
  'Satya Paul', 'Ritu Kumar', 'Taneira', 'Kalamandir', 'Soch', 'Meena Bazaar',
]

async function insertMissing(rules) {
  if (!rules.length) return
  await WordRule.bulkWrite(rules.map((r) => {
    const doc = { ...r, key: ruleKey(r.word) }
    return { updateOne: { filter: { marketplace: doc.marketplace, category: doc.category || '', key: doc.key }, update: { $setOnInsert: doc }, upsert: true } }
  }), { ordered: false }).catch((err) => { if (err.code !== 11000) throw err }) // another computer added it at the same moment
}

async function addNewDefaults() {
  const state = await AppSetting.findById(STATE).lean()
  const added = new Set(state?.data?.added || [])
  const fresh = DEFAULT_WORD_RULES.filter((r) => !added.has(idOf(r)))
  if (!fresh.length) return
  await WordRule.init() // the index that keeps out doubles, before the first word goes in
  let skip = new Set()
  if (!state) {
    const old = (await AppSetting.findById(OLD_LIST).lean())?.data?.words
    if (Array.isArray(old)) {
      const kept = new Set(old.map(ruleKey))
      skip = new Set(OLD_DEFAULTS.map(ruleKey).filter((k) => !kept.has(k)))
      // "1st copy" is a spelling of "first copy", and "lookalike" of "look alike", in the new list.
      if (kept.has('1st copy')) skip.delete('first copy')
      if (kept.has('lookalike')) skip.delete('look alike')
      const known = new Set([...OLD_DEFAULTS, ...DEFAULT_WORD_RULES.map((r) => r.word)].map(ruleKey))
      const own = old.filter((w) => ruleKey(w) && !known.has(ruleKey(w)))
      await insertMissing(MARKETPLACES.flatMap((marketplace) => own.map((word) => ({ word, marketplace, category: '', severity: 'critical', classification: 'high_risk', reason: 'You added this word to your never-allowed list.', verification: 'unverified', isActive: true }))))
    }
  }
  await insertMissing(fresh.filter((r) => !skip.has(ruleKey(r.word))))
  await AppSetting.updateOne({ _id: STATE }, { $addToSet: { 'data.added': { $each: fresh.map(idOf) } } }, { upsert: true })
}

/** Every blocked word in the database, switched-off ones too. */
export async function listWordRules() {
  await addNewDefaults()
  return (await WordRule.find().sort({ word: 1, marketplace: 1 }).lean()).map(serializeRule)
}

/** The words in use. Never answers with an empty or old list when the database fails: no list, no Excel file. */
export async function loadWordRules() {
  try {
    return (await listWordRules()).filter((r) => r.isActive)
  } catch (err) {
    console.error(err)
    throw new ApiError(503, 'The blocked words list could not be loaded, so the text was not checked and nothing was made. Check the database connection and try again.')
  }
}

/** The rules for one Excel file. meeshoWords are the words the Meesho file replaces by itself. */
export async function rulesFor({ marketplace, category = '', meeshoWords = [] }) {
  return compileRules(await loadWordRules(), { marketplace, category, avoid: marketplace === 'Meesho' ? meeshoWords.map((w) => w.word) : [] })
}

/** The words that stop a file on either marketplace, as plain text (for Write with AI). */
export async function loadBlockedWords() {
  return [...new Set((await loadWordRules()).filter((r) => r.severity === 'critical' && !r.category).flatMap((r) => [r.word, ...r.variants]))]
}

export function serializeRule({ _id, key: _key, __v, ...r }) {
  return { id: String(_id), ...r }
}
