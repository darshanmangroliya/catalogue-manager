import SareeCategory from '../models/SareeCategory.js'
import Product from '../models/Product.js'
import Counter from '../models/Counter.js'
import CatalogueBatch from '../models/CatalogueBatch.js'
import ApiError from '../utils/ApiError.js'

// The user's categories at the start. They are added once; after that the list is fully the user's own,
// so deleting one never brings it back.
export const STARTER_CATEGORIES = ['Jamdani', 'Jacquard (Banarasi Silk)', '3D']
const SEED_MARKER = 'seed:saree-categories'

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const sameName = (name) => new RegExp(`^${escapeRegex(name)}$`, 'i')

export async function seedStarterCategories(userId) {
  const marker = await Counter.findOneAndUpdate(
    { _id: SEED_MARKER },
    { $setOnInsert: { seq: 1 } },
    { upsert: true, returnDocument: 'before' },
  ).catch((err) => (err?.code === 11000 ? { seq: 1 } : Promise.reject(err)))
  if (marker) return // already seeded once
  for (const name of STARTER_CATEGORIES) {
    await SareeCategory.updateOne(
      { name: sameName(name) },
      { $setOnInsert: { name, createdBy: userId } },
      { upsert: true },
    ).catch((err) => { if (err?.code !== 11000) throw err })
  }
}

async function findOr404(id) {
  const cat = await SareeCategory.findById(id)
  if (!cat) throw ApiError.notFound('Category not found.')
  return cat
}

async function assertNameFree(name, exceptId) {
  const clash = await SareeCategory.findOne({ name: sameName(name), ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
  if (clash) {
    const message = `There is already a category called “${clash.name}”.`
    throw ApiError.conflict(message, { name: message })
  }
}

// How many sarees use a category: older products, plus sarees in catalogues made with the new creator.
// Products made from New Catalogue sarees are left out of the first count: their catalogue rows are counted.
async function usageFor(id) {
  const [products, batches] = await Promise.all([
    Product.countDocuments({ sareeCategory: id, origin: { $ne: 'newCatalogue' } }),
    CatalogueBatch.aggregate([{ $match: { category: id } }, { $project: { n: { $size: '$rows' } } }, { $group: { _id: null, n: { $sum: '$n' } } }]),
  ])
  return products + (batches[0]?.n || 0)
}

// GET /api/saree-categories
export async function list(req, res) {
  await seedStarterCategories(req.user._id)
  const cats = await SareeCategory.find().collation({ locale: 'en', strength: 2 }).sort({ name: 1 })
  const counts = await Product.aggregate([
    { $match: { sareeCategory: { $in: cats.map((c) => c._id) }, origin: { $ne: 'newCatalogue' } } },
    { $group: { _id: '$sareeCategory', n: { $sum: 1 } } },
  ])
  const batchCounts = await CatalogueBatch.aggregate([
    { $match: { category: { $in: cats.map((c) => c._id) } } },
    { $group: { _id: '$category', n: { $sum: { $size: '$rows' } } } },
  ])
  const byId = new Map(counts.map((c) => [String(c._id), c.n]))
  for (const c of batchCounts) byId.set(String(c._id), (byId.get(String(c._id)) || 0) + c.n)
  res.json({ categories: cats.map((c) => c.toPublic({ productCount: byId.get(String(c._id)) || 0 })) })
}

// GET /api/saree-categories/:id
export async function getOne(req, res) {
  const cat = await findOr404(req.params.id)
  res.json({ category: cat.toPublic({ productCount: await usageFor(cat._id) }) })
}

// POST /api/saree-categories
export async function create(req, res) {
  await assertNameFree(req.body.name)
  const cat = await SareeCategory.create({ ...req.body, createdBy: req.user._id })
  res.status(201).json({ category: cat.toPublic({ productCount: 0 }) })
}

// PATCH /api/saree-categories/:id
export async function update(req, res) {
  const cat = await findOr404(req.params.id)
  if (req.body.name && req.body.name.toLowerCase() !== cat.name.toLowerCase()) await assertNameFree(req.body.name, cat._id)
  cat.set(req.body)
  await cat.save()
  res.json({ category: cat.toPublic({ productCount: await usageFor(cat._id) }) })
}

// DELETE /api/saree-categories/:id
// A category that sarees already use can't be deleted (their details would be lost); hide it instead.
export async function remove(req, res) {
  const cat = await findOr404(req.params.id)
  const used = await usageFor(cat._id)
  if (used > 0) {
    throw ApiError.conflict(
      `“${cat.name}” is used by ${used} saree${used === 1 ? '' : 's'}, so it can't be deleted. Turn it off instead to hide it from new catalogues.`,
    )
  }
  await cat.deleteOne()
  res.json({ ok: true })
}
