import mongoose from 'mongoose'

export const CHANGE_RESULTS = ['pending', 'updated', 'accepted', 'skipped', 'failed', 'unknown']

// One price or stock change that a user confirmed, kept as the change history.
// Only what the user typed and the result are saved. The old values come from Flipkart, whose licence (clause 5.4)
// limits storing what its API returns, so they must not be added here without Flipkart's agreement.
const flipkartChangeSchema = new mongoose.Schema(
  {
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerAccount', required: true, immutable: true },
    batch: { type: String, required: true, immutable: true }, // one press of Send
    sku: { type: String, required: true, immutable: true },
    kind: { type: String, enum: ['price', 'stock'], required: true, immutable: true },
    mrp: Number,
    sellingPrice: Number,
    stock: Number,
    result: { type: String, enum: CHANGE_RESULTS, default: 'pending' },
  },
  { timestamps: true },
)

// The same press of Send can't run twice.
flipkartChangeSchema.index({ account: 1, batch: 1, sku: 1, kind: 1 }, { unique: true })
flipkartChangeSchema.index({ createdAt: -1 })

export default mongoose.model('FlipkartChange', flipkartChangeSchema)
