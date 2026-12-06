import mongoose from 'mongoose'

// Your answer to one "Possible Duplicate" match: is this catalogue the same product as that listing or
// catalogue in this seller account? One record per (catalogue, account, match). Similarity alone never
// blocks an upload; these decisions turn an uncertain match into Already Exists (same) or New (different).
const duplicateDecisionSchema = new mongoose.Schema(
  {
    catalogue: { type: mongoose.Schema.Types.ObjectId, ref: 'Catalogue', required: true, immutable: true },
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerAccount', required: true, immutable: true },
    // What was matched: "listing:<accountCatalogueId>" or "catalogue:<otherCatalogueId>".
    matchKey: { type: String, required: true, immutable: true, match: /^(listing|catalogue):[0-9a-f]{24}$/ },
    decision: { type: String, enum: ['same', 'different'], required: true },
    note: { type: String, trim: true, maxlength: 500, default: null },
    // Short description of the match when you decided, e.g. "92% similar image to CAT-2004".
    summary: { type: String, trim: true, default: null },
    // Set when "same" linked an imported listing to this catalogue, so undo can unlink it again.
    linkedListing: { type: mongoose.Schema.Types.ObjectId, ref: 'AccountCatalogue', default: null },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
)

// Deciding twice (double click, two tabs) updates the same record instead of creating a second one.
duplicateDecisionSchema.index({ catalogue: 1, account: 1, matchKey: 1 }, { unique: true })
duplicateDecisionSchema.index({ linkedListing: 1 })

duplicateDecisionSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    catalogueId: this.catalogue.toString(),
    accountId: this.account.toString(),
    matchKey: this.matchKey,
    decision: this.decision,
    note: this.note,
    summary: this.summary,
    decidedAt: this.updatedAt,
  }
}

export default mongoose.model('DuplicateDecision', duplicateDecisionSchema)
