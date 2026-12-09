import CatalogueImage from '../models/CatalogueImage.js'
import { isCloudPhoto, readImageFile, savePhotoToCloud } from './image.service.js'

/**
 * Copies every photo that is still only in the uploads folder (saved by the older Create Catalogue form) to
 * Cloudinary, and points the database at the Cloudinary link, so the hosted app can show it.
 * Never deletes the files on this computer. Safe to run again: photos already moved are skipped.
 * Returns { moved, skipped, missing: [paths], failed: [{ fileName, message }] }.
 */
export async function movePhotosToCloud({ log = () => {}, read = readImageFile, upload = savePhotoToCloud } = {}) {
  const images = await CatalogueImage.find().sort({ createdAt: 1 })
  const result = { moved: 0, skipped: 0, missing: [], failed: [] }
  for (const [i, img] of images.entries()) {
    if (isCloudPhoto(img.fileName)) {
      result.skipped++
      continue
    }
    let full
    try {
      full = await read(img.fileName)
    } catch {
      result.missing.push(img.fileName)
      continue
    }
    try {
      const links = await upload(full, img.sha256, img.originalName || img.fileName)
      await CatalogueImage.updateOne({ _id: img._id }, links)
      result.moved++
      log(`  ${i + 1}/${images.length}  ${img.originalName || img.fileName}`)
    } catch (err) {
      result.failed.push({ fileName: img.fileName, message: err.message })
    }
  }
  return result
}
