import { z } from './zod.js'
import { CLASSIFICATIONS, LANGUAGES, MARKETPLACES, MATCH_TYPES, SEVERITIES, VERIFICATIONS, ruleKey } from '../../../shared/wordCheck.js'

const word = z.string().trim().min(1, 'Enter the word').max(60, 'Keep it under 60 characters')
const phrases = (max) => z.array(word).max(max, `At most ${max}`).default([])
const pick = (values, message) => z.enum(Array.isArray(values) ? values : Object.keys(values), { message })

export const wordRuleSchema = z.object({
  word: word.refine((w) => ruleKey(w) !== '', { message: 'Use letters or numbers' }),
  marketplace: pick(MARKETPLACES, 'Choose Meesho or Flipkart'),
  category: z.string().trim().max(100).default(''),
  severity: pick(SEVERITIES, 'Choose critical, high, medium or low').default('medium'),
  classification: pick(CLASSIFICATIONS, 'Choose a classification from the list').default('high_risk'),
  reason: z.string().trim().max(300, 'Keep the reason under 300 characters').default(''),
  alternatives: phrases(5),
  language: pick(LANGUAGES, 'Choose a language from the list').default('en'),
  matchType: pick(MATCH_TYPES, 'Choose how to match').default('word'),
  variants: phrases(20),
  exceptions: phrases(30),
  unlessField: z.string().trim().max(200).default(''),
  unlessValue: z.string().trim().max(200).default(''),
  source: z.string().trim().max(200, 'Keep the source under 200 characters').default(''),
  sourceUrl: z.string().trim().max(500).refine((u) => !u || (/^https?:\/\//i.test(u) && URL.canParse(u)), { message: 'The source must be a web link that starts with https://' }).default(''),
  verification: pick(VERIFICATIONS, 'Choose Verified or Not verified').default('unverified'),
  isActive: z.boolean().default(true),
})
  // A word is never called officially prohibited without the marketplace's own document to show for it.
  .refine((r) => r.classification !== 'official' || (r.verification === 'verified' && (r.source || r.sourceUrl)), { message: '“Officially prohibited” needs a source and the status Verified. Otherwise choose High-risk.', path: ['classification'] })
  .refine((r) => r.matchType !== 'part' || ruleKey(r.word).length >= 4, { message: 'A word matched inside other words needs at least 4 letters', path: ['matchType'] })
  .refine((r) => !r.alternatives.some((a) => ruleKey(a) === ruleKey(r.word)), { message: 'A suggestion can’t be the blocked word itself', path: ['alternatives'] })

export const wordRuleActiveSchema = z.object({ isActive: z.boolean() })
