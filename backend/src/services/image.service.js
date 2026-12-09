import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import env, { paths } from '../config/env.js'
import ApiError from '../utils/ApiError.js'

// Image rules. Marketplaces reject small photos, so anything under 500 px on its shorter side is refused.
export const IMAGE_RULES = {
  formats: ['jpeg', 'png', 'webp'],
  mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  minSide: 500,
  maxSide: 2000, // larger photos are scaled down to fit 2000 × 2000 (enough for Flipkart and Meesho zoom)
  thumbWidth: 400,
  jpegQuality: 85,
}

sharp.cache(false) // don't keep files locked on Windows after processing

/**
 * Validates and processes one uploaded photo.
 * - checks it really is a JPG/PNG/WEBP by decoding it (the file extension is not trusted)
 * - rotates it upright using its EXIF data, then removes the metadata (GPS location, camera details)
 * - resizes to fit 2000 × 2000 and compresses to JPEG; makes a 400 px WEBP thumbnail
 * - computes a sha256 (exact copy) and a perceptual hash (looks the same)
 */
export async function processImage(buffer, originalName = 'image') {
  let meta
  try {
    meta = await sharp(buffer, { failOn: 'error' }).metadata()
  } catch {
    throw ApiError.badRequest(`${originalName}: this file is not a readable image.`)
  }
  if (!IMAGE_RULES.formats.includes(meta.format)) {
    throw ApiError.badRequest(`${originalName}: only JPG, PNG or WEBP images are allowed.`)
  }
  // EXIF orientations 5-8 swap width and height.
  const swap = meta.orientation >= 5
  const width = swap ? meta.height : meta.width
  const height = swap ? meta.width : meta.height
  if (Math.min(width, height) < IMAGE_RULES.minSide) {
    throw ApiError.badRequest(
      `${originalName}: too small (${width} × ${height} px). Use at least ${IMAGE_RULES.minSide} px on each side.`,
    )
  }

  const upright = sharp(buffer, { failOn: 'error' }).rotate()
  const { data: full, info } = await upright
    .clone()
    .resize({ width: IMAGE_RULES.maxSide, height: IMAGE_RULES.maxSide, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' }) // transparent PNG areas become white, as marketplaces expect
    .jpeg({ quality: IMAGE_RULES.jpegQuality, mozjpeg: true })
    .toBuffer({ resolveWithObject: true })
  const thumb = await upright
    .clone()
    .resize({ width: IMAGE_RULES.thumbWidth, withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .webp({ quality: 75 })
    .toBuffer()

  return {
    full,
    thumb,
    width: info.width,
    height: info.height,
    size: full.length,
    originalSize: buffer.length,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    phash: await perceptualHash(full),
  }
}

// 2-D DCT-II coefficients for an N-point transform, computed once.
const N = 32
const DCT = Array.from({ length: N }, (_, u) =>
  Float64Array.from({ length: N }, (_, x) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N)) * (u === 0 ? Math.SQRT1_2 : 1)),
)

/**
 * pHash: shrink to 32 × 32 greyscale, take the DCT, keep the 8 × 8 lowest frequencies and set one bit per
 * coefficient that is above their median. Visually identical photos (resized, recompressed, slightly
 * brightened) give hashes that differ in only a few of the 64 bits. Returned as 16 hex characters.
 */
export async function perceptualHash(buffer) {
  const px = await sharp(buffer).rotate().greyscale().resize(N, N, { fit: 'fill' }).raw().toBuffer()
  const coeffs = []
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let sum = 0
      for (let x = 0; x < N; x++) {
        const cu = DCT[u][x]
        for (let y = 0; y < N; y++) sum += cu * DCT[v][y] * px[x * N + y]
      }
      coeffs.push(sum)
    }
  }
  // The [0,0] term is overall brightness; leave it out of the median.
  const sorted = coeffs.slice(1).sort((a, b) => a - b)
  const median = (sorted[31] + sorted[32]) / 2
  let bits = 0n
  for (const c of coeffs) bits = (bits << 1n) | (c > median ? 1n : 0n)
  return bits.toString(16).padStart(16, '0')
}

