import AccountCatalogue from '../models/AccountCatalogue.js'
import CatalogueBatch from '../models/CatalogueBatch.js'
import PlatformTemplate from '../models/PlatformTemplate.js'
import SareeCategory from '../models/SareeCategory.js'
import SellerAccount from '../models/SellerAccount.js'
import { nextSequence } from '../models/Counter.js'
import ApiError from '../utils/ApiError.js'
import { fromMap, toMap } from '../utils/mapKeys.js'
import { buildFile, checkRows, findDuplicates, skuKey } from '../services/catalogueBuilder.service.js'
import { hostImage } from '../services/imageHosting.service.js'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

async function loadContext({ templateId, accountId, categoryId }, { withFile = false } = {}) {
  const [template, account, category] = await Promise.all([
    PlatformTemplate.findById(templateId).select(withFile ? '+file' : ''),
    SellerAccount.findById(accountId),
    SareeCategory.findById(categoryId),
  ])
  if (!template) throw ApiError.badRequest('Choose a platform template.', { templateId: 'Choose a template' })
  if (!account) throw ApiError.badRequest('Choose a seller account.', { accountId: 'Choose an account' })
  if (!category) throw ApiError.badRequest('Choose a saree category.', { categoryId: 'Choose a category' })
  if (account.marketplace !== template.marketplace) {
    throw ApiError.badRequest(`${account.label} is a ${account.marketplace} account, but this is a ${template.marketplace} template.`)
  }
  if (account.status !== 'active') throw ApiError.badRequest(`${account.label} is switched off. Turn it on in Seller Accounts first.`)
  const preset = category.presets.find((p) => String(p.template) === String(template._id))
  const sources = { accountValues: fromMap(account.listingDefaults), categoryValues: fromMap(preset?.values) }
  return { template, account, category, sources }
}

async function runChecks(body) {
  const ctx = await loadContext(body)
  const problems = checkRows(ctx.template, ctx.sources, body.rows)
  const duplicates = await findDuplicates(body.rows)
  return { ctx, problems, duplicates, ok: problems.length === 0 && duplicates.length === 0 }
}

// POST /api/catalogue-builder/check  — the Save button: checks everything, makes nothing.
export async function check(req, res) {
  const { problems, duplicates, ok } = await runChecks(req.body)
  res.json({ ok, problems, duplicates })
}

const safeName = (s) => s.replace(/[^a-z0-9 _-]+/gi, '').trim().replace(/\s+/g, '-')

function serializeBatch(b, { account, category, template } = {}) {
  const acc = account || b.account
  const cat = category || b.category
  const tpl = template || b.template
  return {
    id: String(b._id),
    batchCode: b.batchCode,
    marketplace: b.marketplace,
    account: acc?.label ? { id: String(acc._id), label: acc.label, storeName: acc.storeName } : { id: String(b.account) },
    category: cat?.name ? { id: String(cat._id), name: cat.name } : { id: String(b.category) },
    template: tpl?.name ? { id: String(tpl._id), name: tpl.name } : { id: String(b.template) },
    fileName: b.fileName,
    rows: b.rows.map((r) => ({ sku: r.sku, productName: r.productName, price: r.price, mrp: r.mrp, images: r.images, extra: fromMap(r.extra) })),
    createdAt: b.createdAt,
  }
}

// POST /api/catalogue-builder/generate  — checks again, and only if all is clear makes the file.
export async function generate(req, res) {
  const { problems, duplicates, ok } = await runChecks(req.body)
  if (!ok) {
    return res.status(409).json({
      error: { message: duplicates.length ? 'Some SKUs or photos already exist. Nothing was made; fix them and save again.' : 'Some details are missing or not allowed. Nothing was made.' },
      problems,
      duplicates,
    })
  }
  const { template, account, category, sources } = await loadContext(req.body, { withFile: true })
  let file
  try {
    file = await buildFile(template, template.file, sources, req.body.rows)
  } catch (err) {
    throw ApiError.badRequest(err.message)
  }
  const batchCode = `NC-${await nextSequence('catalogue-batch', 3000)}`
  const fileName = `${safeName(`${batchCode} ${account.label} ${category.name}`)}.xlsx`
  const batch = await CatalogueBatch.create({
    batchCode,
    marketplace: template.marketplace,
    account: account._id,
    category: category._id,
    template: template._id,
    rows: req.body.rows.map((r) => ({ ...r, skuKey: skuKey(r.sku), extra: toMap(r.extra) })),
    fileName,
    file,
    createdBy: req.user._id,
  })
  // Record each saree as a listing of the account, so future duplicate checks see it.
  await AccountCatalogue.insertMany(
    req.body.rows.map((r) => ({ account: account._id, marketplace: account.marketplace, sellerSku: r.sku, sellerSkuKey: skuKey(r.sku), title: r.productName, status: 'Pending', source: 'app' })),
  )
  res.status(201).json({ batch: serializeBatch(batch, { account, category, template }) })
}

// GET /api/catalogue-builder/batches
export async function listBatches(_req, res) {
  const batches = await CatalogueBatch.find().sort({ createdAt: -1 }).limit(200)
    .populate('account', 'label storeName').populate('category', 'name').populate('template', 'name')
  res.json({ batches: batches.map((b) => serializeBatch(b)) })
}

// GET /api/catalogue-builder/batches/:id/file
export async function downloadBatch(req, res) {
  const b = await CatalogueBatch.findById(req.params.id).select('+file')
  if (!b) throw ApiError.notFound('Catalogue not found.')
  res.attachment(b.fileName).type(XLSX).send(b.file)
}

// DELETE /api/catalogue-builder/batches/:id  — e.g. the marketplace rejected the file; frees its SKUs again.
export async function removeBatch(req, res) {
  const b = await CatalogueBatch.findById(req.params.id)
  if (!b) throw ApiError.notFound('Catalogue not found.')
  await AccountCatalogue.deleteMany({ account: b.account, source: 'app', catalogue: null, sellerSkuKey: { $in: b.rows.map((r) => r.skuKey) } })
  await b.deleteOne()
  res.json({ ok: true })
}

// POST /api/catalogue-builder/images (multipart: images[])  — uploads photos and returns their links.
export async function uploadImages(req, res) {
  if (!req.files?.length) throw ApiError.badRequest('Choose at least one photo.')
  const images = []
  for (const f of req.files) images.push(await hostImage(f.buffer, f.originalname))
  res.json({ images })
}
