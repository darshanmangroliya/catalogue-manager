import AccountCatalogue from '../models/AccountCatalogue.js'
import CatalogueBatch, { UPLOAD_STATUSES, addEvent, uploadStatusOf } from '../models/CatalogueBatch.js'
import PlatformTemplate from '../models/PlatformTemplate.js'
import AccountTemplateFile from '../models/AccountTemplateFile.js'
import SareeCategory from '../models/SareeCategory.js'
import SellerAccount from '../models/SellerAccount.js'
import { nextSequence } from '../models/Counter.js'
import ApiError from '../utils/ApiError.js'
import { fromMap, toMap } from '../utils/mapKeys.js'
import JSZip from 'jszip'
import { buildFile, checkRows, findDuplicates, findLookalikes, isReturnDiscount, listingsFor, skuKey, takenSkus } from '../services/catalogueBuilder.service.js'
import { hostImage } from '../services/imageHosting.service.js'
import { readQcResult } from '../services/qcResult.service.js'
import { linkProducts } from '../services/productLink.service.js'
import { wrongAccountProblem } from '../services/flipkartTemplateOwner.service.js'
import { newRefusedWords } from '../services/qcPlan.service.js'
import { rulesFor } from '../services/wordRules.service.js'
import { wordReport } from '../services/wordCheck.service.js'
import { loadMeeshoWords } from './meeshoWords.controller.js'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

// The template as it applies to one account: its own copy's layout (if it has one) with the shared template's
// settings for each column, matched by name.
export function effectiveTemplate(template, own) {
  if (!own?.layout) return template
  const shared = new Map(template.columns.map((c) => [c.header.toLowerCase(), c]))
  const columns = own.layout.columns.map((c) => {
    const o = shared.get(c.header.toLowerCase())
    return o && c.source !== 'system' && c.source !== 'formula' ? { ...c, source: o.source, fixedValue: o.fixedValue, hidden: Boolean(o.hidden) } : c
  })
  const { sheetName, headerRow, firstDataRow, lastDataRow } = own.layout
  return { _id: template._id, name: template.name, marketplace: template.marketplace, sheetName, headerRow, firstDataRow, lastDataRow, columns }
}

async function loadContext({ templateId, accountId, categoryId }, { withFile = false } = {}) {
  const [template, account, category] = await Promise.all([
    PlatformTemplate.findById(templateId).select(withFile ? '+file' : ''),
    SellerAccount.findById(accountId),
    SareeCategory.findById(categoryId),
  ])
  if (!template) throw ApiError.badRequest('Choose a platform template.', { templateId: 'Choose a template' })
  if (!account) throw ApiError.badRequest('Choose a seller account.', { accountId: 'Choose an account' })
  if (!category) throw ApiError.badRequest('Choose a saree category.', { categoryId: 'Choose a category' })
  if (account.marketplace !== template.marketplace) {
    throw ApiError.badRequest(`${account.label} is a ${account.marketplace} account, but this is a ${template.marketplace} template.`)
  }
  if (account.status !== 'active') throw ApiError.badRequest(`${account.label} is switched off. Turn it on in Seller Accounts first.`)
  const preset = category.presets.find((p) => String(p.template) === String(template._id))
  const meeshoWords = template.marketplace === 'Meesho' ? await loadMeeshoWords() : []
  const wordRules = await rulesFor({ marketplace: template.marketplace, category: category.name, meeshoWords })
  const sources = { accountValues: fromMap(account.listingDefaults), categoryValues: fromMap(preset?.values), meeshoWords, wordRules }
  // The account's own copy of the template (Flipkart: the one with its seller ID in the name), if any.
  const own = await AccountTemplateFile.findOne({ template: template._id, account: account._id }).select(withFile ? '+file' : '')
  const effective = effectiveTemplate(template, own)
  const source = { file: own ? own.file : template.file, fileName: own ? own.fileName : template.fileName }
  // Flipkart takes a filled file only on the account that downloaded the template: never fill one account's
  // file from another account's template (the shared one, or a wrong file in the Fresh template box).
  const fileProblem = template.marketplace === 'Flipkart' ? await wrongAccountProblem(source.fileName, account, { as: own ? 'copy' : 'shared' }) : null
  if (fileProblem && withFile) throw ApiError.badRequest(fileProblem)
  return { template, account, category, sources, effective, source, fileProblem }
}

async function runChecks(body) {
  const ctx = await loadContext(body)
  const problems = checkRows(ctx.effective, ctx.sources, body.rows)
  const duplicates = await findDuplicates(body.rows, { marketplace: ctx.template.marketplace, accountIds: [ctx.account._id], sameSaree: body.sameSaree })
  return { ctx, problems, duplicates, ok: problems.length === 0 && duplicates.length === 0 }
}

// POST /api/catalogue-builder/check  — the Save button: checks everything, makes nothing.
export async function check(req, res) {
  const { problems, duplicates, ok } = await runChecks(req.body)
  res.json({ ok, problems, duplicates })
}

export const safeName = (s) => s.replace(/[^a-z0-9 _-]+/gi, '').trim().replace(/\s+/g, '-')

// Flipkart only takes a filled template back under the exact name it was downloaded with ("The uploaded file
// is incorrect. Please download a new template and upload without changing the name."), so Flipkart files are
// downloaded under the name of the template file that was uploaded on Platform Templates. A " (1)" that the
// browser adds when the same file is downloaded twice is taken off. The ending stays as it was too: Flipkart
// names its templates .xls even though they are .xlsx inside, and takes them back that way.
export function marketplaceFileName(marketplace, templateFileName, fallback) {
  if (marketplace !== 'Flipkart' || !templateFileName) return fallback
  return templateFileName.replace(/[\\/]/g, '').replace(/\s*\(\d+\)(?=\.xlsx?$)/i, '')
}
const downloadName = (b, template) => b.downloadName || marketplaceFileName(b.marketplace, template?.fileName, b.fileName)


// Catalogues made before upload tracking have no events: their "made" event is their creation time.
export function eventsOf(b) {
  const events = (b.events || []).map((e) => ({ at: e.at, type: e.type, text: e.text || '' }))
  if (!events.some((e) => e.type === 'made')) events.unshift({ at: b.createdAt, type: 'made', text: `${b.rows.length} saree${b.rows.length === 1 ? '' : 's'}` })
  return events
}
// A saved catalogue has no form to mark: the message names every blocked word at once, so none is found one by one.
const firstProblems = (problems) => {
  const blocked = [...new Set(problems.filter((p) => p.blockedWord).map((p) => p.message))]
  return !problems[0].blockedWord ? problems[0].message : `${blocked.slice(0, 5).join(' ')}${blocked.length > 5 ? ` And ${blocked.length - 5} more.` : ''} Correct the text of these sarees (Fix on Upload History), then try again.`
}
export const sareeCount = (n) => `${n} saree${n === 1 ? '' : 's'}`

