import mongoose from 'mongoose'

// What a photo link looks like, so New Catalogue can tell when a main photo is the same picture as an
// earlier one, even when it was saved again, resized or slightly cropped. One record per photo link.
// Made when a photo is uploaded through the app, or worked out once from the link the first time it is checked.
const photoFingerprintSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, trim: true },
    // 64-bit perceptual hash (16 hex chars): the shapes in the picture (pose, angle, folds), ignoring colour.
    phash: { type: String, required: true, match: /^[0-9a-f]{16}$/ },
    // Average colour of each square of a 4 × 4 grid (48 bytes as 96 hex chars), so a different colour of the
    // same design, shot in the same pose, is not mistaken for the same photo.
    colour: { type: String, required: true, match: /^[0-9a-f]{96}$/ },
    // The photo's pixels sorted by lightness, red−green and yellow−blue (3 × 31 points, 186 hex chars). This is
    // what tells two dark colours (navy and black) apart. Missing on fingerprints saved before it existed.
    tones: { type: String, default: '', match: /^([0-9a-f]{186})?$/ },
  },
  { timestamps: true },
)

photoFingerprintSchema.index({ url: 1 }, { unique: true })

export default mongoose.model('PhotoFingerprint', photoFingerprintSchema)
