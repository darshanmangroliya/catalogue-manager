import mongoose from 'mongoose'
import { photoUrl } from '../services/image.service.js'

// One processed product photo, stored on your disk under backend/uploads/catalogues/<catalogueId>/, or on
// Cloudinary when PHOTO_STORAGE=cloudinary (then fileName and thumbName are https links).
const catalogueImageSchema = new mongoose.Schema(
  {
    catalogue: { type: mongoose.Schema.Types.ObjectId, ref: 'Catalogue', required: true, immutable: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, immutable: true },
    position: { type: Number, required: true, min: 0 }, // 0 = main image
    originalName: { type: String, trim: true, maxlength: 255 },
    fileName: { type: String, required: true }, // full-size JPEG, relative to the uploads folder
    thumbName: { type: String, required: true }, // small WEBP for lists
    mimeType: { type: String, default: 'image/jpeg' },
    width: Number,
    height: Number,
    size: Number, // bytes after compression
    originalSize: Number, // bytes as uploaded
    // sha256 of the uploaded file: exact-copy detection. pHash: 64-bit perceptual hash (16 hex chars)
    // that stays almost the same after resizing or recompression; used for "possible duplicate" in Phase 4.
    sha256: { type: String, required: true },
    phash: { type: String, required: true, match: /^[0-9a-f]{16}$/ },
  },
  { timestamps: true },
)

catalogueImageSchema.index({ catalogue: 1, position: 1 })
// The same photo can't be added twice to one catalogue.
catalogueImageSchema.index({ catalogue: 1, sha256: 1 }, { unique: true })
catalogueImageSchema.index({ phash: 1 })
catalogueImageSchema.index({ sha256: 1 })

catalogueImageSchema.methods.toPublic = function toPublic() {
  const id = this._id.toString()
  return {
    id,
    position: this.position,
    originalName: this.originalName,
    url: photoUrl(this.fileName),
    thumbUrl: photoUrl(this.thumbName),
    width: this.width,
    height: this.height,
    size: this.size,
    originalSize: this.originalSize,
    phash: this.phash,
    createdAt: this.createdAt,
  }
}

export default mongoose.model('CatalogueImage', catalogueImageSchema)
