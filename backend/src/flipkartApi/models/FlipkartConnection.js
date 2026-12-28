import mongoose from 'mongoose'

export const CONNECTION_STATUSES = ['not_connected', 'connected', 'error']

// The Flipkart API connection of one seller account. The Application ID and Secret stay on the seller account
// (SellerAccount.credentialsEncrypted); this record only holds what the API module works out from them.
const flipkartConnectionSchema = new mongoose.Schema(
  {
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerAccount', required: true, immutable: true },
    status: { type: String, enum: CONNECTION_STATUSES, default: 'not_connected' },
    message: { type: String, default: null }, // why the last test failed, in plain words
    // Encrypted JSON (AES-256-GCM). Never sent to the browser.
    tokenEncrypted: { type: String, default: null, select: false },
    tokenExpiresAt: { type: Date, default: null },
    // When the keys this connection was made with were saved. Replaced or removed keys no longer match it, so an
    // old token is never used with new keys.
    keysSavedAt: { type: Date, default: null },
    // What the last test read: how many listings (at most 500 are read), and if there are more.
    listingCount: { type: Number, default: null },
    moreListings: { type: Boolean, default: false },
    // One-way marks of those listings' IDs, to see that two accounts aren't connected to the same store.
    // The listings themselves are not saved.
    listingMarks: { type: [String], default: [], select: false },
    // Off until the user switches it on. Off again after a disconnect, a failed test or new keys.
    changesAllowed: { type: Boolean, default: false },
    // When Flipkart last refused a price because it works the price out from the expected settlement price.
    // Empty again after a price change that Flipkart accepts.
    priceRefusedAt: { type: Date, default: null },
    lastTestedAt: { type: Date, default: null },
    // When each request of the last hour was sent, for Flipkart's hourly limit.
    requestTimes: { type: [Date], default: [], select: false },
  },
  { timestamps: true },
)

flipkartConnectionSchema.index({ account: 1 }, { unique: true })

export default mongoose.model('FlipkartConnection', flipkartConnectionSchema)
