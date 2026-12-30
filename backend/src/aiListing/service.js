import crypto from 'node:crypto'
import AiListing from './models/AiListing.js'
import { askAi, BASIC_LABEL, readAnswer } from './providers/index.js'
import { aiConfig } from './config.js'
import { BASIC } from './engines.js'
import { detailsInNotes, writeBasic } from './basicWriter.js'
import { photoColours } from './photoColours.js'
import { analysisSchema, ATTRIBUTES, readAnalysis, readTarget, readText, SECTIONS, SELLER_ATTRIBUTES, TEXT, textSchema } from './schemas.js'
import { ANALYSE_SYSTEM, analysePrompt, handPrompt, PROMPT_VERSION, WRITE_SYSTEM, writePrompt } from './prompts.js'
import { checkContent, cleanGenerated, detailsFrom } from './textRules.js'
import { loadMeeshoWords } from '../controllers/meeshoWords.controller.js'
import { loadBlockedWords } from '../services/wordRules.service.js'
import { getCloudinaryConfig } from '../services/imageHosting.service.js'
import ApiError from '../utils/ApiError.js'

const hash = (v) => crypto.createHash('sha256').update(JSON.stringify([PROMPT_VERSION, v])).digest('hex')
const photosKeyOf = (photos, notes) => hash([photos.map((p) => [p.url, p.role]), notes])
// The details in a fixed order, so the same details and parts always give the same fingerprint.
const textKeyOf = (attributes, ...rest) => hash([Object.keys(attributes).sort().map((k) => [k, attributes[k].value.trim(), attributes[k].confirmed]), rest])

// A second identical request (a double click, or the same page open twice) waits for the first one's answer
// instead of using another AI request.
const running = new Map()
function once(key, work) {
  if (!running.has(key)) running.set(key, work().finally(() => running.delete(key)))
  return running.get(key)
}

const rules = async (attributes) => ({ attributes, meeshoWords: await loadMeeshoWords(), blockedWords: await loadBlockedWords() })

export async function toPublic(d) {
  return {
    id: String(d._id),
    photos: d.photos.map((p) => ({ url: p.url, role: p.role })),
    analysed: Boolean(d.analysis),
    isSaree: d.analysis?.isSaree !== false,
    analysedNotes: d.analysis?.notes || '', // your description as it was when the photos were analysed
    attributes: d.attributes || {},
    content: d.content || {},
    generated: d.generated || {}, // as written, to know which texts you changed
    warnings: checkContent(d.content, await rules(d.attributes)),
    provider: d.provider,
    model: d.model,
    transfers: d.transfers.map((t) => ({ marketplace: t.marketplace, accountId: String(t.account), at: t.at })),
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  }
}

export async function findOr404(id) {
  const d = await AiListing.findById(id)
  if (!d) throw ApiError.notFound('This AI listing was not found. It may have been deleted.')
  return d
}

