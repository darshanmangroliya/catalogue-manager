import Product from '../models/Product.js'
import Catalogue from '../models/Catalogue.js'
import CatalogueImage from '../models/CatalogueImage.js'
import AccountCatalogue from '../models/AccountCatalogue.js'
import DuplicateDecision from '../models/DuplicateDecision.js'
import { nextSequence } from '../models/Counter.js'
import ApiError from '../utils/ApiError.js'
import { MIN_READY_IMAGES, readinessProblems } from '../validators/catalogue.schemas.js'
import { copyImageFiles, removeCatalogueFolder, removeImageFiles } from './image.service.js'

export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Zod leaves out fields that weren't sent; drop explicit undefineds too so a partial update never wipes a field.
export function defined(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined).map(([k, v]) => [k, defined(v)]))
}

export const productCode = async () => `PRD-${await nextSequence('product', 1000)}`
export const catalogueCode = async () => `CAT-${await nextSequence('catalogue', 2000)}`

export async function assertSkuFree(sku, exceptProductId) {
  const clash = await Product.findOne({ sku: sku.toUpperCase(), ...(exceptProductId ? { _id: { $ne: exceptProductId } } : {}) })
  if (clash) {
    const message = `SKU ${clash.sku} is already used by ${clash.productCode} (${clash.name}).`
    throw ApiError.conflict(message, { sku: message })
  }
}

// A product that is (or was) listed in a seller account keeps its SKU and can't be deleted here,
// because the SKU is how the app recognises that listing.
export const hasListings = (filter) => AccountCatalogue.exists(filter)

export function serializeCatalogue(cat, { product, images, listings = [], cover } = {}) {
  const p = product || cat.product
  const imageCount = images ? images.length : cat.imageCount
  const problems = readinessProblems(p, imageCount)
  const coverImg = cover || images?.[0]
  return {
    id: cat._id.toString(),
    catalogueCode: cat.catalogueCode,
    status: cat.status,
    product: p?.toPublic ? p.toPublic() : null,
    marketplaceAttributes: {
      flipkart: cat.marketplaceAttributes?.flipkart || {},
      meesho: cat.marketplaceAttributes?.meesho || {},
    },
    notes: cat.notes,
    imageCount,
    coverImage: coverImg ? { id: coverImg._id.toString(), url: `/api/uploads/${coverImg.fileName}`, thumbUrl: `/api/uploads/${coverImg.thumbName}` } : null,
    ...(images ? { images: images.map((i) => i.toPublic()) } : {}),
    listings: listings.map((l) => l.toPublic()),
    readiness: { ready: Object.keys(problems).length === 0, problems },
    duplicatedFrom: cat.duplicatedFrom ? cat.duplicatedFrom.toString() : null,
    createdAt: cat.createdAt,
    updatedAt: cat.updatedAt,
  }
}

export async function loadCatalogueDetail(id) {
  const cat = await Catalogue.findById(id).populate('product')
  if (!cat || !cat.product) throw ApiError.notFound('Catalogue not found.')
  const [images, listings] = await Promise.all([
    CatalogueImage.find({ catalogue: cat._id }).sort({ position: 1, createdAt: 1 }),
    AccountCatalogue.find({ catalogue: cat._id }).sort({ marketplace: 1, createdAt: 1 }),
  ])
  return { cat, images, listings, json: serializeCatalogue(cat, { images, listings }) }
}

/** Creates the central product and its catalogue together. Undoes the product if the catalogue can't be saved. */
export async function createProductWithCatalogue({ product: data, marketplaceAttributes, notes, status = 'Draft' }, user) {
  await assertSkuFree(data.sku)
  if (status === 'Ready') {
    const problems = readinessProblems(data, 0)
    throw ApiError.badRequest(`Not ready yet: ${Object.values(problems)[0]}. Save as a draft, add images, then mark it Ready.`, problems)
  }
  const product = await Product.create({ ...defined(data), productCode: await productCode(), createdBy: user?._id })
  try {
    const cat = await Catalogue.create({
      catalogueCode: await catalogueCode(),
      product: product._id,
      status: 'Draft',
      marketplaceAttributes: marketplaceAttributes || {},
      notes: notes ?? null,
      createdBy: user?._id,
    })
    // Assigning the product document to `cat.product` only keeps its ID, so load it properly.
    await cat.populate('product')
    return cat
  } catch (err) {
    await Product.deleteOne({ _id: product._id })
    throw err
  }
}

