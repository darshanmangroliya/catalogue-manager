import mongoose from 'mongoose'
import { MARKETPLACES } from '../validators/account.schemas.js'
import { SOURCES, ROW_FIELDS, KINDS, emptyValueFor, isRequired, HIDDEN_DEFAULTS, ROW_WITH_FORMULA, isOnceField, isDescriptionHeader, isFabricField, isRecommended } from '../services/templateImport.service.js'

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
    multi: { type: Boolean, default: false }, // several values allowed, joined with "::" (Flipkart)
    kind: { type: String, enum: [...KINDS, null], default: null }, // text / whole number / decimal, when the template says
    maxLength: { type: Number, default: null }, // longest value the platform accepts
    maxValues: { type: Number, default: null }, // most values a "several values" field takes
    source: { type: String, enum: SOURCES, default: 'category' },
    rowField: { type: String, enum: [...ROW_FIELDS, null], default: null },
    fixedValue: { type: String, default: '' },
    hidden: { type: Boolean, default: false }, // not shown in the forms; always uses fixedValue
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

// Templates uploaded before "Wrong/Defective Returns Price" could be typed get it as a per-saree field once.
platformTemplateSchema.statics.applyRowFormulaDefaults = async function applyRowFormulaDefaults() {
  try {
    const Counter = mongoose.model('Counter')
    const marker = 'migration:row-formula-fields-v2' // v2: Meesho's "Wrong/Defective Return Discount(₹)"
    if (await Counter.exists({ _id: marker })) return 0
    let changed = 0
    for (const t of await this.find()) {
      const cols = t.columns.filter((c) => ROW_WITH_FORMULA.includes(c.header.toLowerCase()) && c.source === 'formula')
      for (const c of cols) c.source = 'row'
      if (cols.length) { await t.save(); changed++ }
    }
    await Counter.create({ _id: marker, seq: 1 }).catch(() => {})
    return changed
  } catch (err) {
    console.warn('Could not update templates:', err.message)
    return 0
  }
}

// Templates uploaded before the description was typed per saree design move it there once (start-up).
// A description already saved on a category is still used for sarees whose description is left empty.
platformTemplateSchema.statics.applyDescriptionDefaults = async function applyDescriptionDefaults() {
  try {
    const Counter = mongoose.model('Counter')
    const marker = 'migration:description-per-saree-v1'
    if (await Counter.exists({ _id: marker })) return 0
    let changed = 0
    for (const t of await this.find()) {
      const cols = t.columns.filter((c) => isDescriptionHeader(c.header) && c.source === 'category')
      for (const c of cols) c.source = 'row'
      if (cols.length) { await t.save(); changed++ }
    }
    await Counter.create({ _id: marker, seq: 1 }).catch(() => {})
    return changed
  } catch (err) {
    console.warn('Could not update templates:', err.message)
    return 0
  }
}

// Templates uploaded before a field was hidden by default get it hidden once (start-up). Never throws.
platformTemplateSchema.statics.applyHiddenDefaults = async function applyHiddenDefaults() {
  try {
    const Counter = mongoose.model('Counter')
    const marker = 'migration:hidden-template-fields-v1'
    if (await Counter.exists({ _id: marker })) return 0
    let changed = 0
    for (const t of await this.find()) {
      let dirty = false
      for (const c of t.columns) {
        const value = HIDDEN_DEFAULTS[c.header.toLowerCase()]
        if (value === undefined || c.hidden || ['formula', 'system', 'row'].includes(c.source)) continue
        c.source = 'fixed'
        if (!c.fixedValue) c.fixedValue = value
        c.hidden = true
        dirty = true
      }
      if (dirty) { await t.save(); changed++ }
    }
    await Counter.create({ _id: marker, seq: 1 }).catch(() => {})
    return changed
  } catch (err) {
    console.warn('Could not update templates:', err.message)
    return 0
  }
}

// Flipkart templates uploaded before Sari Length, Blouse Piece Length, Sari Purity and Blouse Piece Type were
// "same for every listing" move
// there once (start-up). The value is carried over when every category that has one agrees. Never throws.
platformTemplateSchema.statics.applyOnceDefaults = async function applyOnceDefaults() {
  try {
    const Counter = mongoose.model('Counter')
    const marker = 'migration:once-fields-v1'
    if (await Counter.exists({ _id: marker })) return 0
    const SareeCategory = mongoose.model('SareeCategory')
    let changed = 0
    for (const t of await this.find()) {
      const cols = t.columns.filter((c) => c.source === 'category' && isOnceField(t.marketplace, c.header))
      if (!cols.length) continue
      const categories = await SareeCategory.find({ 'presets.template': t._id })
      for (const c of cols) {
        const values = new Set()
        for (const cat of categories) {
          const v = String(cat.presets.find((p) => String(p.template) === String(t._id))?.values?.get(c.header) || '').trim()
          if (v) values.add(v)
        }
        c.source = 'fixed'
        if (!c.fixedValue && values.size === 1) c.fixedValue = [...values][0]
      }
      await t.save()
      changed++
    }
    await Counter.create({ _id: marker, seq: 1 }).catch(() => {})
    return changed
  } catch (err) {
    console.warn('Could not update templates:', err.message)
    return 0
  }
}

// HSN, net weight and Flipkart's Sari Purity depend on the fabric. Templates uploaded when they were "same for
// every listing" move them to the saree category once (start-up); the saved value stays as the default for
// categories that don't set their own, so nothing changes until a category gets its own value. Never throws.
platformTemplateSchema.statics.applyFabricDefaults = async function applyFabricDefaults() {
  try {
    const Counter = mongoose.model('Counter')
    const marker = 'migration:fabric-fields-per-category-v1'
    if (await Counter.exists({ _id: marker })) return 0
    let changed = 0
    for (const t of await this.find()) {
      const cols = t.columns.filter((c) => c.source === 'fixed' && isFabricField(t.marketplace, c.header))
      for (const c of cols) { c.source = 'category'; c.hidden = false }
      if (cols.length) { await t.save(); changed++ }
    }
    await Counter.create({ _id: marker, seq: 1 }).catch(() => {})
    return changed
  } catch (err) {
    console.warn('Could not update templates:', err.message)
    return 0
  }
}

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
      required: isRequired(this.marketplace, c) && !emptyValueFor(this.marketplace, c.header),
      options: c.options,
      multi: Boolean(c.multi),
      kind: c.kind || null,
      maxLength: c.maxLength || null,
      maxValues: c.maxValues || null,
      emptyValue: emptyValueFor(this.marketplace, c.header),
      source: c.source,
      rowField: c.rowField,
      fixedValue: c.fixedValue,
      hidden: Boolean(c.hidden),
      hasFormula: Boolean(c.formula),
      // Depends on the fabric; set per category. defaultValue is used for categories that leave it empty.
      fabric: isFabricField(this.marketplace, c.header),
      defaultValue: c.source === 'category' && isFabricField(this.marketplace, c.header) ? c.fixedValue || '' : '',
      recommended: isRecommended(this.marketplace, c),
    })),
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  }
}

export default mongoose.model('PlatformTemplate', platformTemplateSchema)