export function serializeBatch(b, { account, category, template } = {}) {
  const acc = account || b.account
  const cat = category || b.category
  const tpl = template || b.template
  return {
    id: String(b._id),
    batchCode: b.batchCode,
    marketplace: b.marketplace,
    account: acc?.label ? { id: String(acc._id), label: acc.label, storeName: acc.storeName } : { id: String(b.account) },
    category: cat?.name ? { id: String(cat._id), name: cat.name } : { id: String(b.category) },
    template: tpl?.name ? { id: String(tpl._id), name: tpl.name } : { id: String(b.template) },
    fileName: b.fileName,
    downloadName: downloadName(b, tpl?.fileName ? tpl : null),
    rows: b.rows.map((r) => ({ sku: r.sku, productName: r.productName, price: r.price, mrp: r.mrp, images: r.images, extra: fromMap(r.extra), group: r.group || '', live: (b.liveSkus || []).includes(r.skuKey), rejected: (b.rejected || []).find((x) => x.skuKey === r.skuKey)?.reason ?? null })),
    createdAt: b.createdAt,
    uploadStatus: uploadStatusOf(b),
    uploadedAt: b.uploadedAt || null,
    requestId: b.requestId || null,
    lastDownloadedAt: b.lastDownloadedAt || null,
    events: eventsOf(b),
  }
}

// POST /api/catalogue-builder/generate  — checks again, and only if all is clear makes the file.
export async function generate(req, res) {
  const { problems, duplicates, ok } = await runChecks(req.body)
  if (!ok) {
    return res.status(409).json({
      error: { message: duplicates.length ? 'Some SKUs or photos already exist. Nothing was made; fix them and save again.' : 'Some details are missing or not allowed. Nothing was made.' },
      problems,
      duplicates,
    })
  }
  const { template, account, category, sources, effective, source } = await loadContext(req.body, { withFile: true })
  let file
  try {
    file = await buildFile(effective, source.file, sources, listingsFor(template.marketplace, req.body.rows, account))
  } catch (err) {
    throw ApiError.badRequest(err.message)
  }
  const batchCode = `NC-${await nextSequence('catalogue-batch', 3000)}`
  const fileName = `${safeName(`${batchCode} ${account.label} ${category.name}`)}.xlsx`
  const batch = await CatalogueBatch.create({
    batchCode,
    marketplace: template.marketplace,
    account: account._id,
    category: category._id,
    template: template._id,
    rows: listingsFor(template.marketplace, req.body.rows, account).map(({ where: _where, ...r }) => ({ ...r, skuKey: skuKey(r.sku), extra: toMap(r.extra) })),
    fileName,
    downloadName: marketplaceFileName(template.marketplace, source.fileName, null),
    file,
    createdBy: req.user._id,
    events: [{ type: 'made', text: sareeCount(req.body.rows.length) }],
  })
  // Record each saree as a listing of the account, so future duplicate checks see it.
  await AccountCatalogue.insertMany(
    listingsFor(template.marketplace, req.body.rows, account).map((r) => ({ account: account._id, marketplace: account.marketplace, sellerSku: r.sku, sellerSkuKey: skuKey(r.sku), title: r.productName || null, status: 'Pending', source: 'app' })),
  )
  // Each saree becomes a Product (or is linked to the one with its SKU), so it is never typed twice.
  const products = await linkProducts(listingsFor(template.marketplace, req.body.rows, account), { accountIds: [account._id], sareeCategory: category._id, user: req.user })
  res.status(201).json({ batch: serializeBatch(batch, { account, category, template }), products })
}

// GET /api/catalogue-builder/batches
export async function listBatches(_req, res) {
  const batches = await CatalogueBatch.find().sort({ createdAt: -1 }).limit(200)
    .populate('account', 'label storeName').populate('category', 'name').populate('template', 'name fileName')
  res.json({ batches: batches.map((b) => serializeBatch(b)) })
}

// Records a download (one "downloaded" event per file per 10 minutes, so repeated clicks don't fill the history).
async function noteDownload(ids) {
  const now = new Date()
  await CatalogueBatch.updateMany({ _id: { $in: ids } }, { $set: { lastDownloadedAt: now } })
  await CatalogueBatch.updateMany(
    { _id: { $in: ids }, events: { $not: { $elemMatch: { type: 'downloaded', at: { $gt: new Date(now - 10 * 60 * 1000) } } } } },
    { $push: { events: { $each: [{ at: now, type: 'downloaded', text: '' }], $slice: -50 } } },
  )
}

// GET /api/catalogue-builder/batches/:id/file
export async function downloadBatch(req, res) {
  const b = await CatalogueBatch.findById(req.params.id).select('+file').populate('template', 'fileName')
  if (!b) throw ApiError.notFound('Catalogue not found.')
  await noteDownload([b._id])
  res.attachment(downloadName(b, b.template)).type(XLSX).send(b.file)
}

// DELETE /api/catalogue-builder/batches/:id  — e.g. the marketplace rejected the file; frees its SKUs again.
export async function removeBatch(req, res) {
  const b = await CatalogueBatch.findById(req.params.id)
  if (!b) throw ApiError.notFound('Catalogue not found.')
  // SKUs already live on the account stay recorded there, so they are never listed again by mistake.
  const live = new Set(b.liveSkus || [])
  await AccountCatalogue.deleteMany({ account: b.account, source: 'app', catalogue: null, sellerSkuKey: { $in: b.rows.map((r) => r.skuKey).filter((k) => !live.has(k)) } })
  await b.deleteOne()
  res.json({ ok: true })
}

// Takes sarees out of a catalogue for good and frees their SKUs on its account (so they can be listed later).
// event: 'left-out' (New Catalogue) or 'released' (a saree QC refused, released from Upload History).
async function takeOut(b, keys, event = 'left-out') {
  const keep = b.rows.filter((r) => !keys.has(r.skuKey))
  if (!keep.length) throw ApiError.badRequest('That would leave nothing in this catalogue. Delete it instead.')
  const gone = b.rows.filter((r) => keys.has(r.skuKey)).map((r) => r.skuKey)
  const names = b.rows.filter((r) => keys.has(r.skuKey)).map((r) => r.sku)
  b.rows = keep
  b.liveSkus = (b.liveSkus || []).filter((k) => !keys.has(k))
  b.rejected = (b.rejected || []).filter((x) => !keys.has(x.skuKey))
  addEvent(b, event, event === 'released' ? names.join(', ') : gone.join(', '))
  await AccountCatalogue.deleteMany({ account: b.account._id || b.account, source: 'app', catalogue: null, sellerSkuKey: { $in: gone } })
  await b.save()
}

