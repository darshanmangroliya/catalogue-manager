import mongoose from 'mongoose'
import { MARKETPLACES } from '../validators/account.schemas.js'

// A bulk-listing template file downloaded from a seller panel (Meesho or Flipkart), uploaded once and kept.
// The original file is stored so the download keeps the platform's exact layout, sheets and dropdowns;
// we only write product rows into it.
const columnSchema = new mongoose.Schema(
  {
    header: { type: String, required: true }, // text exactly as in the template's header row
    colIndex: { type: Number, required: true }, // 1-based column number in the sheet
    required: { type: Boolean, default: false },
    options: { type: [String], default: [] }, // allowed dropdown values, when the template has them
    // Where the value comes from when a catalogue is built:
    // 'row' = typed per saree (SKU, images, MRP, price...), 'account' = seller account details,
    // 'category' = saree category preset, 'fixed' = same for every listing on this template.
    source: { type: String, enum: ['row', 'account', 'category', 'fixed'], default: 'category' },
    fixedValue: { type: String, default: '' },
  },
  { _id: false },
)

const platformTemplateSchema = new mongoose.Schema(
  {
    marketplace: { type: String, enum: MARKETPLACES, required: true },
    // null = used by every account on this marketplace; set = only for that seller account.
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerAccount', default: null },
    name: { type: String, required: true, trim: true, maxlength: 120 }, // e.g. "Meesho - Sarees"
    fileName: { type: String, required: true },
    sheetName: { type: String, required: true }, // sheet the product rows go into
    headerRow: { type: Number, required: true },
    firstDataRow: { type: Number, required: true },
    columns: { type: [columnSchema], default: [] },
    file: { type: Buffer, required: true, select: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
)

platformTemplateSchema.index({ marketplace: 1, account: 1, name: 1 }, { unique: true })

export default mongoose.model('PlatformTemplate', platformTemplateSchema)
