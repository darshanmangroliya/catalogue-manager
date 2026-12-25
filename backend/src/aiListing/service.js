import crypto from 'node:crypto'
import AiListing from './models/AiListing.js'
import { askAi, readAnswer } from './providers/index.js'
import { analysisSchema, readAnalysis, readTarget, readText, SECTIONS, SELLER_ATTRIBUTES, textSchema } from './schemas.js'
import { ANALYSE_SYSTEM, analysePrompt, handPrompt, PROMPT_VERSION, WRITE_SYSTEM, writePrompt } from './prompts.js'
import { checkContent, cleanGenerated, detailsFrom } from './textRules.js'
import { loadBlockedWords, loadMeeshoWords } from '../controllers/meeshoWords.controller.js'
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
  if (!cfg || photos.some((p) => !p.url.startsWith(base))) throw ApiError.badRequest('Use photos uploaded with Add photos. Links to photos on other websites are not used.')
  return Promise.all(photos.map(async (p) => {
    let res
    try {
      res = await fetch(`${base}c_limit,w_1024,h_1024,q_auto,f_jpg/${p.url.slice(base.length)}`, { signal: AbortSignal.timeout(30000) })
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

function writeRequest(context, { targets, colours, languages, current }) {
  const wanted = targets.map(readTarget)
  return {
    system: WRITE_SYSTEM,
    prompt: writePrompt({ ...context, targets: wanted, languages, colours, current }),
    schema: textSchema(wanted, colours),
    check: (raw) => readText(raw, wanted, colours),
  }
}

/** The requests as text for another AI, for when the free limit is reached. Nothing is sent or saved. */
export const analyseByHand = ({ photos, notes }) => handPrompt(analyseRequest(photos, notes))
export async function generateByHand(id, { attributes, content, ...asked }) {
  const d = await findOr404(id)
  return handPrompt(writeRequest(await rules(attributes), { ...asked, current: { ...d.content, ...content } }))
}

/** Looks at the photos (or reuses the saved result for the same photos and description) and returns the listing with its details. */
export function analyse({ id, photos, notes, fresh, answer }, user) {
  const photosKey = photosKeyOf(photos, notes)
  return once(`analyse:${id || ''}:${photosKey}:${answer ? hash(answer) : ''}`, async () => {
    const d = id ? await findOr404(id) : new AiListing({ createdBy: user._id, photosKey })
    let found = fresh || answer ? null : await AiListing.findOne({ photosKey, analysis: { $ne: null } }).sort({ updatedAt: -1 }).lean()
    if (!found) {
      const { data, provider, model } = answer
        ? readAnswer(answer, readAnalysis)
        : await askAi({ ...analyseRequest(photos, notes), images: await loadPhotos(photos) })
      found = { analysis: { isSaree: data.isSaree, notes, attributes: detailsFrom(data.seen, notes) }, provider, model }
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
export function generate(id, { attributes, content, targets, languages, colours, fresh, answer }) {
  const list = [...new Set(targets)].sort()
  const textKey = textKeyOf(attributes, list, languages, colours)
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
    const request = writeRequest(context, { targets: list, colours, languages, current: d.content })
    // Your edits are saved before asking, so a reached limit never loses them.
    await d.save()
    const { data, provider, model } = answer ? readAnswer(answer, request.check) : await askAi(request)
    const { colours: sets, ...written } = cleanGenerated(data, context)
    // Read again: something else may have been saved while the AI was writing.
    const now = await findOr404(id)
    const merge = (old = {}) => ({ ...old, ...Object.fromEntries(Object.entries(written).map(([s, f]) => [s, { ...old[s], ...f }])), ...(sets && { colours: mergeColours(old.colours, sets) }) })
    now.set({ generated: merge(now.generated), content: merge(now.content), provider, model, ...(whole ? { textKey } : {}) })
    await now.save()
    return now
  })
}