// POST /api/catalogue-builder/batches/:id/leave-out  { skus: [sku] }  — e.g. a photo listing Flipkart refused as
// the same product: out of this catalogue (and the next Remake), its SKU freed on the account.
export async function leaveOutRows(req, res) {
  const b = await CatalogueBatch.findById(req.params.id).populate('account', 'label storeName').populate('category', 'name').populate('template', 'name fileName')
  if (!b) throw ApiError.notFound('Catalogue not found.')
  const keys = new Set((req.body?.skus || []).map((s) => skuKey(String(s))))
  const unknown = [...keys].filter((k) => !b.rows.some((r) => r.skuKey === k))
  if (!keys.size) throw ApiError.badRequest('Tick at least one saree.')
  if (unknown.length) throw ApiError.badRequest(`${unknown.join(', ')} ${unknown.length === 1 ? 'is' : 'are'} not in ${b.batchCode}.`)
  await takeOut(b, keys)
  res.json({ batch: serializeBatch(b) })
}

// POST /api/catalogue-builder/batches/:id/release  { sku }  — one saree QC refused (or that failed) is taken out of
// this catalogue on its own: the rest of the catalogue, and its live sarees, stay as they are. Its SKU is freed
// on the account and its Product stays, so it can be fixed and listed again in a new catalogue later.
// A live saree can't be released: it is on the marketplace.
export async function releaseRow(req, res) {
  const b = await CatalogueBatch.findById(req.params.id).populate('account', 'label storeName').populate('category', 'name').populate('template', 'name fileName')
  if (!b) throw ApiError.notFound('Catalogue not found.')
  const key = skuKey(String(req.body?.sku || ''))
  const row = b.rows.find((r) => r.skuKey === key)
  if (!row) throw ApiError.badRequest(`${req.body?.sku || 'That saree'} is not in ${b.batchCode}.`)
  if ((b.liveSkus || []).includes(key)) throw ApiError.badRequest(`${row.sku} is live. Only a saree that failed or was refused can be released.`)
  if (b.rows.length === 1) throw ApiError.badRequest(`${row.sku} is the only saree in ${b.batchCode}. Delete the catalogue instead.`)
  await takeOut(b, new Set([key]), 'released')
  res.json({ batch: serializeBatch(b) })
}

// POST /api/catalogue-builder/batches/:id/live  { skus: [sku] }  — which of this catalogue's sarees are already live
// on its account (e.g. 5 of a file passed QC). Remake leaves them out, and the account keeps them as uploaded, so
// the same SKU can't be listed there again. The list replaces the previous one (untick to undo).
export async function markLive(req, res) {
  const b = await CatalogueBatch.findById(req.params.id).populate('account', 'label storeName').populate('category', 'name').populate('template', 'name fileName')
  if (!b) throw ApiError.notFound('Catalogue not found.')
  const want = new Set((req.body?.skus || []).map((s) => skuKey(String(s))))
  const keys = b.rows.map((r) => r.skuKey)
  const unknown = [...want].filter((k) => !keys.includes(k))
  if (unknown.length) throw ApiError.badRequest(`${unknown.join(', ')} ${unknown.length === 1 ? 'is' : 'are'} not in ${b.batchCode}.`)
  const before = new Set(b.liveSkus || [])
  b.liveSkus = keys.filter((k) => want.has(k))
  b.rejected = (b.rejected || []).filter((x) => !want.has(x.skuKey))
  const added = b.liveSkus.filter((k) => !before.has(k)).length
  const removed = [...before].filter((k) => !want.has(k)).length
  if (added || removed) addEvent(b, 'live', `${b.liveSkus.length} of ${b.rows.length} live${removed ? ` (${removed} unticked)` : ''}`)
  await b.save()
  const accountId = b.account._id || b.account
  await AccountCatalogue.updateMany({ account: accountId, source: 'app', sellerSkuKey: { $in: b.liveSkus } }, { $set: { status: 'Uploaded' } })
  // Unticked: back to waiting for QC if the file was uploaded, otherwise to not uploaded yet.
  await AccountCatalogue.updateMany({ account: accountId, source: 'app', sellerSkuKey: { $in: keys.filter((k) => !want.has(k)) }, status: 'Uploaded' }, { $set: { status: b.uploadedAt ? 'Processing' : 'Pending' } })
  res.json({ batch: serializeBatch(b) })
}

