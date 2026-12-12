import mongoose from 'mongoose'
import { fromMap } from '../utils/mapKeys.js'
import { MARKETPLACES, ACCOUNT_STATUSES, CONNECTION_STATES } from '../validators/account.schemas.js'

const sellerAccountSchema = new mongoose.Schema(
  {
    marketplace: { type: String, enum: MARKETPLACES, required: true, immutable: true },
    // "Flipkart Account 1", "Meesho Account 2", ... assigned on create.
    label: { type: String, required: true, trim: true, maxlength: 100 },
    accountNumber: { type: Number, required: true, immutable: true },
    storeName: { type: String, required: true, trim: true, maxlength: 100 },
    sellerId: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    phone: { type: String, trim: true, default: '' },
    gstin: { type: String, uppercase: true, trim: true, default: '' },
    pickupPincode: { type: String, trim: true, default: '' },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'active', index: true },
    connection: { type: String, enum: CONNECTION_STATES, default: 'csv_only' },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    // Meesho only: New Catalogue puts the photo listings ("Make photo listings": 002, 003 … with another photo
    // first) in this account's file too. Off by default: Meesho may treat them as duplicates of the first listing.
    meeshoPhotoListings: { type: Boolean, default: false },
    // Details this account always puts in its listings (brand, manufacturer/packer address, ...),
    // keyed by the template column header they fill.
    listingDefaults: { type: Map, of: String, default: {} },
    lastSync: { type: Date, default: null },
    lastCheckedAt: { type: Date, default: null },

    // Encrypted JSON (AES-256-GCM). Never sent to the browser; only "configured" + masked hints are.
    credentialsEncrypted: { type: String, default: null, select: false },
    credentialsHint: {
      clientId: { type: String, default: null },
      updatedAt: { type: Date, default: null },
    },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
)

// One record per real seller account: the same seller ID cannot be added twice for a marketplace.
// Accounts are shown by the store name you gave them (with a Meesho / Flipkart badge),
// so the label always follows the store name.
sellerAccountSchema.pre('validate', function labelIsStoreName() {
  if (this.storeName) this.label = this.storeName
})

// Older versions labelled accounts "Flipkart Account 1", ... Run once at start-up.
// One plain update per account (no update pipelines), and it never throws: a failure only logs a warning.
sellerAccountSchema.statics.useStoreNamesAsLabels = async function useStoreNamesAsLabels() {
  try {
    const accounts = await this.find({ $expr: { $ne: ['$label', '$storeName'] } }).select('label storeName').lean()
    for (const a of accounts) {
      if (a.storeName) await this.updateOne({ _id: a._id }, { $set: { label: a.storeName } })
    }
    return accounts.length
  } catch (err) {
    console.warn('Could not update account names:', err.message)
    return 0
  }
}

sellerAccountSchema.index({ marketplace: 1, sellerId: 1 }, { unique: true })
sellerAccountSchema.index({ marketplace: 1, accountNumber: 1 }, { unique: true })

sellerAccountSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    marketplace: this.marketplace,
    label: this.label,
    accountNumber: this.accountNumber,
    storeName: this.storeName,
    sellerId: this.sellerId,
    email: this.email,
    phone: this.phone,
    gstin: this.gstin,
    pickupPincode: this.pickupPincode,
    status: this.status,
    connection: this.connection,
    notes: this.notes,
    meeshoPhotoListings: Boolean(this.meeshoPhotoListings),
    listingDefaults: fromMap(this.listingDefaults),
    lastSync: this.lastSync,
    lastCheckedAt: this.lastCheckedAt,
    credentials: {
      configured: Boolean(this.credentialsHint?.updatedAt),
      clientIdHint: this.credentialsHint?.clientId || null,
      updatedAt: this.credentialsHint?.updatedAt || null,
    },
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  }
}

export default mongoose.model('SellerAccount', sellerAccountSchema)
