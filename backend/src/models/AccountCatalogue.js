import mongoose from 'mongoose'
import { LISTING_STATUSES } from '../validators/catalogue.schemas.js'

// One record per (catalogue, seller account): where a catalogue is listed and under which seller SKU.
// The same product can be in many accounts, but never twice in one account (unique indexes below).
// Phase 3 only defines and reads these; duplicate detection (Phase 4) and uploads (Phase 5) write them.
const accountCatalogueSchema = new mongoose.Schema(
  {
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerAccount', required: true, immutable: true },
    marketplace: { type: String, enum: ['Flipkart', 'Meesho'], required: true, immutable: true },
    catalogue: { type: mongoose.Schema.Types.ObjectId, ref: 'Catalogue', default: null },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    // Seller SKU used in this account. sellerSkuKey is the same in capitals, for case-insensitive uniqueness.
    sellerSku: { type: String, required: true, trim: true, maxlength: 100 },
    sellerSkuKey: { type: String, required: true },
    listingId: { type: String, trim: true, default: null }, // Flipkart listing ID / Meesho catalogue ID
    title: { type: String, trim: true, default: null }, // as listed on the marketplace (for imported listings)
    status: { type: String, enum: LISTING_STATUSES, default: 'Pending' },
    // app: created by this app. imported: an existing listing you already had in that account.
    source: { type: String, enum: ['app', 'imported'], default: 'app' },
    lastUploadedAt: { type: Date, default: null },
    lastSyncedAt: { type: Date, default: null },
  },
  { timestamps: true },
)

accountCatalogueSchema.pre('validate', function setKey() {
  if (this.sellerSku) this.sellerSkuKey = this.sellerSku.trim().toUpperCase()
})

// Never two listing records for the same catalogue in one account.
accountCatalogueSchema.index(
  { account: 1, catalogue: 1 },
  { unique: true, partialFilterExpression: { catalogue: { $type: 'objectId' } } },
)
// Never the same seller SKU twice in one account.
accountCatalogueSchema.index({ account: 1, sellerSkuKey: 1 }, { unique: true })
// A marketplace listing ID belongs to one record per account.
accountCatalogueSchema.index(
  { account: 1, listingId: 1 },
  { unique: true, partialFilterExpression: { listingId: { $type: 'string' } } },
)
accountCatalogueSchema.index({ catalogue: 1 })
accountCatalogueSchema.index({ product: 1, status: 1 })

accountCatalogueSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    accountId: String(this.account?._id ?? this.account),
    marketplace: this.marketplace,
    catalogueId: this.catalogue?.toString() || null,
    sellerSku: this.sellerSku,
    listingId: this.listingId,
    title: this.title,
    status: this.status,
    source: this.source,
    lastUploadedAt: this.lastUploadedAt,
    updatedAt: this.updatedAt,
  }
}

export default mongoose.model('AccountCatalogue', accountCatalogueSchema)