// POST /api/catalogue-builder/batches/:id/remake  — makes the file again from the saved sarees, with the
// account's template as it is now. For when Flipkart refuses a file ("Feed is already present"): download a new
// template in Seller Hub, upload it for the account on Platform Templates, then remake. Same catalogue, same
// SKUs: nothing is typed again and the duplicate check isn't run again (these SKUs are this catalogue's own).
export async function remakeBatch(req, res) {
  const b = await CatalogueBatch.findById(req.params.id)
  if (!b) throw ApiError.notFound('Catalogue not found.')
  const ctx = await loadContext({ templateId: b.template, accountId: b.account, categoryId: b.category }, { withFile: true })
  // body.fill: { [field]: value } for a field the template now asks for and the saved sarees don't have
  // (e.g. Meesho's newer "Wrong/Defective Return Discount(₹)"): given to every saree that has it empty, and kept.
  const fill = Object.fromEntries(Object.entries(req.body?.fill || {}).map(([k, v]) => [String(k), String(v ?? '').trim()]).filter(([, v]) => v))
  let saved = b.rows.map((r) => {
    const extra = fromMap(r.extra)
    for (const [k, v] of Object.entries(fill)) if (!String(extra[k] ?? '').trim()) extra[k] = v
    return { sku: r.sku, productName: r.productName, price: r.price, mrp: r.mrp, images: [...r.images], extra, group: r.group || '' }
  })
  // body.leaveOut: SKUs to take out of this catalogue for good (e.g. a photo listing the marketplace would refuse
  // as the same product): removed from it, and their SKUs freed on the account.
  const leaveOut = new Set((req.body?.leaveOut || []).map((s) => skuKey(String(s))))
  if (leaveOut.size) {
    await takeOut(b, leaveOut)
    saved = saved.filter((r) => !leaveOut.has(skuKey(r.sku)))
  }
  // Sarees already live on the account (marked "Live") stay out of the new file.
  const live = new Set(b.liveSkus || [])
  const pending = saved.filter((r) => !live.has(skuKey(r.sku)))
  if (!pending.length) throw ApiError.badRequest(`Every saree in ${b.batchCode} is marked live: there is nothing left to remake.`)
  const rows = listingsFor(ctx.template.marketplace, pending, ctx.account)
  // A Meesho catalogue holding photo listings (002, 003 … of a colour) keeps them only while photo listings are on
  // for the account: never drop them without being asked.
  if (rows.length < pending.length && !req.body?.dropPhotoListings) {
    const n = pending.length - rows.length
    return res.status(409).json({
      error: { message: `Not remade: ${b.batchCode} has ${n} photo listing${n === 1 ? '' : 's'}, and Meesho gets them only when “Photo listings” is on for ${ctx.account.label}. Switch it on in Seller Accounts (edit the account), then press Remake again.`, code: 'PHOTO_LISTINGS' },
      problems: [],
      duplicates: [],
    })
  }
  const problems = checkRows(ctx.effective, ctx.sources, rows)
  if (problems.length) {
    // Fields every saree is missing that can be typed once for all of them (the Return Discount).
    const ask = [...new Set(problems.filter((p) => p.source === 'row' && isReturnDiscount(p.field)).map((p) => p.field))]
    const only = ask.length && problems.every((p) => ask.includes(p.field))
    return res.status(409).json({ error: { message: `Not remade: ${firstProblems(problems)}` }, problems, duplicates: [], ask: only ? ask : [] })
  }
  const warnings = await findLookalikes(rows, { marketplace: ctx.template.marketplace, accountIds: [ctx.account._id], exceptBatchId: b._id, also: saved.filter((r) => live.has(skuKey(r.sku))) })
  if (warnings.length && !req.body?.acceptWarnings) {
    return res.status(409).json({
      error: { message: `${warnings.length} photo listing${warnings.length === 1 ? '' : 's'} may be refused as the same product. Leave ${warnings.length === 1 ? 'it' : 'them'} out, or remake anyway.`, code: 'LOOKALIKE' },
      problems: [],
      duplicates: [],
      warnings,
    })
  }
  try {
    b.file = await buildFile(ctx.effective, ctx.source.file, ctx.sources, rows)
  } catch (err) {
    throw ApiError.badRequest(err.message)
  }
  b.downloadName = marketplaceFileName(ctx.template.marketplace, ctx.source.fileName, null)
  const dropped = pending.filter((r) => !rows.includes(r)).map((r) => skuKey(r.sku))
  if (Object.keys(fill).length) {
    // Keep the typed values with the catalogue, so the next Remake doesn't ask again.
    b.rows = b.rows.map((r, i) => ({ ...r.toObject(), extra: toMap(saved[i].extra) }))
  }
  if (dropped.length) {
    b.rows = b.rows.filter((r) => !dropped.includes(r.skuKey))
    await AccountCatalogue.deleteMany({ account: b.account, source: 'app', catalogue: null, sellerSkuKey: { $in: dropped } })
  }
  // A remade file is a new file: it hasn't been uploaded yet. Refused sarees in it are being tried again.
  const wasUploaded = Boolean(b.uploadedAt)
  const inFile = new Set(rows.map((r) => skuKey(r.sku)))
  const retried = (b.rejected || []).filter((x) => inFile.has(x.skuKey))
  b.uploadedAt = null
  b.requestId = null
  b.rejected = (b.rejected || []).filter((x) => !inFile.has(x.skuKey))
  addEvent(b, 'remade', `${sareeCount(rows.length)} in the new file${retried.length ? ` (${retried.length} refused at QC before)` : ''}${wasUploaded ? '; mark it uploaded again once you upload it' : ''}`)
  await b.save()
  await AccountCatalogue.updateMany({ account: b.account, source: 'app', sellerSkuKey: { $in: [...inFile] }, status: { $in: ['Processing', 'Rejected'] } }, { $set: { status: 'Pending' } })
  res.json({ batch: serializeBatch(b, { account: ctx.account, category: ctx.category, template: ctx.template }) })
}

// POST /api/catalogue-builder/images (multipart: images[])  — uploads photos and returns their links.
export async function uploadImages(req, res) {
  if (!req.files?.length) throw ApiError.badRequest('Choose at least one photo.')
  const images = []
  for (const f of req.files) images.push(await hostImage(f.buffer, f.originalname))
  res.json({ images })
}

// ---- Several accounts of one platform at once ------------------------------------------------------
// body: { templateId, categoryId, accountIds, rows }. One list of sarees goes to every chosen account,
// with the same SKUs (one SKU per saree across all platforms and accounts).
// Every SKU is checked against what is already in the CHOSEN accounts, every main photo against all accounts,
// and both against the other rows; the same saree going to several chosen accounts in this batch is not a
// clash. Any clash blocks everything.
// When all is clear, one file per account is made, each with that account's own details.

async function runChecksAll(body) {
  const contexts = []
  for (const accountId of body.accountIds) contexts.push(await loadContext({ templateId: body.templateId, categoryId: body.categoryId, accountId }))
  const seen = new Set()
  const problems = []
  for (const ctx of contexts) {
    for (const p of checkRows(ctx.effective, ctx.sources, body.rows)) {
      // Account details differ per account: say which account a missing one belongs to.
      // A field only this account's own template file has (a newer Flipkart/Meesho file) has no box on the screen.
      const onlyInOwnFile = !ctx.template.columns.some((c) => c.header === p.field)
      const message = onlyInOwnFile
        ? `${ctx.account.label}: ${p.field} is new in this account's ${ctx.template.marketplace} template file and has no value. On Platform Templates, upload this file as the main ${ctx.template.marketplace} template too (your settings are kept), then fill ${p.field} there.`
        : p.source === 'account' ? `${ctx.account.label}: ${p.message}` : p.message
      const key = `${p.row}|${p.field}|${message}`
      if (seen.has(key)) continue
      seen.add(key)
      problems.push({ ...p, message })
    }
  }
  const duplicates = await findDuplicates(body.rows, { marketplace: contexts[0].template.marketplace, accountIds: contexts.map((c) => c.account._id), skuAccountIds: body.skuAccountIds, sameSaree: body.sameSaree })
  return { contexts, problems, duplicates, ok: problems.length === 0 && duplicates.length === 0 }
}

// POST /api/catalogue-builder/check-all
export async function checkAll(req, res) {
  const { problems, duplicates, ok } = await runChecksAll(req.body)
  res.json({ ok, problems, duplicates })
}

// POST /api/catalogue-builder/generate-all
export async function generateAll(req, res) {
  const { contexts, problems, duplicates, ok } = await runChecksAll(req.body)
  if (!ok) {
    return res.status(409).json({
      error: { message: duplicates.length ? 'Some SKUs or photos already exist. Nothing was made for any account; fix them and save again.' : 'Some details are missing or not allowed. Nothing was made.' },
      problems,
      duplicates,
    })
  }
  const built = await buildFilesFor(req.body, contexts)
  res.status(201).json({ batches: await saveBatches(req.body, built, req.user) })
}

