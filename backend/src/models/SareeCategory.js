import mongoose from 'mongoose'
import { MARKETPLACES } from '../validators/account.schemas.js'

// A saree category the user sells (e.g. "Banarasi Silk"), with the details that stay the same for
// every saree in it. Because Meesho and Flipkart use different columns, values are kept per template.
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
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    presets: { type: [presetSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
)

sareeCategorySchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } })

export default mongoose.model('SareeCategory', sareeCategorySchema)
