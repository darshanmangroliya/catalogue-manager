import Catalogue from '../models/Catalogue.js'
import CatalogueImage from '../models/CatalogueImage.js'
import ApiError from '../utils/ApiError.js'
import { refreshImages } from '../services/catalogue.service.js'
import { processImage, removeImageFiles, saveImageFiles } from '../services/image.service.js'
import { MAX_IMAGES } from '../validators/catalogue.schemas.js'

async function findCatalogue(id) {
  const cat = await Catalogue.findById(id)
  if (!cat) throw ApiError.notFound('Catalogue not found.')
  return cat
}

const respond = (res, images, extra = {}, status = 200) =>
  res.status(status).json({ images: images.map((i) => i.toPublic()), ...extra })

// GET /api/catalogues/:id/images
export async function list(req, res) {
  const cat = await findCatalogue(req.params.id)
  const images = await CatalogueImage.find({ catalogue: cat._id }).sort({ position: 1, createdAt: 1 })
  respond(res, images)
}

// POST /api/catalogues/:id/images  (multipart/form-data, field "images", up to 8 files)
// Each file is checked and processed separately; a bad file is reported and the good ones are still saved.
export async function upload(req, res) {
  const cat = await findCatalogue(req.params.id)
  const files = req.files || []
  if (!files.length) throw ApiError.badRequest('Choose at least one image.')

  let count = await CatalogueImage.countDocuments({ catalogue: cat._id })
  const errors = []
  let added = 0

  // One at a time keeps memory use low on a home computer.
  for (const file of files) {
    const name = file.originalname || 'image'
    if (count >= MAX_IMAGES) {
      errors.push({ name, message: `${name}: a catalogue can have at most ${MAX_IMAGES} images.` })
      continue
    }
    let saved
    try {
      const processed = await processImage(file.buffer, name)
      if (await CatalogueImage.exists({ catalogue: cat._id, sha256: processed.sha256 })) {
        throw ApiError.conflict(`${name}: this image is already in the catalogue.`)
      }
      saved = await saveImageFiles(cat._id, processed)
      await CatalogueImage.create({
        catalogue: cat._id,
        product: cat.product,
        position: count + 1000, // put after existing images; refreshImages renumbers 0..n-1
        originalName: name.slice(0, 255),
        ...saved,
        mimeType: 'image/jpeg',
        width: processed.width,
        height: processed.height,
        size: processed.size,
        originalSize: processed.originalSize,
        sha256: processed.sha256,
        phash: processed.phash,
      })
      count++
      added++
    } catch (err) {
      if (saved) await removeImageFiles(saved)
      if (err?.code === 11000) errors.push({ name, message: `${name}: this image is already in the catalogue.` })
      else if (err instanceof ApiError) errors.push({ name, message: err.message })
      else throw err
    } finally {
      file.buffer = null
    }
  }

  const { images } = await refreshImages(cat)
  respond(res, images, { added, errors }, added ? 201 : 400)
}

// PUT /api/catalogues/:id/images/order  { imageIds: [...] } — the first one becomes the main image
export async function reorder(req, res) {
  const cat = await findCatalogue(req.params.id)
  const images = await CatalogueImage.find({ catalogue: cat._id })
  const ids = req.body.imageIds
  const known = new Set(images.map((i) => i._id.toString()))
  if (ids.length !== images.length || new Set(ids).size !== ids.length || !ids.every((id) => known.has(id))) {
    throw ApiError.badRequest('The image list is out of date. Reload the page and try again.')
  }
  await CatalogueImage.bulkWrite(ids.map((id, position) => ({ updateOne: { filter: { _id: id }, update: { position } } })))
  const { images: sorted } = await refreshImages(cat)
  respond(res, sorted)
}

// DELETE /api/catalogues/:id/images/:imageId
export async function remove(req, res) {
  const cat = await findCatalogue(req.params.id)
  const img = await CatalogueImage.findOne({ _id: req.params.imageId, catalogue: cat._id })
  if (!img) throw ApiError.notFound('Image not found.')
  await img.deleteOne()
  await removeImageFiles(img)
  const { images, demoted } = await refreshImages(cat)
  respond(res, images, demoted ? { note: 'Fewer than 3 images left, so the catalogue was moved back to Draft.', status: 'Draft' } : {})
}
