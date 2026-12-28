import CatalogueDraft from '../models/CatalogueDraft.js'
import ApiError from '../utils/ApiError.js'
import { MAX_DRAFTS } from '../validators/draft.schemas.js'

async function findOr404(id) {
  const d = await CatalogueDraft.findById(id)
  if (!d) throw ApiError.notFound('Draft not found. It may have been deleted on another computer.')
  return d
}

// GET /api/catalogue-drafts  — newest first, without their contents.
export async function list(_req, res) {
  const drafts = await CatalogueDraft.find().select('-state').sort({ updatedAt: -1 }).limit(MAX_DRAFTS)
  res.json({ drafts: drafts.map((d) => d.toPublic()) })
}

// GET /api/catalogue-drafts/:id
export async function getOne(req, res) {
  res.json({ draft: (await findOr404(req.params.id)).toPublic({ withState: true }) })
}

// POST /api/catalogue-drafts
export async function create(req, res) {
  if ((await CatalogueDraft.countDocuments()) >= MAX_DRAFTS) {
    throw ApiError.badRequest(`You have ${MAX_DRAFTS} drafts. Delete one you no longer need, then save again.`)
  }
  const d = await CatalogueDraft.create({ ...req.body, createdBy: req.user._id })
  res.status(201).json({ draft: d.toPublic() })
}

// PUT /api/catalogue-drafts/:id  — the same draft saved again (never a second copy).
export async function update(req, res) {
  const d = await findOr404(req.params.id)
  d.name = req.body.name
  d.state = req.body.state
  d.summary = req.body.summary
  d.markModified('state')
  await d.save()
  res.json({ draft: d.toPublic() })
}

// DELETE /api/catalogue-drafts/:id
export async function remove(req, res) {
  const d = await findOr404(req.params.id)
  await d.deleteOne()
  res.json({ ok: true })
}