// Every account's file for one platform, built before anything is saved, so a problem with one account
// makes nothing at all. The file-making itself is the same as for one account (loadContext + buildFile).
async function buildFilesFor(body, contexts) {
  const built = []
  for (const { account } of contexts) {
    const ctx = await loadContext({ templateId: body.templateId, categoryId: body.categoryId, accountId: account._id }, { withFile: true })
    try {
      built.push({ ctx, file: await buildFile(ctx.effective, ctx.source.file, ctx.sources, listingsFor(ctx.template.marketplace, body.rows, ctx.account)) })
    } catch (err) {
      throw ApiError.badRequest(`${ctx.account.label}: ${err.message}`)
    }
  }
  return built
}

// Saves one catalogue per account (file + its SKUs recorded on the account) and returns them for the screen.
async function saveBatches(body, built, user) {
  const batches = []
  for (const { ctx: { template, account, category, source }, file } of built) {
    const rows = listingsFor(template.marketplace, body.rows, account)
    const batchCode = `NC-${await nextSequence('catalogue-batch', 3000)}`
    const batch = await CatalogueBatch.create({
      batchCode,
      marketplace: template.marketplace,
      account: account._id,
      category: category._id,
      template: template._id,
      rows: rows.map(({ where: _where, ...r }) => ({ ...r, skuKey: skuKey(r.sku), extra: toMap(r.extra) })),
      fileName: `${safeName(`${batchCode} ${account.label} ${category.name}`)}.xlsx`,
      downloadName: marketplaceFileName(template.marketplace, source.fileName, null),
      file,
      createdBy: user._id,
      events: [{ type: 'made', text: sareeCount(rows.length) }],
    })
    await AccountCatalogue.insertMany(
      rows.map((r) => ({ account: account._id, marketplace: account.marketplace, sellerSku: r.sku, sellerSkuKey: skuKey(r.sku), title: r.productName || null, status: 'Pending', source: 'app' })),
    )
    // Each saree becomes a Product (or is linked to the one with its SKU), so it is never typed twice.
    await linkProducts(rows, { accountIds: [account._id], sareeCategory: category._id, user })
    batches.push(serializeBatch(batch, { account, category, template }))
  }
  return batches
}

// POST /api/catalogue-builder/sku-check  { skus, accountIds }: the SKUs that already exist in any account, on
// Meesho or Flipkart. New Catalogue asks this while SKUs are typed, and before it opens the review step.
export async function skuCheck(req, res) {
  res.json({ taken: [...(await takenSkus(req.body.skus, { accountIds: req.body.accountIds })).values()] })
}

// ---- Meesho and Flipkart together --------------------------------------------------------------------
// body: { categoryId, groups: [{ templateId, accountIds, rows }] }, one group per platform. The sarees are
// typed once on the screen; each group carries them as that platform's rows (its own prices and fields),
// in the same order, so row i is the same saree in every group.
// Each group is checked and its files are made exactly as "several accounts of one platform" does
// (generate-all). The same saree going to Meesho and to Flipkart is not a clash (one SKU per saree across
// platforms). Any problem in any group blocks everything: nothing is made for any account.

async function runChecksMulti(body) {
  const groups = []
  // A SKU is checked against the accounts of both platforms, so every group knows all the accounts of this Save.
  const skuAccountIds = body.groups.flatMap((g) => g.accountIds)
  for (const g of body.groups) groups.push({ body: { ...g, categoryId: body.categoryId }, ...(await runChecksAll({ ...g, categoryId: body.categoryId, skuAccountIds, sameSaree: body.sameSaree })) })
  const markets = groups.map((g) => g.contexts[0].template.marketplace)
  if (new Set(markets).size !== markets.length) throw ApiError.badRequest('Choose one template per platform.')
  const many = groups.length > 1
  const seen = new Set()
  const problems = []
  const duplicates = []
  groups.forEach((g, i) => {
    for (const p of g.problems) {
      // Say which platform a problem is on; a missing account detail already names its account.
      const message = many && p.source !== 'account' ? `${markets[i]}: ${p.message}` : p.message
      const key = `p|${p.row}|${p.field}|${message}`
      if (!seen.has(key)) { seen.add(key); problems.push({ ...p, message, marketplace: markets[i] }) }
    }
    for (const d of g.duplicates) {
      // A clash inside the list (same SKU or photo twice) shows up once for each platform: report it once.
      const key = `d|${d.row}|${d.message}`
      if (!seen.has(key)) { seen.add(key); duplicates.push({ ...d, marketplace: markets[i] }) }
    }
  })
  duplicates.sort((a, b) => a.row - b.row)
  const accountProblems = await templateFileProblems(groups.flatMap((g) => g.contexts))
  // Photo listings whose main photo only looks close to another's: a marketplace may still call them the same
  // product. A warning: Save goes ahead once the seller says so (acceptWarnings).
  const warnings = []
  for (const [i, g] of groups.entries()) {
    const accountIds = g.contexts.map((c) => c.account._id)
    // Each account gets the listings its file holds (Meesho: photo listings only where switched on).
    const rowsOf = new Map()
    for (const c of g.contexts) {
      const kept = listingsFor(markets[i], g.body.rows, c.account)
      for (const r of kept) rowsOf.set(r, true)
    }
    const listed = g.body.rows.map((r) => (rowsOf.has(r) ? r : { ...r, images: [] }))
    for (const w of await findLookalikes(listed, { marketplace: markets[i], accountIds })) {
      if (!warnings.some((x) => x.row === w.row)) warnings.push({ ...w, marketplace: markets[i] })
    }
  }
  warnings.sort((a, b) => a.row - b.row)
  const warned = warnings.length > 0 && !body.acceptWarnings
  const wordReports = groups.map((g) => wordReport(g.contexts[0].effective, g.contexts[0].sources, g.body.rows))
  return { groups, problems, duplicates, accountProblems, warnings, wordReports, ok: problems.length === 0 && duplicates.length === 0 && accountProblems.length === 0 && !warned }
}

// Flipkart takes each downloaded template file only once ("Feed is already present in our system"): an account
// whose current template file already made a catalogue here needs a fresh download before the next one.
async function templateFileProblems(contexts) {
  const out = []
  for (const ctx of contexts) {
    if (ctx.template.marketplace !== 'Flipkart') continue
    if (ctx.fileProblem) {
      out.push({ accountId: String(ctx.account._id), marketplace: 'Flipkart', message: ctx.fileProblem })
      continue
    }
    const name = marketplaceFileName('Flipkart', ctx.source.fileName, null)
    const used = name && await CatalogueBatch.findOne({ account: ctx.account._id, marketplace: 'Flipkart', downloadName: name }).select('batchCode createdAt').sort({ createdAt: -1 })
    if (used) {
      out.push({
        accountId: String(ctx.account._id),
        marketplace: 'Flipkart',
        message: `${ctx.account.label}: its Flipkart template (${name}) was already used for ${used.batchCode}. Flipkart takes a template file only once (“Feed is already present”). Download a fresh template in Seller Hub and drop it in the Fresh template box next to ${ctx.account.label}.`,
      })
    }
  }
  return out
}

