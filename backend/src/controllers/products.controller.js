import Product from '../models/Product.js'
import Catalogue from '../models/Catalogue.js'
import CatalogueImage from '../models/CatalogueImage.js'
import AccountCatalogue from '../models/AccountCatalogue.js'
import ApiError from '../utils/ApiError.js'
import { photoUrl } from '../services/image.service.js'
import {
  assertSkuFree,
  createProductWithCatalogue,
  defined,
  deleteCatalogueCompletely,
  escapeRegex,
  hasListings,
} from '../services/catalogue.service.js'
import { readinessProblems } from '../validators/catalogue.schemas.js'

const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  name: { name: 1 },
  'price-low': { price: 1 },
  'price-high': { price: -1 },
}

async function withCatalogueInfo(products) {
  const ids = products.map((p) => p._id)
  const [cats, listings] = await Promise.all([
    Catalogue.find({ product: { $in: ids } }).populate('coverImage'),
    AccountCatalogue.find({ product: { $in: ids } }),
  ])
  const catByProduct = new Map(cats.map((c) => [c.product.toString(), c]))
  const listingsByProduct = Map.groupBy(listings, (l) => l.product.toString())
  return products.map((p) => {
    const c = catByProduct.get(p._id.toString())
    return {
      ...p.toPublic(),
      catalogue: c
        ? {
            id: c._id.toString(),
            catalogueCode: c.catalogueCode,
            status: c.status,
            imageCount: c.imageCount,
            coverThumbUrl: c.coverImage ? photoUrl(c.coverImage.thumbName) : null,
          }
        : null,
      listings: (listingsByProduct.get(p._id.toString()) || []).map((l) => l.toPublic()),
    }
  })
}

// GET /api/products?q=&fabric=&listed=yes|no&sort=&page=&limit=
export async function list(req, res) {
  const { q, fabric, listed, sort, page, limit } = req.validQuery
  const filter = {}
  if (fabric) filter.fabric = fabric
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i')
    filter.$or = [{ name: re }, { sku: re }, { productCode: re }, { colour: re }]
  }
  if (listed) {
    const live = await AccountCatalogue.find({ status: 'Uploaded', product: { $ne: null } }).distinct('product')
    filter._id = listed === 'yes' ? { $in: live } : { $nin: live }
  }
  const [products, total, fabrics] = await Promise.all([
    Product.find(filter).sort(SORTS[sort]).collation({ locale: 'en' }).skip((page - 1) * limit).limit(limit),
    Product.countDocuments(filter),
    Product.distinct('fabric'),
  ])
  res.json({
    products: await withCatalogueInfo(products),
    total,
    page,
    limit,
    fabrics: fabrics.filter(Boolean).sort(),
  })
}

// GET /api/products/:id
export async function getOne(req, res) {
  const p = await Product.findById(req.params.id)
  if (!p) throw ApiError.notFound('Product not found.')
  const [product] = await withCatalogueInfo([p])
  res.json({ product })
}

// POST /api/products  → creates the product and its Draft catalogue
export async function create(req, res) {
  const cat = await createProductWithCatalogue({ product: req.body }, req.user)
  const [product] = await withCatalogueInfo([cat.product])
  res.status(201).json({ product })
}

// PATCH /api/products/:id
export async function update(req, res) {
  const p = await Product.findById(req.params.id)
  if (!p) throw ApiError.notFound('Product not found.')
  const changes = req.body
  if (changes.sku && changes.sku !== p.sku) {
    if (await hasListings({ product: p._id })) {
      const message = 'This SKU is already used in seller account listings, so it can no longer be changed.'
      throw ApiError.conflict(message, { sku: message })
    }
    await assertSkuFree(changes.sku, p._id)
  }
  const price = changes.price !== undefined ? changes.price : p.price
  const mrp = changes.mrp !== undefined ? changes.mrp : p.mrp
  if (price != null && mrp != null && price > mrp) {
    throw ApiError.badRequest('Selling price cannot be more than MRP', { price: 'Selling price cannot be more than MRP' })
  }
  p.set(defined(changes))
  await p.save()

  // Keep the catalogue's Ready status honest after an edit.
  const cat = await Catalogue.findOne({ product: p._id })
  if (cat?.status === 'Ready') {
    const count = await CatalogueImage.countDocuments({ catalogue: cat._id })
    if (Object.keys(readinessProblems(p, count)).length) {
      cat.status = 'Draft'
      await cat.save()
    }
  }
  const [product] = await withCatalogueInfo([p])
  res.json({ product })
}

async function deleteProduct(p) {
  if (await hasListings({ product: p._id })) {
    throw ApiError.conflict(`${p.productCode} is listed in seller accounts, so it can't be deleted.`)
  }
  const cat = await Catalogue.findOne({ product: p._id })
  if (cat && !['Draft', 'Ready'].includes(cat.status)) {
    throw ApiError.conflict(`${p.productCode}'s catalogue is ${cat.status}, so it can't be deleted.`)
  }
  if (cat) await deleteCatalogueCompletely(cat)
  else await Product.deleteOne({ _id: p._id })
}

// DELETE /api/products/:id  (also deletes its catalogue and images; refused once listed in any account)
export async function remove(req, res) {
  const p = await Product.findById(req.params.id)
  if (!p) throw ApiError.notFound('Product not found.')
  await deleteProduct(p)
  res.json({ ok: true })
}

// POST /api/products/bulk  { action: 'delete', ids }
export async function bulk(req, res) {
  const ids = [...new Set(req.body.ids)]
  const products = await Product.find({ _id: { $in: ids } })
  const byId = new Map(products.map((p) => [p._id.toString(), p]))
  const results = []
  for (const id of ids) {
    const p = byId.get(id)
    if (!p) {
      results.push({ id, ok: false, message: 'Not found.' })
      continue
    }
    try {
      await deleteProduct(p)
      results.push({ id, ok: true, message: `${p.productCode} deleted.` })
    } catch (err) {
      if (!(err instanceof ApiError)) throw err
      results.push({ id, ok: false, message: err.message })
    }
  }
  const done = results.filter((r) => r.ok).length
  res.json({ action: 'delete', done, failed: results.length - done, results })
}
