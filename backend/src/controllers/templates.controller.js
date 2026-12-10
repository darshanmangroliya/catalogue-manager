import PlatformTemplate from '../models/PlatformTemplate.js'
import SellerAccount from '../models/SellerAccount.js'
import SareeCategory from '../models/SareeCategory.js'
import CatalogueBatch from '../models/CatalogueBatch.js'
import ApiError from '../utils/ApiError.js'
import { parseTemplate } from '../services/templateImport.service.js'
import { isOldExcel, xlsToXlsx } from '../services/xlsConvert.service.js'
import { toMap, toMapKey } from '../utils/mapKeys.js'

async function findOr404(id, select) {
  const q = PlatformTemplate.findById(id)
  if (select) q.select(select)
  const t = await q
  if (!t) throw ApiError.notFound('Template not found.')
  return t
}

// GET /api/templates
export async function list(_req, res) {
  const templates = await PlatformTemplate.find().sort({ marketplace: 1, name: 1 })
  res.json({ templates: templates.map((t) => t.toPublic()) })
}

// GET /api/templates/:id
export async function getOne(req, res) {
  res.json({ template: (await findOr404(req.params.id)).toPublic() })
}

// POST /api/templates (multipart: file)
export async function upload(req, res) {
  if (!req.file) throw ApiError.badRequest('Choose the .xlsx template file you downloaded from the seller panel.')
  // A real Excel 97-2003 file (Flipkart sometimes hands these out) is turned into an .xlsx first. Its name
  // keeps Flipkart's part and ends in .xlsx, which is how Flipkart takes the filled file back.
  let file = req.file.buffer
  let fileName = req.file.originalname
  if (isOldExcel(file)) {
    try {
      file = await xlsToXlsx(file)
    } catch {
      throw ApiError.badRequest('This old-format Excel (.xls) file could not be read. Open it in Excel, choose File → Save As, pick “Excel Workbook (.xlsx)”, keep the same name, and upload that copy.')
    }
    fileName = fileName.replace(/\.xls$/i, '.xlsx')
  }
  let parsed
  try {
    parsed = await parseTemplate(file)
  } catch (err) {
    if (err.code === 'NOT_XLSX' || err.code === 'BAD_TEMPLATE') throw ApiError.badRequest(err.message)
    throw err
  }
  // Uploading a newer copy of the same template replaces the file but keeps your settings for its columns.
  const existing = await PlatformTemplate.findOne({ marketplace: parsed.marketplace, name: parsed.name })
  if (existing) {
    const old = new Map(existing.columns.map((c) => [c.header.toLowerCase(), c]))
    parsed.columns = parsed.columns.map((c) => {
      const o = old.get(c.header.toLowerCase())
      return o && c.source !== 'system' && c.source !== 'formula' ? { ...c, source: o.source, fixedValue: o.fixedValue, hidden: Boolean(o.hidden) } : c
    })
    existing.set({ ...parsed, fileName, file })
    await existing.save()
    return res.json({ template: existing.toPublic(), replaced: true })
  }
  const t = await PlatformTemplate.create({ ...parsed, fileName, file, createdBy: req.user._id })
  res.status(201).json({ template: t.toPublic(), replaced: false })
}

// PATCH /api/templates/:id  { name?, columns?: [{ header, source?, fixedValue? }] }
export async function update(req, res) {
  const t = await findOr404(req.params.id)
  if (req.body.name) t.name = req.body.name
  for (const change of req.body.columns || []) {
    const c = t.columns.find((x) => x.header === change.header)
    if (!c) throw ApiError.badRequest(`The template has no column “${change.header}”.`)
    if (change.source && change.source !== c.source) {
      if (['system', 'formula'].includes(c.source) || ['system', 'formula'].includes(change.source)) {
        throw ApiError.badRequest(`“${c.header}” is filled by ${c.source === 'system' ? 'the marketplace' : 'the template'} and can't be changed.`)
      }
      c.source = change.source
    }
    if (change.fixedValue !== undefined) c.fixedValue = change.fixedValue
    if (change.hidden !== undefined) {
      if (change.hidden && (c.source !== 'fixed' || !c.fixedValue) && c.required) {
        throw ApiError.badRequest(`“${c.header}” is required, so it can only be hidden with a fixed value.`)
      }
      c.hidden = change.hidden
    }
  }
  await t.save()
  res.json({ template: t.toPublic() })
}

// DELETE /api/templates/:id
export async function remove(req, res) {
  const t = await findOr404(req.params.id)
  if (await CatalogueBatch.exists({ template: t._id })) {
    throw ApiError.conflict('Catalogues were made with this template, so it can’t be deleted. Upload a newer copy instead to replace it.')
  }
  await SareeCategory.updateMany({}, { $pull: { presets: { template: t._id } } })
  await t.deleteOne()
  res.json({ ok: true })
}

// GET /api/templates/:id/file  (the original, as uploaded)
export async function downloadOriginal(req, res) {
  const t = await findOr404(req.params.id, '+file')
  res.attachment(t.fileName).type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(t.file)
}

// Values are kept by column name, so they only need typing once even if a template is replaced.
const pick = (t, source, values) => {
  const allowed = new Set(t.columns.filter((c) => c.source === source).map((c) => c.header))
  return Object.fromEntries(Object.entries(values).filter(([k]) => allowed.has(k)))
}

// PUT /api/templates/:id/accounts/:accountId  { values }
export async function saveAccountValues(req, res) {
  const t = await findOr404(req.params.id)
  const account = await SellerAccount.findById(req.params.accountId)
  if (!account) throw ApiError.notFound('Seller account not found.')
  if (account.marketplace !== t.marketplace) throw ApiError.badRequest(`${account.label} is not a ${t.marketplace} account.`)
  for (const [k, v] of Object.entries(pick(t, 'account', req.body.values))) {
    if (v) account.listingDefaults.set(toMapKey(k), v)
    else account.listingDefaults.delete(toMapKey(k))
  }
  await account.save()
  res.json({ account: account.toPublic() })
}

// PUT /api/templates/:id/categories/:categoryId  { values }
export async function saveCategoryValues(req, res) {
  const t = await findOr404(req.params.id)
  const cat = await SareeCategory.findById(req.params.categoryId)
  if (!cat) throw ApiError.notFound('Category not found.')
  const values = toMap(Object.fromEntries(Object.entries(pick(t, 'category', req.body.values)).filter(([, v]) => v)))
  const preset = cat.presets.find((p) => String(p.template) === String(t._id))
  if (preset) preset.values = values
  else cat.presets.push({ marketplace: t.marketplace, template: t._id, values })
  await cat.save()
  res.json({ category: cat.toPublic() })
}