// POST /api/catalogue-builder/check-multi
export async function checkMulti(req, res) {
  const { problems, duplicates, accountProblems, warnings, wordReports, ok } = await runChecksMulti(req.body)
  res.json({ ok, problems, duplicates, accountProblems, warnings, wordReports })
}

// POST /api/catalogue-builder/check-words  (the same body)  — only the blocked words, for the report in step 5.
// It reads the text as it goes into each file, with what is saved on the category and the template.
export async function checkWords(req, res) {
  const wordReports = []
  for (const g of req.body.groups) {
    const ctx = await loadContext({ templateId: g.templateId, accountId: g.accountIds[0], categoryId: req.body.categoryId })
    wordReports.push(wordReport(ctx.effective, ctx.sources, g.rows))
  }
  res.json({ wordReports })
}

// POST /api/catalogue-builder/generate-multi
export async function generateMulti(req, res) {
  const { groups, problems, duplicates, accountProblems, warnings, wordReports, ok } = await runChecksMulti(req.body)
  if (!ok) {
    const onlyWarnings = !problems.length && !duplicates.length && !accountProblems.length
    return res.status(409).json({
      error: {
        message: onlyWarnings
          ? `${warnings.length} photo listing${warnings.length === 1 ? '' : 's'} may be refused as the same product. Leave ${warnings.length === 1 ? 'it' : 'them'} out, or save anyway.`
          : duplicates.length ? 'Some SKUs or photos already exist. Nothing was made for any account; fix them and save again.' : accountProblems.length && !problems.length ? accountProblems[0].message : problems.every((p) => p.blockedWord) ? 'The listing text has blocked words. Nothing was made; fix them in the blocked words report and try again.' : 'Some details are missing or not allowed. Nothing was made.',
        code: onlyWarnings ? 'LOOKALIKE' : undefined,
      },
      problems,
      duplicates,
      accountProblems,
      warnings,
      wordReports,
    })
  }
  // Every file of every platform first; only then save any of them.
  const built = []
  for (const g of groups) built.push(await buildFilesFor(g.body, g.contexts))
  const batches = []
  for (const [i, g] of groups.entries()) batches.push(...(await saveBatches(g.body, built[i], req.user)))
  res.status(201).json({ batches })
}

// GET /api/catalogue-builder/batches/zip?ids=a,b  — several files in one download.
export async function downloadZip(req, res) {
  const ids = String(req.query.ids || '').split(',').filter((id) => /^[0-9a-f]{24}$/i.test(id)).slice(0, 50)
  if (!ids.length) throw ApiError.badRequest('Choose the catalogues to download.')
  const batches = await CatalogueBatch.find({ _id: { $in: ids } }).select('+file')
    .populate('template', 'fileName').populate('account', 'label')
  if (!batches.length) throw ApiError.notFound('Catalogue not found.')
  const zip = new JSZip()
  for (const b of batches) {
    const name = downloadName(b, b.template)
    // Flipkart files all keep the template's own name, so each goes in a folder named after its catalogue and account.
    if (name !== b.fileName) zip.file(`${safeName(`${b.batchCode} ${b.account?.label || ''}`)}/${name}`, b.file)
    else zip.file(b.fileName, b.file)
  }
  await noteDownload(batches.map((b) => b._id))
  const name = batches.length === 1 ? batches[0].fileName.replace(/\.xlsx$/, '.zip') : `${batches.map((b) => b.batchCode).join('_')}.zip`
  res.attachment(name).type('application/zip').send(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }))
}

// ---- Upload tracking (Phase 5) ----------------------------------------------------------------------
// Neither Flipkart nor Meesho lets an app upload new listings (Flipkart's Seller API only changes listings that
// already exist; Meesho has no seller API). So you upload each file on the seller panel yourself, and these
// routes record it. The sarees of an uploaded file wait for QC (listing status Processing) until you mark them live.

const populateBatch = (q) => q.populate('account', 'label storeName').populate('category', 'name').populate('template', 'name fileName')

// POST /api/catalogue-builder/batches/:id/uploaded  { requestId? }  — "I uploaded this file on the seller panel".
// Pressing it again only updates the request ID.
export async function markUploaded(req, res) {
  const b = await populateBatch(CatalogueBatch.findById(req.params.id))
  if (!b) throw ApiError.notFound('Catalogue not found.')
  const requestId = String(req.body?.requestId ?? '').trim().slice(0, 100) || null
  const first = !b.uploadedAt
  if (first) b.uploadedAt = new Date()
  if (first || requestId !== (b.requestId || null)) addEvent(b, 'uploaded', requestId ? `Request ID ${requestId}` : '')
  b.requestId = requestId
  await b.save()
  const live = new Set(b.liveSkus || [])
  await AccountCatalogue.updateMany(
    { account: b.account._id, source: 'app', sellerSkuKey: { $in: b.rows.map((r) => r.skuKey).filter((k) => !live.has(k)) }, status: 'Pending' },
    { $set: { status: 'Processing', lastUploadedAt: b.uploadedAt } },
  )
  res.json({ batch: serializeBatch(b) })
}

// POST /api/catalogue-builder/batches/:id/not-uploaded  — undo: the file wasn't uploaded after all.
export async function markNotUploaded(req, res) {
  const b = await populateBatch(CatalogueBatch.findById(req.params.id))
  if (!b) throw ApiError.notFound('Catalogue not found.')
  if (b.uploadedAt) {
    b.uploadedAt = null
    b.requestId = null
    addEvent(b, 'not-uploaded')
    await b.save()
    await AccountCatalogue.updateMany(
      { account: b.account._id, source: 'app', sellerSkuKey: { $in: b.rows.map((r) => r.skuKey) }, status: 'Processing' },
      { $set: { status: 'Pending', lastUploadedAt: null } },
    )
  }
  res.json({ batch: serializeBatch(b) })
}

