import mongoose from 'mongoose'
import { CLASSIFICATIONS, LANGUAGES, MARKETPLACES, MATCH_TYPES, SEVERITIES, VERIFICATIONS, ruleKey } from '../../../shared/wordCheck.js'

// One blocked or risky word (or phrase) for one marketplace. The seller manages these in Settings → Listing words.
// What each field does is explained in docs/BLOCKED_WORDS.md.
const oneOf = (values, def) => ({ type: String, enum: Array.isArray(values) ? values : Object.keys(values), default: def })
const text = { type: String, trim: true, default: '' }

const wordRuleSchema = new mongoose.Schema(
  {
    word: { type: String, required: true, trim: true, maxlength: 60 },
    key: { type: String, required: true }, // the word in one spelling, so "First-Copy" can't be added next to "first copy"
    marketplace: { type: String, enum: MARKETPLACES, required: true },
    category: text, // a saree category's name; empty = every category
    severity: oneOf(SEVERITIES, 'medium'), // only "critical" stops the Excel file
    classification: oneOf(CLASSIFICATIONS, 'high_risk'),
    reason: text,
    alternatives: { type: [String], default: [] },
    language: oneOf(LANGUAGES, 'en'),
    matchType: oneOf(MATCH_TYPES, 'word'),
    variants: { type: [String], default: [] }, // other spellings
    exceptions: { type: [String], default: [] }, // phrases where the word is fine: "wrinkle free"
    unlessField: text, // fine when this detail …
    unlessValue: text, // … has one of these values
    source: text,
    sourceUrl: text,
    verification: oneOf(VERIFICATIONS, 'unverified'),
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
)
wordRuleSchema.index({ marketplace: 1, category: 1, key: 1 }, { unique: true })
wordRuleSchema.pre('validate', function setKey() { this.key = ruleKey(this.word) })

export default mongoose.model('WordRule', wordRuleSchema)
