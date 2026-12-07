import mongoose from 'mongoose'
import { BLOUSE_TYPES, CATEGORIES, GST_RATES, SKU_RE } from '../validators/catalogue.schemas.js'

// The one central record for a saree. Marketplace listings live in AccountCatalogue, one per seller account.
const productSchema = new mongoose.Schema(
  {
    productCode: { type: String, required: true, immutable: true }, // PRD-1001
    name: { type: String, required: true, trim: true, maxlength: 150 },
    // Internal SKU, stored in capitals. Unique across the whole app; it is the main key for duplicate checks.
    sku: { type: String, required: true, trim: true, uppercase: true, match: SKU_RE },
    category: { type: String, enum: CATEGORIES, default: 'Sarees' },
    // The user's own saree category (Jamdani, 3D, ...), set by the template-based catalogue creator.
    sareeCategory: { type: mongoose.Schema.Types.ObjectId, ref: 'SareeCategory', default: null, index: true },
    fabric: { type: String, trim: true, default: null },
    colour: { type: String, trim: true, default: null },
    colourHex: { type: String, default: null },
    pattern: { type: String, trim: true, default: null },
    sareeLength: { type: Number, default: null }, // metres
    blouse: {
      piece: { type: String, enum: [...BLOUSE_TYPES, null], default: null }, // Unstitched | Stitched | Not included
      length: { type: Number, default: null }, // metres
      details: { type: String, trim: true, default: null },
    },
    description: { type: String, trim: true, default: null },
    price: { type: Number, min: 0, default: null }, // selling price, ₹
    mrp: { type: Number, min: 0, default: null },
    hsn: { type: String, trim: true, default: null },
    gst: { type: Number, enum: [...GST_RATES, null], default: null },
    weight: { type: Number, min: 0, default: null }, // packed weight, grams
    dimensions: {
      l: { type: Number, default: null }, // cm
      w: { type: Number, default: null },
      h: { type: Number, default: null },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
)

productSchema.index({ productCode: 1 }, { unique: true })
productSchema.index({ sku: 1 }, { unique: true })
productSchema.index({ fabric: 1, createdAt: -1 })
productSchema.index({ createdAt: -1 })

productSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    productCode: this.productCode,
    name: this.name,
    sku: this.sku,
    category: this.category,
    sareeCategory: this.sareeCategory ? String(this.sareeCategory) : null,
    fabric: this.fabric,
    colour: this.colour,
    colourHex: this.colourHex,
    pattern: this.pattern,
    sareeLength: this.sareeLength,
    blouse: { piece: this.blouse?.piece ?? null, length: this.blouse?.length ?? null, details: this.blouse?.details ?? null },
    description: this.description,
    price: this.price,
    mrp: this.mrp,
    hsn: this.hsn,
    gst: this.gst,
    weight: this.weight,
    dimensions: { l: this.dimensions?.l ?? null, w: this.dimensions?.w ?? null, h: this.dimensions?.h ?? null },
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  }
}

export default mongoose.model('Product', productSchema)