// GET /api/catalogue-builder/uploads?account=&marketplace=&status=&q=&page=&limit=
// Upload History: every file made on New Catalogue with its upload status, the count per status (for the
// account / marketplace chosen) and the latest activity across them (for the Dashboard).
export async function uploads(req, res) {
  const { account, marketplace, status, q } = req.query
  const filter = {}
  if (account && /^[0-9a-f]{24}$/i.test(account)) filter.account = account
  if (marketplace === 'Flipkart' || marketplace === 'Meesho') filter.marketplace = marketplace
  const all = await populateBatch(CatalogueBatch.find(filter).sort({ createdAt: -1 }).limit(1000))
  const counts = Object.fromEntries(UPLOAD_STATUSES.map((s) => [s, 0]))
  for (const b of all) counts[uploadStatusOf(b)] += 1
  const needle = String(q || '').trim().toUpperCase()
  const matching = all.filter((b) =>
    (!UPLOAD_STATUSES.includes(status) || uploadStatusOf(b) === status) &&
    (!needle || b.batchCode.toUpperCase().includes(needle) || (b.requestId || '').toUpperCase().includes(needle) || b.rows.some((r) => r.skuKey.includes(needle))))
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100)
  const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1)
  const activity = all
    .flatMap((b) => eventsOf(b).map((e) => ({ ...e, batchId: String(b._id), batchCode: b.batchCode, marketplace: b.marketplace, account: b.account?.label || '' })))
    .sort((x, y) => new Date(y.at) - new Date(x.at))
    .slice(0, 10)
  res.json({
    batches: matching.slice((page - 1) * limit, page * limit).map((b) => serializeBatch(b)),
    total: matching.length,
    page,
    limit,
    counts,
    sareesWaiting: all.filter((b) => b.uploadedAt).reduce((n, b) => n + b.rows.length - (b.liveSkus || []).length, 0),
    activity,
  })
}

// ---- QC results, fixing and retrying (Phase 5) ------------------------------------------------------

// What a read result file says about the sarees of one made file.
export function qcSummary(b, parsed) {
  const liveNow = new Set(b.liveSkus || [])
  const summary = { marketplace: parsed.marketplace, live: [], rejected: [], noResult: [], alreadyLive: [], notInFile: [], otherRows: parsed.unmatched }
  for (const r of b.rows) {
    const hit = parsed.found.get(r.skuKey)
    if (!hit) summary.notInFile.push(r.sku)
    else if (liveNow.has(r.skuKey)) summary.alreadyLive.push(r.sku)
    else if (hit.result === 'live') summary.live.push({ sku: r.sku, fsn: hit.fsn })
    else if (hit.result === 'rejected') summary.rejected.push({ sku: r.sku, reason: hit.reason })
    else summary.noResult.push(r.sku)
  }
  return summary
}

// Saves it: live and refused sarees on the made file and on the account's listing records.
export async function saveQcSummary(b, summary) {
  const liveKeys = summary.live.map((x) => skuKey(x.sku))
  const refused = new Map(summary.rejected.map((x) => [skuKey(x.sku), x.reason]))
  b.liveSkus = [...new Set([...(b.liveSkus || []), ...liveKeys])]
  const at = new Date()
  b.rejected = [
    ...(b.rejected || []).filter((x) => !refused.has(x.skuKey) && !liveKeys.includes(x.skuKey)),
    ...[...refused].map(([key, reason]) => ({ skuKey: key, reason: reason.slice(0, 2000), at })),
  ]
  // A file with a QC result was uploaded, even if it wasn't marked.
  if (!b.uploadedAt && (liveKeys.length || refused.size)) b.uploadedAt = at
  addEvent(b, 'qc-result', [`${liveKeys.length} live`, `${refused.size} refused`, summary.noResult.length ? `${summary.noResult.length} without a result yet` : ''].filter(Boolean).join(', '))
  await b.save()
  const accountId = b.account._id || b.account
  for (const x of summary.live) {
    const set = { status: 'Uploaded', lastSyncedAt: at }
    await AccountCatalogue.updateOne({ account: accountId, source: 'app', sellerSkuKey: skuKey(x.sku) }, { $set: set })
    // The FSN (Flipkart's product ID) once Flipkart made the product; never replaces one already recorded.
    if (x.fsn) await AccountCatalogue.updateOne({ account: accountId, source: 'app', sellerSkuKey: skuKey(x.sku), marketplaceProductId: null }, { $set: { marketplaceProductId: x.fsn.slice(0, 100) } })
  }
  if (refused.size) await AccountCatalogue.updateMany({ account: accountId, source: 'app', sellerSkuKey: { $in: [...refused.keys()] } }, { $set: { status: 'Rejected', lastSyncedAt: at } })
}

// POST /api/catalogue-builder/batches/:id/qc-result?dryRun=true  (multipart: file)
// Reads the result file the seller panel gives back after QC (the template with Flipkart's "Catalog QC Status" /
// "QC Failed Reason" or Meesho's "ERROR STATUS" / "ERROR MESSAGE" filled in) and marks each saree of this file live
// or refused, with the reason. dryRun only shows what it found. Sarees already live stay live.
export async function importQcResult(req, res) {
  if (!req.file) throw ApiError.badRequest('Choose the QC result file.')
  const b = await populateBatch(CatalogueBatch.findById(req.params.id))
  if (!b) throw ApiError.notFound('Catalogue not found.')
  let parsed
  try {
    parsed = await readQcResult(req.file.buffer, { wantedKeys: b.rows.map((r) => r.skuKey) })
  } catch (err) {
    throw ApiError.badRequest(err.message)
  }
  if (parsed.marketplace !== b.marketplace) {
    throw ApiError.badRequest(`This looks like a ${parsed.marketplace} result file, but ${b.batchCode} is for ${b.account.label} on ${b.marketplace}.`)
  }
  if (!parsed.found.size) {
    throw ApiError.badRequest(`None of the ${b.rows.length} SKUs of ${b.batchCode} are in this file. Is it the result of another file?`)
  }
  const summary = qcSummary(b, parsed)
  summary.newWords = b.marketplace === 'Meesho' ? newRefusedWords(summary.rejected.map((x) => x.reason), await loadMeeshoWords()) : []
  if (req.query.dryRun === 'true') return res.json({ summary })
  await saveQcSummary(b, summary)
  res.json({ summary, batch: serializeBatch(b) })
}

// A new main photo must not be the main photo of another saree (the same link). Returns the problem, or null.
export async function mainPhotoClash(main, key) {
  const clash = await CatalogueBatch.findOne({ rows: { $elemMatch: { 'images.0': main, skuKey: { $ne: key } } } }).select('batchCode rows.sku rows.skuKey rows.images').lean()
  const other = clash?.rows.find((r) => r.images?.[0] === main && r.skuKey !== key)
  return other ? `That main photo is already the main photo of ${other.sku} (${clash.batchCode}). Put a different photo first.` : null
}

