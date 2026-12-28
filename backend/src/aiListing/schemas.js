// The shape of everything the AI writes, in one place. The JSON schema sent to the AI, the check of its answer and
// the check of what the browser saves are all made from these lists.
import { z } from '../validators/zod.js'
import { MARKETPLACES } from '../validators/account.schemas.js'
import { PHOTO_ROLES } from './models/AiListing.js'
import { LANGUAGES } from './localWords.js'
import { ENGINES } from './engines.js'

const text = (describe) => ({ kind: 'text', describe })
const list = (max, describe) => ({ kind: 'list', max, describe })

// Flipkart's file takes 5 of them; the words of the others are for the descriptions. 30 asked, so that 25 are left when
// some are dropped for an unconfirmed claim.
const MAX_KEYWORDS = 30
const KEYWORDS = 'exactly 30 different search phrases, in the order of the plan'

export const TEXT = {
  titles: {
    seo: text('SEO-focused: starts with the words buyers search most'),
    premium: text('Premium-focused: refined wording'),
    traditional: text('Traditional: classic Indian wear'),
    modern: text('Modern: contemporary style'),
    occasion: text('Occasion-focused: names a suitable occasion'),
    colour: text('Colour-focused: leads with the colour'),
    design: text('Design-focused: leads with the print or border'),
    search: text('Search-focused: reads like a long search a buyer types'),
    simple: text('Simple and descriptive'),
    best: text('Best overall recommendation'),
  },
  flipkart: {
    title: text('Product title, up to 100 characters'),
    shortDescription: text('1 or 2 sentences'),
    description: text('Detailed description of 500 to 1200 characters, plain sentences, no headings or bullets'),
    keyFeatures: list(5, 'exactly 5 key features of 3 to 10 words'),
    searchKeywords: list(MAX_KEYWORDS, KEYWORDS),
    confirm: list(12, 'product attributes the seller must confirm before listing, e.g. fabric, saree length, blouse piece'),
  },
  meesho: {
    productName: text('Product name, up to 100 characters, simple everyday words'),
    description: text('Description of 250 to 700 characters in simple friendly English, plain sentences'),
    highlights: list(5, 'exactly 5 product highlights of 3 to 10 words'),
    searchKeywords: list(10, '5 to 10 search phrases, best first'),
    occasions: list(8, 'suitable occasions'),
    sellingPoints: list(6, '3 to 6 selling points written for the customer'),
  },
  keywords: {
    primary: list(6, '3 to 6 main search words'),
    secondary: list(10, '5 to 10 supporting search words'),
    longTail: list(10, '5 to 10 longer search phrases of 4 or more words'),
    phrases: list(10, '5 to 10 search phrases that fit only this product: its colour together with its border, pallu, print or work'),
    alternatives: list(12, '5 to 12 other words buyers use for the same thing, e.g. sari, sadi, ladies saree, local language words'),
  },
  tips: {
    sellingPoints: list(6, 'strongest selling points of this saree'),
    highlight: list(6, 'features to show first in the listing'),
    attractive: list(6, 'what makes the saree attractive'),
    questions: list(8, 'information customers may need before buying'),
    extraPhotos: list(8, 'additional photos that would improve customer confidence'),
  },
}
// The text of the design's other colours, one set for each: content.colours = [{ name: 'Red', keywords, … }].
export const COLOUR_TEXT = {
  keywords: list(MAX_KEYWORDS, KEYWORDS),
  productName: text('Meesho product name for this colour, up to 100 characters'),
  line: text('2 short, simple sentences for the end of the Meesho description of this colour, up to 250 characters'),
  flipkartLine: text('3 or 4 simple sentences for the end of the Flipkart description of this colour, 200 to 450 characters'),
}
export const MAX_COLOURS = 12
export const SECTIONS = [...Object.keys(TEXT), 'colours']

