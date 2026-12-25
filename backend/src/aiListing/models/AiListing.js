import mongoose from 'mongoose'
import { MARKETPLACES } from '../../validators/account.schemas.js'

export const PHOTO_ROLES = ['front', 'back', 'border', 'pallu', 'blouse', 'other']

// One design written with AI on New Catalogue: its photo links, the details seen in them, the text the AI wrote and the
// text after your edits. A collection of its own: no existing collection changes. The photos themselves are the
// Cloudinary links the design has, so nothing is stored twice.
const aiListingSchema = new mongoose.Schema(
  {
    photos: {
      type: [new mongoose.Schema({ url: { type: String, required: true }, role: { type: String, enum: PHOTO_ROLES, default: 'other' } }, { _id: false })],
      default: [],
    },
    photosKey: { type: String, required: true }, // fingerprint of the photo links and your description: the same ones reuse the analysis
    analysis: { type: mongoose.Schema.Types.Mixed, default: null }, // what the AI found, and the description it was given
    attributes: { type: mongoose.Schema.Types.Mixed, default: {} }, // the same, after your corrections
    generated: { type: mongoose.Schema.Types.Mixed, default: {} }, // exactly what the AI wrote
    content: { type: mongoose.Schema.Types.Mixed, default: {} }, // the same, after your edits
    textKey: { type: String, default: '' }, // fingerprint of the details the full text was written from
    provider: { type: String, default: '' },
    model: { type: String, default: '' },
    // Each "Use in this design": the marketplaces and accounts picked on New Catalogue then.
    transfers: {
      type: [new mongoose.Schema({ marketplace: { type: String, enum: MARKETPLACES }, account: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerAccount' }, at: { type: Date, default: Date.now } }, { _id: false })],
      default: [],
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, minimize: false },
)
aiListingSchema.index({ photosKey: 1, updatedAt: -1 })

export default mongoose.model('AiListing', aiListingSchema)