// PATCH /api/catalogue-builder/batches/:id/rows  { sku, productName, price, mrp, images, extra }
// Fixes one saree of a made file (e.g. what QC refused) before Retry. The SKU stays: it names the listing.
export async function fixRow(req, res) {
  const b = await populateBatch(CatalogueBatch.findById(req.params.id))
  if (!b) throw ApiError.notFound('Catalogue not found.')
  const key = skuKey(req.body.sku)
  const row = b.rows.find((r) => r.skuKey === key)
  if (!row) throw ApiError.badRequest(`${req.body.sku} is not in ${b.batchCode}.`)
  if ((b.liveSkus || []).includes(key)) throw ApiError.badRequest(`${row.sku} is live already. Change a live listing on the seller panel.`)
  const main = String(req.body.images[0] || '').trim()
  if (!main) throw ApiError.badRequest('Keep at least one photo: the first one is the main photo.', { images: 'Add a photo' })
  if (main !== String(row.images?.[0] || '')) {
    const clash = await mainPhotoClash(main, key)
    if (clash) throw ApiError.badRequest(clash, { images: 'Same main photo as another saree' })
  }
  const changed = []
  if (req.body.productName !== row.productName) changed.push('name')
  if (req.body.price !== row.price || req.body.mrp !== row.mrp) changed.push('price')
  if (JSON.stringify(req.body.images) !== JSON.stringify(row.images)) changed.push('photos')
  const extra = { ...fromMap(row.extra), ...req.body.extra }
  if (JSON.stringify(extra) !== JSON.stringify(fromMap(row.extra))) changed.push('details')
  if (changed.length) {
    row.productName = req.body.productName
    row.price = req.body.price
    row.mrp = req.body.mrp
    row.images = req.body.images
    row.extra = toMap(extra)
    addEvent(b, 'fixed', `${row.sku}: ${changed.join(', ')}`)
    await b.save()
  }
  res.json({ batch: serializeBatch(b) })
}

// POST /api/catalogue-builder/batches/:id/retry  { acceptWarnings?, fill? }
// A new file with only the sarees QC refused (fix them first), for the same account, with its current template.
// They move to a new catalogue (NC-…), so this file keeps its own upload and QC record for the rest. If every saree
// of this file was refused (and none is live), the file is simply made again.
export async function retryRejected(req, res) {
  const b = await CatalogueBatch.findById(req.params.id)
  if (!b) throw ApiError.notFound('Catalogue not found.')
  const live = new Set(b.liveSkus || [])
  const refused = new Set((b.rejected || []).map((x) => x.skuKey).filter((k) => !live.has(k)))
  if (!refused.size) throw ApiError.badRequest(`No saree of ${b.batchCode} was refused at QC. Read its QC result file first.`)
  const keep = b.rows.filter((r) => !refused.has(r.skuKey))
  if (!keep.length) return remakeBatch(req, res)

  const ctx = await loadContext({ templateId: b.template, accountId: b.account, categoryId: b.category }, { withFile: true })
  const fill = Object.fromEntries(Object.entries(req.body?.fill || {}).map(([k, v]) => [String(k), String(v ?? '').trim()]).filter(([, v]) => v))
  const saved = b.rows.filter((r) => refused.has(r.skuKey)).map((r) => {
    const extra = fromMap(r.extra)
    for (const [k, v] of Object.entries(fill)) if (!String(extra[k] ?? '').trim()) extra[k] = v
    return { sku: r.sku, productName: r.productName, price: r.price, mrp: r.mrp, images: [...r.images], extra, group: r.group || '' }
  })
  const rows = listingsFor(ctx.template.marketplace, saved, ctx.account)
  if (rows.length < saved.length) {
    return res.status(409).json({ error: { message: `Not made: these include photo listings, and Meesho gets them only when “Photo listings” is on for ${ctx.account.label}. Switch it on in Seller Accounts, then press Retry again.`, code: 'PHOTO_LISTINGS' }, problems: [], duplicates: [] })
  }
  const problems = checkRows(ctx.effective, ctx.sources, rows)
  if (problems.length) {
    const ask = [...new Set(problems.filter((p) => p.source === 'row' && isReturnDiscount(p.field)).map((p) => p.field))]
    const only = ask.length && problems.every((p) => ask.includes(p.field))
    return res.status(409).json({ error: { message: `Not made: ${firstProblems(problems)}` }, problems, duplicates: [], ask: only ? ask : [] })
  }
  const warnings = await findLookalikes(rows, { marketplace: ctx.template.marketplace, accountIds: [ctx.account._id], exceptBatchId: b._id, also: keep.map((r) => ({ sku: r.sku, images: r.images, extra: fromMap(r.extra) })) })
  if (warnings.length && !req.body?.acceptWarnings) {
    return res.status(409).json({ error: { message: `${warnings.length} photo listing${warnings.length === 1 ? '' : 's'} may be refused as the same product again.`, code: 'LOOKALIKE' }, problems: [], duplicates: [], warnings })
  }
  let file
  try {
    file = await buildFile(ctx.effective, ctx.source.file, ctx.sources, rows)
  } catch (err) {
    throw ApiError.badRequest(err.message)
  }
  const batchCode = `NC-${await nextSequence('catalogue-batch', 3000)}`
  const moved = rows.map((r) => skuKey(r.sku))
  const fresh = await CatalogueBatch.create({
    batchCode,
    marketplace: b.marketplace,
    account: b.account,
    category: b.category,
    template: b.template,
    rows: rows.map(({ where: _where, ...r }) => ({ ...r, skuKey: skuKey(r.sku), extra: toMap(r.extra) })),
    fileName: `${safeName(`${batchCode} ${ctx.account.label} ${ctx.category.name}`)}.xlsx`,
    downloadName: marketplaceFileName(ctx.template.marketplace, ctx.source.fileName, null),
    file,
    createdBy: req.user._id,
    events: [{ type: 'made', text: `Retry of ${b.batchCode}: ${sareeCount(rows.length)} refused at QC` }],
  })
  b.rows = keep
  b.rejected = (b.rejected || []).filter((x) => !moved.includes(x.skuKey))
  addEvent(b, 'retried', `${moved.length} refused saree${moved.length === 1 ? '' : 's'} moved to ${batchCode}`)
  await b.save()
  // Same account, same SKUs: the listing records stay, back to not uploaded.
  await AccountCatalogue.updateMany({ account: b.account, source: 'app', sellerSkuKey: { $in: moved }, status: { $in: ['Rejected', 'Processing'] } }, { $set: { status: 'Pending' } })
  res.status(201).json({ batch: serializeBatch(fresh, { account: ctx.account, category: ctx.category, template: ctx.template }), from: serializeBatch(b, { account: ctx.account, category: ctx.category, template: ctx.template }) })
}