// What the AI looks for in the photos. `ask: false` is never filled by the AI: a photo can't prove it.
export const ATTRIBUTES = {
  baseColour: 'Base colour of the saree, one common colour name',
  secondaryColours: 'Other visible colours, comma separated',
  fabricLook: 'How the cloth looks (shiny, matte, sheer, crisp, soft fall). Never name a fabric',
  print: 'Print or design on the body',
  border: 'Border design, width and colour',
  pallu: 'Pallu design',
  blouse: 'Blouse piece, only if one is visible',
  technique: 'Whether the design looks printed, embroidered or woven, starting with "Looks", e.g. "Looks printed"',
  decoration: 'Decorative elements that are visible (shine, dots, stones, thread-like work), described by look only',
  style: 'Overall style',
  occasions: 'Suitable occasions, comma separated',
  appeal: 'Which customers it may appeal to and why',
}
// Known to the seller only. The AI fills them from the seller's own description, never from a photo.
export const SELLER_ATTRIBUTES = {
  fabric: 'Fabric',
  type: 'Saree type, e.g. Banarasi, Paithani, daily wear',
  work: 'Work or technique, e.g. zari weaving, embroidery',
  facts: 'Other facts that fit no other field, e.g. saree length, blouse piece length, washing',
}
// `notes` is that description itself, as typed beside the photos.
export const OWN_ATTRIBUTES = [...Object.keys(SELLER_ATTRIBUTES), 'notes']
export const MAX_NOTES = 1000
// A photo can suggest these but never prove them, so they always start as "please confirm".
export const ALWAYS_CONFIRM = ['fabricLook', 'technique', 'decoration', 'blouse']

const strict = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const jsonOf = (f) => (f.kind === 'text' ? { type: 'string', description: f.describe } : { type: 'array', items: { type: 'string' }, description: f.describe })

export const analysisSchema = (withNotes) => strict({
  isSaree: { type: 'boolean', description: 'true if the photos show a saree' },
  ...Object.fromEntries(Object.entries(ATTRIBUTES).map(([k, d]) => [k, strict({
    value: { type: 'string', description: `${d}. Empty string if it is not visible${withNotes ? " and not in the seller's description" : ''}` },
    clear: { type: 'boolean', description: 'true only if it is plainly visible in the photos' },
    ...(withNotes && { fromSeller: { type: 'boolean', description: "true only if the seller's description says this" } }),
  })])),
  ...(withNotes && Object.fromEntries(Object.entries(SELLER_ATTRIBUTES).map(([k, d]) => [k, { type: 'string', description: `${d}. Only from the seller's description; empty string if it does not say` }]))),
})

const tidy = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

/** The AI's answer tidied: { isSaree, seen: { key: { value, clear, fromSeller } } }, or null if it is unusable. */
export function readAnalysis(raw) {
  if (typeof raw?.isSaree !== 'boolean') return null
  const seen = {}
  for (const k of Object.keys(ATTRIBUTES)) seen[k] = { value: tidy(raw[k]?.value).slice(0, 500), clear: raw[k]?.clear === true, fromSeller: raw[k]?.fromSeller === true }
  for (const k of Object.keys(SELLER_ATTRIBUTES)) seen[k] = { value: tidy(raw[k]).slice(0, 500), clear: false, fromSeller: true }
  if (raw.isSaree && !seen.baseColour.value) return null
  return { isSaree: raw.isSaree, seen }
}

/** "flipkart" → the whole section; "flipkart.title" → one field. Returns [section, field?] or null. */
export function readTarget(target) {
  const [section, field, ...rest] = String(target).split('.')
  if (target === 'colours') return ['colours']
  if (rest.length || !Object.hasOwn(TEXT, section) || (field !== undefined && !Object.hasOwn(TEXT[section], field))) return null
  return field === undefined ? [section] : [section, field]
}

const fieldsOf = ([section, field]) => (field ? { [field]: TEXT[section][field] } : TEXT[section])

const isText = ([section]) => section !== 'colours'
const schemaOf = (fields) => strict(Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, jsonOf(f)])))

/** The JSON schema for a list of targets, grouped by section. `colours` are the ones asked for with the target "colours". */
export function textSchema(targets, colours = []) {
  const bySection = {}
  for (const t of targets.filter(isText)) bySection[t[0]] = { ...bySection[t[0]], ...fieldsOf(t) }
  const out = Object.fromEntries(Object.entries(bySection).map(([s, fields]) => [s, schemaOf(fields)]))
  if (!targets.every(isText)) out.colours = strict(Object.fromEntries(colours.map((c, i) => [`colour${i + 1}`, { ...schemaOf(COLOUR_TEXT), description: `For the colour ${c.name}` }])))
  return strict(out)
}

