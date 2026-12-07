import mongoose from 'mongoose'
import { fromMap } from '../utils/mapKeys.js'
import { MARKETPLACES } from '../validators/account.schemas.js'

// A saree category the user sells (e.g. "Jamdani"), with the details that stay the same for every saree
// in it. Categories are managed in the app (add / edit / delete), nothing is hard-coded.
//
// `details` are the common details in plain words (Fabric: Cotton, Saree length: 5.5 m ...).
// `presets` hold the values for a specific platform template's columns, once those templates are uploaded,
// because Meesho and Flipkart name their columns differently.
const detailSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 80 },
    value: { type: String, trim: true, maxlength: 2000, default: '' },
  },
  { _id: false },
)

const presetSchema = new mongoose.Schema(
  {
    marketplace: { type: String, enum: MARKETPLACES, required: true },
    template: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformTemplate', required: true },
    values: { type: Map, of: String, default: {} }, // template header -> value
  },
  { _id: false },
)

const sareeCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    active: { type: Boolean, default: true },
    details: { type: [detailSchema], default: [] },
    presets: { type: [presetSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
)

// "Jamdani" and "jamdani" are the same category.
sareeCategorySchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } })

sareeCategorySchema.methods.toPublic = function toPublic(extra = {}) {
  return {
    id: this._id.toString(),
    name: this.name,
    description: this.description,
    active: this.active,
    details: (this.details || []).map((d) => ({ label: d.label, value: d.value })),
    presets: (this.presets || []).map((p) => ({
      marketplace: p.marketplace,
      template: String(p.template),
      values: fromMap(p.values),
    })),
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
    ...extra,
  }
}

export default mongoose.model('SareeCategory', sareeCategorySchema)
