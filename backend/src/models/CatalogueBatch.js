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

export const BATCH_EVENTS = ['made', 'downloaded', 'uploaded', 'not-uploaded', 'remade', 'live', 'left-out', 'qc-result', 'fixed', 'retried', 'released']
// What happened to the file, newest last (kept to the latest 50).
const eventSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    type: { type: String, enum: BATCH_EVENTS, required: true },
    text: { type: String, default: '' },
  },
  { _id: false },
)

// A saree the marketplace refused at QC, with its reason (from the QC result file).
const rejectedSchema = new mongoose.Schema(
  {
    skuKey: { type: String, required: true },
    reason: { type: String, default: '', maxlength: 2000 },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
)

// Upload status, worked out from the record (so it can never disagree with it): every saree live → Live;
// any refused at QC → Needs fixing; some live → Partly live; uploaded on the panel → Waiting for QC; otherwise Not uploaded.
export const UPLOAD_STATUSES = ['Not uploaded', 'Waiting for QC', 'Needs fixing', 'Partly live', 'Live']
export function uploadStatusOf(b) {
  const live = (b.liveSkus || []).length
  if (b.rows?.length && live >= b.rows.length) return 'Live'
  if ((b.rejected || []).length) return 'Needs fixing'
  if (live > 0) return 'Partly live'
  if (b.uploadedAt) return 'Waiting for QC'
  return 'Not uploaded'
}

export function addEvent(b, type, text = '') {
  b.events = [...(b.events || []), { at: new Date(), type, text }].slice(-50)
}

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
    // Phase 5: upload tracking. Neither marketplace lets an app upload new listings, so you upload the file on the
    // seller panel and tell the app; it records when, the panel's request ID (Flipkart: FK_REQ…) and what happened.
    uploadedAt: { type: Date, default: null },
    requestId: { type: String, trim: true, maxlength: 100, default: null },
    lastDownloadedAt: { type: Date, default: null },
    events: { type: [eventSchema], default: [] },
    rejected: { type: [rejectedSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
)

catalogueBatchSchema.index({ batchCode: 1 }, { unique: true })
catalogueBatchSchema.index({ 'rows.skuKey': 1 })
catalogueBatchSchema.index({ 'rows.images': 1 })
catalogueBatchSchema.index({ category: 1 })
catalogueBatchSchema.index({ createdAt: -1 })
catalogueBatchSchema.index({ account: 1, createdAt: -1 })

export default mongoose.model('CatalogueBatch', catalogueBatchSchema)