function readFields(raw, fields) {
  const out = {}
  for (const [k, f] of Object.entries(fields)) {
    const v = raw?.[k]
    out[k] = f.kind === 'text'
      ? (typeof v === 'string' ? v.replace(/[ \t]+/g, ' ').trim().slice(0, 5000) : '')
      : (Array.isArray(v) ? [...new Set(v.map(tidy).filter(Boolean).map((x) => x.slice(0, 300)))].slice(0, f.max) : [])
    if (!out[k].length) return null
  }
  return out
}

/** The answer in the wanted shape: { section: { field: value }, colours: [{ name, … }] }, or null when a part is missing. */
export function readText(raw, targets, colours = []) {
  const out = {}
  for (const t of targets.filter(isText)) {
    const fields = readFields(raw?.[t[0]], fieldsOf(t))
    if (!fields) return null
    out[t[0]] = { ...out[t[0]], ...fields }
  }
  if (!targets.every(isText)) {
    out.colours = colours.map((c, i) => ({ name: c.name, ...readFields(raw?.colours?.[`colour${i + 1}`], COLOUR_TEXT) }))
    if (out.colours.some((c) => !c.keywords)) return null
  }
  return out
}

// ---- Requests from the browser ----
const attributes = z.partialRecord(
  z.enum([...Object.keys(ATTRIBUTES), ...OWN_ATTRIBUTES]),
  z.object({ value: z.string().max(1000, 'Keep each detail under 1000 characters'), confirmed: z.boolean().default(false), source: z.enum(['photo', 'check', 'notes', 'form', 'you']).default('you') }),
)
const saved = (f) => (f.kind === 'text' ? z.string().max(5000, 'Keep each text under 5000 characters') : z.array(z.string().max(500, 'Keep each line under 500 characters')).max(40))
const savedFields = (fields) => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, saved(f)]))
const colourName = z.string().trim().min(1).max(60)
const content = z.object({
  ...Object.fromEntries(Object.entries(TEXT).map(([s, fields]) => [s, z.object(savedFields(fields)).partial().optional()])),
  colours: z.array(z.object(savedFields(COLOUR_TEXT)).partial().extend({ name: colourName })).max(40).optional(),
})
// The languages whose words go into a set of keywords (localWords.js).
const languages = z.array(z.enum(LANGUAGES)).max(LANGUAGES.length).default([])
// The other AI's answer, pasted by the seller, in place of a request to the AI service.
const engine = z.enum(ENGINES).optional()
// Length limits of the marketplaces' templates, where they have one.
const limit = z.number().int().min(20).max(20000).optional()
const limits = z.partialRecord(z.enum(MARKETPLACES), z.object({ name: limit, description: limit })).default({})
const answer = z.string().max(100000, 'That is too long. Paste only the answer.').optional()
const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'Choose one from the list')

export const analyseSchema = z.object({
  id: objectId.optional(),
  photos: z.array(z.object({ url: z.url('Each photo must be a web link').max(1000), role: z.enum(PHOTO_ROLES).default('other') })).min(1, 'Add at least one photo').max(8, 'Use up to 8 photos'),
  notes: z.string().trim().max(MAX_NOTES, `Keep your description under ${MAX_NOTES} characters`).default(''),
  engine,
  fresh: z.boolean().default(false),
  answer,
})
export const generateSchema = z.object({
  attributes,
  content: content.default({}),
  targets: z.array(z.string().max(60)).min(1).max(10).refine((t) => t.every(readTarget), 'Unknown section'),
  languages,
  engine,
  limits,
  colours: z.array(z.object({ name: colourName, languages })).max(MAX_COLOURS, `Up to ${MAX_COLOURS} colours at a time`).default([]),
  fresh: z.boolean().default(false),
  answer,
}).refine((b) => !b.targets.includes('colours') || b.colours.length, { path: ['colours'], message: 'Pick the Color of the other colours first' })
export const saveSchema = z.object({
  attributes: attributes.optional(),
  content: content.optional(),
  transfers: z.array(z.object({ marketplace: z.enum(MARKETPLACES), accountId: objectId })).max(20).optional(),
})
