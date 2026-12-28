import mongoose from 'mongoose'

// A New Catalogue wizard saved with "Save as draft", so it can be finished later (on this computer or another one
// using the same database). It holds only what was typed and picked: the marketplaces, seller accounts, New or
// Existing per marketplace, the category, the sarees and their photo links. Nothing is sent to a marketplace and
// no SKU is reserved until the file is made, so a draft never blocks or changes a listing.
//
// A new collection of its own: no existing collection changes. Seller accounts are stored by id and checked again
// when the draft is opened, so a draft never moves sarees to another account.
const catalogueDraftSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    state: { type: mongoose.Schema.Types.Mixed, required: true },
    // Shown in the drafts list without opening the draft.
    summary: {
      step: { type: Number, default: 0 },
      platforms: { type: [String], default: [] },
      types: { type: mongoose.Schema.Types.Mixed, default: {} }, // { Meesho: 'new', Flipkart: 'existing' }
      accountIds: { type: [String], default: [] },
      sarees: { type: Number, default: 0 },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, minimize: false },
)

catalogueDraftSchema.index({ updatedAt: -1 })

catalogueDraftSchema.methods.toPublic = function toPublic({ withState = false } = {}) {
  return {
    id: this._id.toString(),
    name: this.name,
    summary: {
      step: this.summary?.step ?? 0,
      platforms: this.summary?.platforms || [],
      types: this.summary?.types || {},
      accountIds: this.summary?.accountIds || [],
      sarees: this.summary?.sarees ?? 0,
    },
    ...(withState ? { state: this.state } : {}),
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  }
}

export default mongoose.model('CatalogueDraft', catalogueDraftSchema)
