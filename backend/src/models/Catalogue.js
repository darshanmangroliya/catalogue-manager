import mongoose from 'mongoose'
import { CATALOGUE_STATUSES } from '../validators/catalogue.schemas.js'

// A catalogue is the product prepared for upload: status, marketplace-specific attributes and images.
// Exactly one catalogue per product (unique index), so "duplicate" always creates a new product + SKU.
const catalogueSchema = new mongoose.Schema(
  {
    catalogueCode: { type: String, required: true, immutable: true }, // CAT-2001
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, immutable: true },
    status: { type: String, enum: CATALOGUE_STATUSES, default: 'Draft' },
    // Flexible until the Flipkart and Meesho saree templates are mapped (Phase 5):
    // { flipkart: { brand: 'Generic', occasion: 'Wedding' }, meesho: { netQty: 1 } }
    marketplaceAttributes: {
      flipkart: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
      meesho: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    },
    notes: { type: String, trim: true, default: null },
    imageCount: { type: Number, default: 0 },
    coverImage: { type: mongoose.Schema.Types.ObjectId, ref: 'CatalogueImage', default: null },
    duplicatedFrom: { type: mongoose.Schema.Types.ObjectId, ref: 'Catalogue', default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, minimize: false },
)

catalogueSchema.index({ catalogueCode: 1 }, { unique: true })
catalogueSchema.index({ product: 1 }, { unique: true })
catalogueSchema.index({ status: 1, updatedAt: -1 })
catalogueSchema.index({ updatedAt: -1 })

export default mongoose.model('Catalogue', catalogueSchema)
