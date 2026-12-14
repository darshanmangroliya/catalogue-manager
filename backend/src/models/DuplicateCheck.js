import mongoose from 'mongoose'

// One saved run of the duplicate check: which catalogues and accounts were checked and the result for
// every pair. Kept for 30 days. requestKey is the browser's Idempotency-Key, so a repeated or double-sent
// request returns the run that already exists instead of starting another one.
const duplicateCheckSchema = new mongoose.Schema(
  {
    requestKey: { type: String, default: undefined },
    catalogues: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Catalogue' }],
    accounts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SellerAccount' }],
    summary: {
      exists: { type: Number, default: 0 },
      new: { type: Number, default: 0 },
      // Of the "new" pairs, how many are in an account with no listings imported yet (nothing to compare with).
      noListings: { type: Number, default: 0 },
    },
    results: { type: [mongoose.Schema.Types.Mixed], default: [] },
    skipped: { type: [mongoose.Schema.Types.Mixed], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, minimize: false },
)

duplicateCheckSchema.index({ requestKey: 1 }, { unique: true, partialFilterExpression: { requestKey: { $type: 'string' } } })
duplicateCheckSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 })

duplicateCheckSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    catalogueIds: this.catalogues.map(String),
    accountIds: this.accounts.map(String),
    summary: this.summary,
    results: this.results,
    skipped: this.skipped,
    createdAt: this.createdAt,
  }
}

export default mongoose.model('DuplicateCheck', duplicateCheckSchema)
