import mongoose from 'mongoose'

// A seller account's own copy of a platform template. Flipkart puts the seller's ID in the template's file name
// and takes a filled file back only under that name, so each Flipkart account can keep the copy it downloaded.
// Its own layout is kept (Flipkart's copies for different accounts can differ a little); the settings for each
// column still come from the shared template, matched by column name.
const accountTemplateFileSchema = new mongoose.Schema(
  {
    template: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformTemplate', required: true },
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerAccount', required: true },
    fileName: { type: String, required: true },
    file: { type: Buffer, required: true, select: false },
    // What the template reader found in this copy: { sheetName, headerRow, firstDataRow, lastDataRow, columns }.
    layout: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
)

accountTemplateFileSchema.index({ template: 1, account: 1 }, { unique: true })

export default mongoose.model('AccountTemplateFile', accountTemplateFileSchema)
