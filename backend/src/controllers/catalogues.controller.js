import Product from '../models/Product.js'
import Catalogue from '../models/Catalogue.js'
import CatalogueImage from '../models/CatalogueImage.js'
import AccountCatalogue from '../models/AccountCatalogue.js'
import ApiError from '../utils/ApiError.js'
import {
  assertSkuFree,
  changeStatus,
  createProductWithCatalogue,
  defined,
  deleteCatalogueCompletely,
  duplicateCatalogue,
  escapeRegex,
  hasListings,
  loadCatalogueDetail,
  serializeCatalogue,
} from '../services/catalogue.service.js'
import { CATALOGUE_STATUSES, readinessProblems } from '../validators/catalogue.schemas.js'
import { bulkCreate, templateCsv } from '../services/bulkCreate.service.js'

const SORTS = {
  updated: { updatedAt: -1 },
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
}

// GET /api/catalogues?q=&status=&account=&fabric=&page=&limit=&sort=
// Returns one page of catalogues plus a count per status (for the status tabs), using the same search/filters.
export async function list(req, res) {
  const { q, status, account, fabric, page, limit, sort } = req.validQuery
  const base = {}

  const productFilter = {}
  if (fabric) productFilter.fabric = fabric
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i')
    productFilter.$or = [{ name: re }, { sku: re }, { productCode: re }, { colour: re }]
  }
  if (Object.keys(productFilter).length) {
    const ids = await Product.find(productFilter).distinct('_id')
    if (q && !fabric) {
      base.$or = [{ product: { $in: ids } }, { catalogueCode: new RegExp(escapeRegex(q), 'i') }]
    } else {
      base.product = { $in: ids }
    }
  }
  if (account) {
    base._id = { $in: await AccountCatalogue.find({ account, catalogue: { $ne: null } }).distinct('catalogue') }
  }

  const filter = status ? { ...base, status } : base
  let query = Catalogue.find(filter).populate('product').populate('coverImage')
  // Sorting by product name needs the products loaded first (fine for a few thousand catalogues).
  if (sort !== 'name') query = query.sort(SORTS[sort]).skip((page - 1) * limit).limit(limit)

  const [docs, total, statusAgg] = await Promise.all([
    query,
    Catalogue.countDocuments(filter),
    Catalogue.aggregate([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ])

  let pageDocs = docs.filter((c) => c.product)
  if (sort === 'name') {
    pageDocs = pageDocs.sort((a, b) => a.product.name.localeCompare(b.product.name)).slice((page - 1) * limit, page * limit)
  }

  const listings = await AccountCatalogue.find({ catalogue: { $in: pageDocs.map((c) => c._id) } })
  const byCat = Map.groupBy(listings, (l) => l.catalogue.toString())

  const counts = Object.fromEntries(CATALOGUE_STATUSES.map((s) => [s, 0]))
  for (const { _id, n } of statusAgg) counts[_id] = n
  counts.All = Object.values(counts).reduce((a, b) => a + b, 0)

  res.json({
    catalogues: pageDocs.map((c) =>
      serializeCatalogue(c, { listings: byCat.get(c._id.toString()) || [], cover: c.coverImage || undefined }),
    ),
    total,
    page,
    limit,
    counts,
  })
}

// GET /api/catalogues/:id  (with product, images and account listings)
export async function getOne(req, res) {
  const { json } = await loadCatalogueDetail(req.params.id)
  res.json({ catalogue: json })
}

// POST /api/catalogues  { product: {...}, marketplaceAttributes?, notes?, status? }
// Always saved as Draft first: a catalogue needs images before it can be Ready, and images need its ID.
export async function create(req, res) {
  const cat = await createProductWithCatalogue(req.body, req.user)
  const { json } = await loadCatalogueDetail(cat._id)
  res.status(201).json({ catalogue: json })
}

// PATCH /api/catalogues/:id  { product?, marketplaceAttributes?, notes?, status? }
export async function update(req, res) {
  const cat = await Catalogue.findById(req.params.id).populate('product')
  if (!cat || !cat.product) throw ApiError.notFound('Catalogue not found.')
  const product = cat.product
  const { product: changes, marketplaceAttributes, notes, status } = req.body

  if (changes) {
    if (changes.sku && changes.sku !== product.sku) {
      if (await hasListings({ product: product._id })) {
        const message = 'This SKU is already used in seller account listings, so it can no longer be changed.'
        throw ApiError.conflict(message, { sku: message })
      }
      await assertSkuFree(changes.sku, product._id)
    }
    if (changes.price !== undefined || changes.mrp !== undefined) {
      const price = changes.price !== undefined ? changes.price : product.price
      const mrp = changes.mrp !== undefined ? changes.mrp : product.mrp
      if (price != null && mrp != null && price > mrp) {
        throw ApiError.badRequest('Selling price cannot be more than MRP', { price: 'Selling price cannot be more than MRP' })
      }
    }
    product.set(defined(changes))
    await product.validate()
  }
  if (marketplaceAttributes) {
    cat.marketplaceAttributes = {
      flipkart: marketplaceAttributes.flipkart ?? cat.marketplaceAttributes?.flipkart ?? {},
      meesho: marketplaceAttributes.meesho ?? cat.marketplaceAttributes?.meesho ?? {},
    }
    cat.markModified('marketplaceAttributes')
  }
  if (notes !== undefined) cat.notes = notes

  let note = null
  if (status) {
    await changeStatus(cat, product, status)
  } else if (cat.status === 'Ready') {
    // An edit that removes required details moves a Ready catalogue back to Draft instead of failing.
    const count = await CatalogueImage.countDocuments({ catalogue: cat._id })
    if (Object.keys(readinessProblems(product, count)).length) {
      cat.status = 'Draft'
      note = 'Some required details are now missing, so the catalogue was moved back to Draft.'
    }
  }

  await product.save()
  cat.markModified('updatedAt')
  cat.updatedAt = new Date()
  await cat.save()
  const { json } = await loadCatalogueDetail(cat._id)
  res.json({ catalogue: json, ...(note ? { note } : {}) })
}

// POST /api/catalogues/:id/duplicate  → new Draft copy with a "-COPY" SKU and copies of the images
export async function duplicate(req, res) {
  const source = await Catalogue.findById(req.params.id).populate('product')
  if (!source || !source.product) throw ApiError.notFound('Catalogue not found.')
  const copy = await duplicateCatalogue(source, req.user)
  const { json } = await loadCatalogueDetail(copy._id)
  res.status(201).json({ catalogue: json })
}

// DELETE /api/catalogues/:id  (drafts only; also deletes its product and images)
export async function remove(req, res) {
  const cat = await Catalogue.findById(req.params.id)
  if (!cat) throw ApiError.notFound('Catalogue not found.')
  if (cat.status !== 'Draft') throw ApiError.conflict(`${cat.catalogueCode} is ${cat.status}. Only drafts can be deleted.`)
  await deleteCatalogueCompletely(cat)
  res.json({ ok: true })
}

// POST /api/catalogues/bulk  { action: 'delete' | 'mark-ready' | 'mark-draft' | 'duplicate', ids: [...] }
// Each catalogue is handled on its own; one that can't be changed doesn't stop the others.
export async function bulk(req, res) {
  const { action, ids } = req.body
  const cats = await Catalogue.find({ _id: { $in: ids } }).populate('product')
  const byId = new Map(cats.map((c) => [c._id.toString(), c]))
  const results = []

  for (const id of [...new Set(ids)]) {
    const cat = byId.get(id)
    if (!cat || !cat.product) {
      results.push({ id, ok: false, message: 'Not found.' })
      continue
    }
    const label = cat.catalogueCode
    try {
      if (action === 'delete') {
        if (cat.status !== 'Draft') throw ApiError.conflict(`${label} is ${cat.status}. Only drafts can be deleted.`)
        await deleteCatalogueCompletely(cat)
        results.push({ id, ok: true, message: `${label} deleted.` })
      } else if (action === 'mark-ready' || action === 'mark-draft') {
        await changeStatus(cat, cat.product, action === 'mark-ready' ? 'Ready' : 'Draft')
        await cat.save()
        results.push({ id, ok: true, message: `${label} is now ${cat.status}.` })
      } else if (action === 'duplicate') {
        const copy = await duplicateCatalogue(cat, req.user)
        results.push({ id, ok: true, message: `${label} copied to ${copy.catalogueCode}.`, newId: copy._id.toString() })
      }
    } catch (err) {
      if (!(err instanceof ApiError)) throw err
      results.push({ id, ok: false, message: err.message })
    }
  }

  const done = results.filter((r) => r.ok).length
  res.json({ action, done, failed: results.length - done, results })
}

// GET /api/catalogues/bulk-create/template  → CSV with every column and one example row
export async function bulkTemplate(_req, res) {
  res.set('Content-Type', 'text/csv; charset=utf-8')
  res.set('Content-Disposition', 'attachment; filename="catalogue-bulk-create-template.csv"')
  res.send(templateCsv())
}

// POST /api/catalogues/bulk-create?dryRun=true  (multipart/form-data, field "file": a .csv)
// dryRun only checks the rows. Without it, every valid row becomes a product + Draft catalogue.
export async function bulkCreateFromCsv(req, res) {
  if (!req.file) throw ApiError.badRequest('Choose a CSV file to upload.')
  const dryRun = ['true', '1', 'yes'].includes(String(req.query.dryRun || req.body?.dryRun || '').toLowerCase())
  const result = await bulkCreate(req.file.buffer, { dryRun, user: req.user })
  res.status(dryRun || !result.created ? 200 : 201).json(result)
}
