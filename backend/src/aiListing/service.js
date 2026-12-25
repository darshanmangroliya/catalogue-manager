import crypto from 'node:crypto'
import AiListing from './models/AiListing.js'
import { askAi } from './providers/index.js'
import { analysisSchema, readAnalysis, readTarget, readText, SECTIONS, SELLER_ATTRIBUTES, textSchema } from './schemas.js'
import { ANALYSE_SYSTEM, analysePrompt, PROMPT_VERSION, WRITE_SYSTEM, writePrompt } from './prompts.js'
import { checkContent, cleanGenerated, detailsFrom } from './textRules.js'
import { loadBlockedWords, loadMeeshoWords } from '../controllers/meeshoWords.controller.js'
import { getCloudinaryConfig } from '../services/imageHosting.service.js'
import ApiError from '../utils/ApiError.js'

const hash = (v) => crypto.createHash('sha256').update(JSON.stringify([PROMPT_VERSION, v])).digest('hex')
const photosKeyOf = (photos, notes) => hash([photos.map((p) => [p.url, p.role]), notes])
// The details in a fixed order, so the same details always give the same fingerprint.
const textKeyOf = (attributes) => hash(Object.keys(attributes).sort().map((k) => [k, attributes[k].value.trim(), attributes[k].confirmed]))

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
    marketplace: d.marketplace,
    accountId: d.account ? String(d.account) : '',
    transfers: d.transfers.map((t) => ({ draftId: t.draftId, marketplace: t.marketplace, accountId: String(t.account), at: t.at })),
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
  if (!cfg || photos.some((p) => !p.url.startsWith(base))) throw ApiError.badRequest('Upload the photos on this page. Links to photos on other websites are not used.')
  return Promise.all(photos.map(async (p) => {
    let res
    try {
      res = await fetch(`${base}c_limit,w_1024,h_1024,q_auto,f_jpg/${p.url.slice(base.length)}`, { signal: AbortSignal.timeout(30000) })
    } catch { /* handled below */ }
    if (!res?.ok) throw ApiError.badRequest("A photo could not be opened from Cloudinary. Check your internet connection, or remove the photo and add it again.")
    return { mimeType: 'image/jpeg', data: Buffer.from(await res.arrayBuffer()).toString('base64') }
  }))
}

/** Looks at the photos (or reuses the saved result for the same photos and description) and returns the listing with its details. */
export function analyse({ id, photos, notes, fresh }, user) {
  const photosKey = photosKeyOf(photos, notes)
  return once(`analyse:${id || ''}:${photosKey}`, async () => {
    const d = id ? await findOr404(id) : new AiListing({ createdBy: user._id, photosKey })
    let found = fresh ? null : await AiListing.findOne({ photosKey, analysis: { $ne: null } }).sort({ updatedAt: -1 }).lean()
    if (!found) {
      const { data, provider, model } = await askAi({
        system: ANALYSE_SYSTEM,
        prompt: analysePrompt(photos, notes),
        images: await loadPhotos(photos),
        schema: analysisSchema(Boolean(notes)),
        check: readAnalysis,
      })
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

/** Writes the asked parts from the confirmed details. Other parts, with your edits, stay as they are. */
export function generate(id, { attributes, content, targets, fresh }) {
  const textKey = textKeyOf(attributes)
  const list = [...new Set(targets)].sort()
  return once(`write:${id}:${list.join()}:${textKey}`, async () => {
    const d = await findOr404(id)
    const all = SECTIONS.every((s) => list.includes(s))
    d.set({ attributes, content: { ...d.content, ...content } })
    // Nothing changed since the full text was written: no need to ask again.
    if (all && !fresh && d.textKey === textKey && SECTIONS.every((s) => d.content[s])) {
      await d.save()
      return d
    }
    const wanted = list.map(readTarget)
    const context = await rules(attributes)
    // Your edits are saved before asking, so a reached limit never loses them.
    await d.save()
    const { data, provider, model } = await askAi({
      system: WRITE_SYSTEM,
      prompt: writePrompt({ ...context, targets: wanted, current: d.content }),
      schema: textSchema(wanted),
      check: (raw) => readText(raw, wanted),
    })
    const written = cleanGenerated(data, context)
    // Read again: something else may have been saved while the AI was writing.
    const now = await findOr404(id)
    const merge = (old = {}) => ({ ...old, ...Object.fromEntries(Object.entries(written).map(([s, f]) => [s, { ...old[s], ...f }])) })
    now.set({ generated: merge(now.generated), content: merge(now.content), provider, model, ...(all ? { textKey } : {}) })
    await now.save()
    return now
  })
}
