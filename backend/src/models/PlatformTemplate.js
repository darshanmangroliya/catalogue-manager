import mongoose from 'mongoose'
import { MARKETPLACES } from '../validators/account.schemas.js'
import { SOURCES, ROW_FIELDS } from '../services/templateImport.service.js'

// A bulk-listing template file downloaded from a seller panel (e.g. Meesho "Sarees"), uploaded once and kept.
// The original file is stored so the download keeps the platform's exact layout, sheets and dropdowns;
// only the product rows are written into it.
const columnSchema = new mongoose.Schema(
  {
    col: { type: String, required: true }, // column letters, e.g. "AI"
    colIndex: { type: Number, required: true },
    header: { type: String, required: true }, // field name as the platform writes it
    required: { type: Boolean, default: false },
    options: { type: [String], default: [] }, // allowed dropdown values, when the template has them
    source: { type: String, enum: SOURCES, default: 'category' },
    rowField: { type: String, enum: [...ROW_FIELDS, null], default: null },
    fixedValue: { type: String, default: '' },
    formula: { type: String, default: null }, // as written in the first data row
  },
  { _id: false },
)

const platformTemplateSchema = new mongoose.Schema(
  {
    marketplace: { type: String, enum: MARKETPLACES, required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 }, // e.g. "Sarees Template"
    categoryPath: { type: String, default: '' }, // the platform's own category path
    fileName: { type: String, required: true },
    sheetName: { type: String, required: true }, // sheet the product rows go into
    headerRow: { type: Number, required: true },
    firstDataRow: { type: Number, required: true },
    lastDataRow: { type: Number, required: true },
    columns: { type: [columnSchema], default: [] },
    file: { type: Buffer, required: true, select: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
)

platformTemplateSchema.index({ marketplace: 1, name: 1 })

platformTemplateSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    marketplace: this.marketplace,
    name: this.name,
    categoryPath: this.categoryPath,
    fileName: this.fileName,
    sheetName: this.sheetName,
    maxRows: this.lastDataRow - this.firstDataRow + 1,
    columns: this.columns.map((c) => ({
      col: c.col,
      header: c.header,
      required: c.required,
      options: c.options,
      source: c.source,
      rowField: c.rowField,
      fixedValue: c.fixedValue,
      hasFormula: Boolean(c.formula),
    })),
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  }
}

export default mongoose.model('PlatformTemplate', platformTemplateSchema)