/** Only photos in the seller's own Cloudinary account are fetched, as a copy of at most 1024 px made by Cloudinary. */
async function loadPhotos(photos) {
  const cfg = await getCloudinaryConfig()
  const base = cfg && `https://res.cloudinary.com/${cfg.cloudName}/image/upload/`
  // ".." (also written as %2e) could lead out of the seller's own account.
  if (!cfg || photos.some((p) => !p.url.startsWith(base) || new URL(p.url).href !== p.url || /%2e|%2f|%5c|[?#]/i.test(p.url))) throw ApiError.badRequest('Use photos uploaded with Add photos. Links to photos on other websites are not used.')
  return Promise.all(photos.map(async (p) => {
    let res
    try {
      res = await fetch(`${base}c_limit,w_1024,h_1024,q_auto,f_jpg/${p.url.slice(base.length)}`, { signal: AbortSignal.timeout(30000), redirect: 'error' })
    } catch { /* handled below */ }
    if (!res?.ok) throw ApiError.badRequest("A photo could not be opened from Cloudinary. Check your internet connection, or remove the photo and add it again.")
    return { mimeType: 'image/jpeg', data: Buffer.from(await res.arrayBuffer()).toString('base64') }
  }))
}

const analyseRequest = (photos, notes) => ({
  system: ANALYSE_SYSTEM,
  prompt: analysePrompt(photos, notes),
  schema: analysisSchema(Boolean(notes)),
  check: readAnalysis,
})

function writeRequest(context, { targets, colours, languages, limits, current }) {
  const wanted = targets.map(readTarget)
  return {
    system: WRITE_SYSTEM,
    prompt: writePrompt({ ...context, targets: wanted, languages, colours, limits, current }),
    schema: textSchema(wanted, colours),
    check: (raw) => readText(raw, wanted, colours),
  }
}

/** "Without AI": the colours counted from the photos, and the seller's own description sorted into details. */
async function analyseBasic(photos, notes) {
  let colours = { main: '', others: [] }
  try {
    colours = await photoColours((await loadPhotos(photos.filter((p, i) => i === 0 || p.role === 'front').slice(0, 2))).map((p) => Buffer.from(p.data, 'base64')))
  } catch { /* the photo could not be read: you type the colour */ }
  const said = detailsInNotes(notes)
  const fromPhoto = { baseColour: colours.main, secondaryColours: colours.others.join(', ') }
  const seen = Object.fromEntries(Object.keys({ ...ATTRIBUTES, ...SELLER_ATTRIBUTES }).map((k) => [k, { value: said[k] || fromPhoto[k] || '', clear: false, fromSeller: Boolean(said[k]) }]))
  return { data: { isSaree: true, seen }, provider: BASIC_LABEL, model: '' }
}

// Fixed rules write everything for "Without AI". They also write the long parts for Ollama: a model small enough for a
// normal computer can rewrite one text, but not a full listing with 30 keywords for each colour.
const byRules = (engine, targets) => engine === BASIC || (engine === 'ollama' && !(targets.length === 1 && targets[0][1] && TEXT[targets[0][0]][targets[0][1]].kind === 'text'))

/** The text by fixed rules, cleaned like the AI's. Each time in other words than the text it replaces. */
function writeByRules(context, { targets, before = {}, ...asked }) {
  const versions = [0, 1, 2, 3].map((variant) => cleanGenerated(writeBasic({ ...context, ...asked, targets, variant }), context))
  const old = JSON.stringify(targets.map(([s, f]) => (s === 'colours' ? asked.colours.map((c) => before.colours?.find((x) => x.name === c.name)) : f ? before[s]?.[f] : before[s])))
  const now = (v) => JSON.stringify(targets.map(([s, f]) => (f ? v[s][f] : v[s])))
  return versions[(versions.findIndex((v) => now(v) === old) + 1) % versions.length]
}

/** The requests as text for another AI, for when the free limit is reached. Nothing is sent or saved. */
export const analyseByHand = ({ photos, notes }) => handPrompt(analyseRequest(photos, notes))
export async function generateByHand(id, { attributes, content, ...asked }) {
  const d = await findOr404(id)
  return handPrompt(writeRequest(await rules(attributes), { ...asked, current: { ...d.content, ...content } }))
}

/** Looks at the photos (or reuses the saved result for the same photos and description) and returns the listing with its details. */
export function analyse({ id, photos, notes, engine = aiConfig().provider, fresh, answer }, user) {
  const photosKey = photosKeyOf(photos, notes)
  return once(`analyse:${engine}:${id || ''}:${photosKey}:${answer ? hash(answer) : ''}`, async () => {
    const d = id ? await findOr404(id) : new AiListing({ createdBy: user._id, photosKey })
    let found = fresh || answer ? null : await AiListing.findOne({ photosKey, 'analysis.engine': engine }).sort({ updatedAt: -1 }).lean()
    if (!found) {
      const { data, provider, model } = answer
        ? readAnswer(answer, readAnalysis)
        : engine === BASIC ? await analyseBasic(photos, notes)
          : await askAi({ ...analyseRequest(photos, notes), engine, images: await loadPhotos(photos) })
      found = { analysis: { engine: answer ? 'other' : engine, isSaree: data.isSaree, notes, attributes: detailsFrom(data.seen, notes) }, provider, model }
    }
    // Fabric, work and other facts that you typed or corrected yourself are kept.
    const own = Object.fromEntries(Object.entries(d.attributes || {}).filter(([k, a]) => k in SELLER_ATTRIBUTES && a.source === 'you' && a.value.trim()))
    if (notes) own.notes = { value: notes, confirmed: true, source: 'you' }
    d.set({ photos, photosKey, analysis: found.analysis, attributes: { ...found.analysis.attributes, ...own }, provider: found.provider, model: found.model })
    await d.save()
    return d
  })
}

// The sets of the colours just written, with those of the other colours as they were.
const mergeColours = (old = [], written = []) => [...old.filter((c) => !written.some((w) => w.name === c.name)), ...written]

/**
 * Writes the asked parts from the confirmed details. Other parts, with your edits, stay as they are. With `answer`
 * (another AI's, pasted) nothing is asked.
 */
export function generate(id, { attributes, content, targets, languages, colours, limits, engine = aiConfig().provider, fresh, answer }) {
  const list = [...new Set(targets)].sort()
  const textKey = textKeyOf(attributes, list, languages, colours, engine)
  return once(`write:${id}:${textKey}:${answer ? hash(answer) : ''}`, async () => {
    const d = await findOr404(id)
    const whole = list.every((t) => SECTIONS.includes(t))
    d.set({ attributes, content: { ...d.content, ...content } })
    // Nothing changed since these sections were written: no need to ask again.
    if (whole && !fresh && !answer && d.textKey === textKey && list.every((s) => d.content[s])) {
      await d.save()
      return d
    }
    const context = await rules(attributes)
    const request = writeRequest(context, { targets: list, colours, languages, limits, current: d.content })
    // Your edits are saved before asking, so a reached limit never loses them.
    await d.save()
    const targetsAsked = list.map(readTarget)
    let result
    if (!answer && byRules(engine, targetsAsked)) result = { text: writeByRules(context, { targets: targetsAsked, before: d.generated, languages, colours, limits, photos: d.photos }), provider: BASIC_LABEL, model: '' }
    else {
      const { data, ...by } = answer ? readAnswer(answer, request.check) : await askAi({ ...request, engine })
      result = { text: cleanGenerated(data, context), ...by }
    }
    const { text: { colours: sets, ...written }, provider, model } = result
    // Read again: something else may have been saved while the AI was writing.
    const now = await findOr404(id)
    const merge = (old = {}) => ({ ...old, ...Object.fromEntries(Object.entries(written).map(([s, f]) => [s, { ...old[s], ...f }])), ...(sets && { colours: mergeColours(old.colours, sets) }) })
    now.set({ generated: merge(now.generated), content: merge(now.content), provider, model, ...(whole ? { textKey } : {}) })
    await now.save()
    return now
  })
}