/** Number of differing bits between two pHashes (0 = same picture, 10 or less = very likely the same). */
export function hammingDistance(a, b) {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`)
  let n = 0
  while (x) {
    n += Number(x & 1n)
    x >>= 1n
  }
  return n
}

// ---- Storage ---------------------------------------------------------------------------------------------
// On your own computer files live in <uploads>/catalogues/<catalogueId>/<random>.jpg (+ _thumb.webp), and the
// database stores the path relative to the uploads folder with forward slashes, so it works the same on Windows.
// With PHOTO_STORAGE=cloudinary (the hosted copy) the database stores the photo's https link on Cloudinary
// instead, because online hosts wipe their disk on every restart. A stored name that starts with https:// is a
// Cloudinary link; anything else is a file in the uploads folder.

export const isCloudPhoto = (name) => /^https:\/\//i.test(String(name || ''))

/** The address the browser loads a stored photo from. */
export const photoUrl = (name) => (isCloudPhoto(name) ? name : `/api/uploads/${name}`)

const catalogueDir = (catalogueId) => path.join(paths.uploads, 'catalogues', String(catalogueId))
const abs = (rel) => {
  const full = path.resolve(paths.uploads, rel)
  if (!full.startsWith(path.resolve(paths.uploads) + path.sep)) throw new Error('Image path is outside the uploads folder')
  return full
}

/** Uploads a processed photo to Cloudinary and returns its full-size and thumbnail links. */
export async function savePhotoToCloud(full, sha256, label) {
  const { uploadJpeg, cloudThumbUrl } = await import('./imageHosting.service.js')
  const fileName = await uploadJpeg(full, sha256, label)
  return { fileName, thumbName: cloudThumbUrl(fileName) }
}

export async function saveImageFiles(catalogueId, processed) {
  if (env.PHOTO_STORAGE === 'cloudinary') return savePhotoToCloud(processed.full, processed.sha256, 'Photo')
  const dir = catalogueDir(catalogueId)
  await fs.mkdir(dir, { recursive: true })
  const base = crypto.randomBytes(12).toString('hex')
  const fileName = `catalogues/${catalogueId}/${base}.jpg`
  const thumbName = `catalogues/${catalogueId}/${base}_thumb.webp`
  await fs.writeFile(abs(fileName), processed.full)
  await fs.writeFile(abs(thumbName), processed.thumb)
  return { fileName, thumbName }
}

export async function copyImageFiles(image, toCatalogueId) {
  // A Cloudinary photo is named after its fingerprint, so a copy can simply share the same link.
  if (isCloudPhoto(image.fileName)) return { fileName: image.fileName, thumbName: image.thumbName }
  await fs.mkdir(catalogueDir(toCatalogueId), { recursive: true })
  const base = crypto.randomBytes(12).toString('hex')
  const fileName = `catalogues/${toCatalogueId}/${base}.jpg`
  const thumbName = `catalogues/${toCatalogueId}/${base}_thumb.webp`
  await fs.copyFile(abs(image.fileName), abs(fileName))
  await fs.copyFile(abs(image.thumbName), abs(thumbName))
  return { fileName, thumbName }
}

/** Reads a photo saved in the uploads folder (used when moving old photos to Cloudinary). */
export async function readImageFile(rel) {
  return fs.readFile(abs(rel))
}

export async function removeImageFiles(image) {
  // Cloudinary photos are left in place: other catalogues (or New Catalogue) may use the same link.
  const local = [image.fileName, image.thumbName].filter((f) => f && !isCloudPhoto(f))
  await Promise.all(local.map((f) => fs.rm(abs(f), { force: true })))
}

export async function removeCatalogueFolder(catalogueId) {
  await fs.rm(catalogueDir(catalogueId), { recursive: true, force: true })
}