/** Re-numbers image positions 0..n-1, updates the catalogue's count and cover, and returns the images. */
export async function refreshImages(cat) {
  const images = await CatalogueImage.find({ catalogue: cat._id }).sort({ position: 1, createdAt: 1 })
  const ops = images
    .map((img, i) => (img.position === i ? null : { updateOne: { filter: { _id: img._id }, update: { position: i } } }))
    .filter(Boolean)
  if (ops.length) await CatalogueImage.bulkWrite(ops)
  images.forEach((img, i) => (img.position = i))

  cat.imageCount = images.length
  cat.coverImage = images[0]?._id || null
  let demoted = false
  if (cat.status === 'Ready' && images.length < MIN_READY_IMAGES) {
    cat.status = 'Draft'
    demoted = true
  }
  await Catalogue.updateOne({ _id: cat._id }, { imageCount: cat.imageCount, coverImage: cat.coverImage, status: cat.status, updatedAt: new Date() })
  return { images, demoted }
}

/** Draft ⇄ Ready. Ready is allowed only when every required field and at least 3 images are present. */
export async function changeStatus(cat, product, status) {
  if (status === cat.status) return
  if (!['Draft', 'Ready'].includes(cat.status)) {
    throw ApiError.conflict(`${cat.catalogueCode} is ${cat.status}. Only Draft and Ready catalogues can change status here.`)
  }
  if (status === 'Ready') {
    const count = await CatalogueImage.countDocuments({ catalogue: cat._id })
    const problems = readinessProblems(product, count)
    if (Object.keys(problems).length) {
      throw ApiError.badRequest(`${cat.catalogueCode} is not ready yet: ${Object.values(problems)[0]}.`, problems)
    }
  }
  cat.status = status
}

/** Deletes a catalogue, its product, image records and image files. Refuses if any account listing exists. */
export async function deleteCatalogueCompletely(cat) {
  if (await hasListings({ $or: [{ catalogue: cat._id }, { product: cat.product?._id || cat.product }] })) {
    throw ApiError.conflict(`${cat.catalogueCode} has seller account listings, so it can't be deleted.`)
  }
  await CatalogueImage.deleteMany({ catalogue: cat._id })
  await DuplicateDecision.deleteMany({ $or: [{ catalogue: cat._id }, { matchKey: `catalogue:${cat._id}` }] })
  await Catalogue.deleteOne({ _id: cat._id })
  await Product.deleteOne({ _id: cat.product?._id || cat.product })
  await removeCatalogueFolder(cat._id)
}

async function freeCopySku(sku) {
  const base = sku.slice(0, 44)
  for (let n = 1; n < 100; n++) {
    const candidate = `${base}-COPY${n === 1 ? '' : n}`
    if (!(await Product.exists({ sku: candidate }))) return candidate
  }
  throw ApiError.conflict('Could not find a free SKU for the copy. Rename some older copies first.')
}

/** Copies a catalogue into a new Draft with a new product, a "-COPY" SKU and copies of its images. */
export async function duplicateCatalogue(source, user) {
  const src = source.product?.toObject ? source.product : await Product.findById(source.product)
  if (!src) throw ApiError.notFound('The original product no longer exists.')
  const data = src.toObject()
  for (const k of ['_id', 'productCode', 'createdAt', 'updatedAt', '__v', 'createdBy']) delete data[k]
  data.sku = await freeCopySku(src.sku)
  data.name = `${src.name} (Copy)`.slice(0, 150)

  const cat = await createProductWithCatalogue(
    { product: data, marketplaceAttributes: source.toObject().marketplaceAttributes, notes: source.notes },
    user,
  )
  cat.duplicatedFrom = source._id
  await cat.save()

  const images = await CatalogueImage.find({ catalogue: source._id }).sort({ position: 1 })
  const copied = []
  try {
    for (const img of images) {
      const files = await copyImageFiles(img, cat._id)
      const o = img.toObject()
      for (const k of ['_id', 'createdAt', 'updatedAt', '__v']) delete o[k]
      copied.push(await CatalogueImage.create({ ...o, ...files, catalogue: cat._id, product: cat.product._id }))
    }
  } catch (err) {
    await Promise.all(copied.map(removeImageFiles))
    await deleteCatalogueCompletely(cat)
    throw err
  }
  await refreshImages(cat)
  return cat
}
