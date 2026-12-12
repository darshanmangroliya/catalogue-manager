import mongoose from 'mongoose'
import { MARKETPLACES } from '../validators/account.schemas.js'

// One "New Catalogue" made with the template-based creator: the sarees typed in, for one seller account,
// one saree category and one platform template, and the upload-ready file made from them.
const rowSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true, trim: true },
    skuKey: { type: String, required: true }, // SKU in capitals, for duplicate checks
    productName: { type: String, default: '', trim: true }, // Flipkart has no product name column
    price: { type: Number, required: true },
    mrp: { type: Number, required: true },
    images: { type: [String], default: [] },
    extra: { type: Map, of: String, default: {} }, // other "per saree" columns, by header (e.g. Color)
    group: { type: String, default: '' }, // colours of one design share this (Flipkart Group ID)
  },
  { _id: false },
)

const catalogueBatchSchema = new mongoose.Schema(
  {
    batchCode: { type: String, required: true, immutable: true }, // NC-3001
    marketplace: { type: String, enum: MARKETPLACES, required: true },
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerAccount', required: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'SareeCategory', required: true },
    template: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformTemplate', required: true },
    rows: { type: [rowSchema], default: [] },
    fileName: { type: String, required: true },
    downloadName: { type: String, default: null },
    // SKUs (in capitals) of this catalogue already live on the account: Remake leaves them out of the file.
    liveSkus: { type: [String], default: [] }, // the name the marketplace needs (Flipkart: its template's name)
    file: { type: Buffer, required: true, select: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
)

catalogueBatchSchema.index({ batchCode: 1 }, { unique: true })
catalogueBatchSchema.index({ 'rows.skuKey': 1 })
catalogueBatchSchema.index({ 'rows.images': 1 })
catalogueBatchSchema.index({ category: 1 })
catalogueBatchSchema.index({ createdAt: -1 })

export default mongoose.model('CatalogueBatch', catalogueBatchSchema)
