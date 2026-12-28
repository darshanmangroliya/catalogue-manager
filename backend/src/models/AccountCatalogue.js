import mongoose from 'mongoose'
import { LISTING_STATUSES } from '../validators/catalogue.schemas.js'

export const LISTING_SOURCES = ['app', 'imported', 'manual']
export const LINK_SOURCES = ['upload', 'sku', 'manual']

// One record per (catalogue, seller account): where a catalogue is listed and under which seller SKU.
// The same product can be in many accounts, but never twice in one account (unique indexes below).
// Phase 4 writes them when you import or record your existing listings, or confirm a possible duplicate;
// uploads (Phase 5) write them for listings this app creates.
const accountCatalogueSchema = new mongoose.Schema(
  {
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerAccount', required: true, immutable: true },
    marketplace: { type: String, enum: ['Flipkart', 'Meesho'], required: true, immutable: true },
    catalogue: { type: mongoose.Schema.Types.ObjectId, ref: 'Catalogue', default: null },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    // Seller SKU used in this account. sellerSkuKey is the same in capitals, for case-insensitive uniqueness.
    sellerSku: { type: String, required: true, trim: true, maxlength: 100 },
    sellerSkuKey: { type: String, required: true },
    listingId: { type: String, trim: true, default: null }, // Flipkart listing ID (Meesho: only on older records)
    // Meesho only. A catalogue can hold several sarees, so unlike listingId the same ID may be on several records.
    catalogId: { type: String, trim: true, default: null },
    // Meesho only: the status in the Supplier Panel's words (Active, Paused, Blocked, ...) at the last import.
    panelStatus: { type: String, trim: true, maxlength: 60, default: null },
    marketplaceProductId: { type: String, trim: true, default: null }, // Flipkart FSN / Meesho product ID
    title: { type: String, trim: true, default: null }, // as listed on the marketplace (for imported listings)
    status: { type: String, enum: LISTING_STATUSES, default: 'Pending' },
    // app: created by this app. imported: from a CSV of the account's existing listings. manual: typed in by you.
    source: { type: String, enum: LISTING_SOURCES, default: 'app' },
    // How the listing got linked to a catalogue: upload (this app), sku (seller SKU = internal SKU, or the
    // Internal SKU column of the import), manual (you linked it, or confirmed a possible duplicate).
    linkSource: { type: String, enum: [...LINK_SOURCES, null], default: null },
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
accountCatalogueSchema.index({ account: 1, updatedAt: -1 })
accountCatalogueSchema.index({ product: 1, status: 1 })

accountCatalogueSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    accountId: String(this.account?._id ?? this.account),
    marketplace: this.marketplace,
    catalogueId: this.catalogue ? String(this.catalogue._id ?? this.catalogue) : null,
    productId: this.product ? String(this.product._id ?? this.product) : null,
    sellerSku: this.sellerSku,
    listingId: this.catalogId || this.listingId,
    marketplaceProductId: this.marketplaceProductId,
    linkSource: this.linkSource,
    title: this.title,
    status: this.status,
    source: this.source,
    lastUploadedAt: this.lastUploadedAt,
    lastSyncedAt: this.lastSyncedAt,
    updatedAt: this.updatedAt,
  }
}

export default mongoose.model('AccountCatalogue', accountCatalogueSchema)
