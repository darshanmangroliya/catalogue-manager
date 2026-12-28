import Catalogue from '../models/Catalogue.js'
import SellerAccount from '../models/SellerAccount.js'
import AccountCatalogue from '../models/AccountCatalogue.js'
import ApiError from '../utils/ApiError.js'
import { defined, escapeRegex } from '../services/catalogue.service.js'
import { importListings, listingTemplateCsv, mapListingStatus } from '../services/listingImport.service.js'

// Existing marketplace listings, per seller account. Listings created by this app (source "app") are managed
// by the upload process and can't be edited or deleted here; imported and manually added ones can.

async function serialize(listings) {
  const catIds = [...new Set(listings.filter((l) => l.catalogue).map((l) => String(l.catalogue)))]
  const cats = catIds.length ? await Catalogue.find({ _id: { $in: catIds } }).populate('product', 'name sku').lean() : []
  const byId = new Map(cats.map((c) => [String(c._id), c]))
  return listings.map((l) => {
    const c = l.catalogue ? byId.get(String(l.catalogue)) : null
    return {
      ...l.toPublic(),
      // The panel's word is as old as the last import, so it shows only while it still fits the app's own status.
      panelStatus: l.panelStatus && mapListingStatus(l.panelStatus) === l.status ? l.panelStatus : null,
      catalogue: c ? { id: String(c._id), catalogueCode: c.catalogueCode, name: c.product?.name ?? null, sku: c.product?.sku ?? null } : null,
    }
  })
}

async function findListing(id) {
  const l = await AccountCatalogue.findById(id)
  if (!l) throw ApiError.notFound('Listing not found.')
  return l
}

// The form's "Catalog ID" of a Meesho listing, which several sarees may share, is not a unique listing ID.
const withIds = (marketplace, { listingId, ...data }) =>
  listingId === undefined ? data : marketplace === 'Meesho' ? { ...data, catalogId: listingId, listingId: null } : { ...data, listingId }

const assertEditable = (l) => {
  if (l.source === 'app') throw ApiError.conflict('This listing was created by an upload from this app, so it is managed by the upload history.')
}

// Turns unique-index clashes into messages that say which value is taken.
function friendlyDuplicate(err, accountLabel) {
  if (err?.code !== 11000) return err
  const keys = Object.keys(err.keyPattern || {})
  if (keys.includes('sellerSkuKey')) return ApiError.conflict(`This seller SKU is already recorded in ${accountLabel}.`, { sellerSku: 'Already recorded in this account' })
  if (keys.includes('listingId')) return ApiError.conflict(`This listing ID is already recorded in ${accountLabel}.`, { listingId: 'Already recorded in this account' })
  if (keys.includes('catalogue')) return ApiError.conflict(`That catalogue is already linked to another listing in ${accountLabel}.`, { catalogueId: 'Already linked in this account' })
  return err
}

// GET /api/listings?account=&catalogue=&q=&linked=&source=&status=&page=&limit=
export async function list(req, res) {
  const { account, catalogue, q, linked, source, status, page, limit } = req.validQuery
  const filter = {}
  if (account) filter.account = account
  if (catalogue) filter.catalogue = catalogue
  if (linked === 'yes') filter.catalogue = catalogue || { $ne: null }
  if (linked === 'no') filter.catalogue = null
  if (source) filter.source = source
  if (status) filter.status = status
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i')
    filter.$or = [{ sellerSku: re }, { listingId: re }, { catalogId: re }, { marketplaceProductId: re }, { title: re }]
  }
  const [docs, total] = await Promise.all([
    AccountCatalogue.find(filter).sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    AccountCatalogue.countDocuments(filter),
  ])
  res.json({ listings: await serialize(docs), total, page, limit })
}

// POST /api/listings  { accountId, sellerSku, listingId?, marketplaceProductId?, title?, status?, catalogueId? }
export async function create(req, res) {
  const { accountId, catalogueId, ...data } = req.body
  const account = await SellerAccount.findById(accountId)
  if (!account) throw ApiError.notFound('Seller account not found.')
  let cat = null
  if (catalogueId) {
    cat = await Catalogue.findById(catalogueId)
    if (!cat) throw ApiError.notFound('Catalogue not found.')
  }
  try {
    const l = await AccountCatalogue.create({
      ...withIds(account.marketplace, defined(data)),
      status: data.status || 'Uploaded',
      account: account._id,
      marketplace: account.marketplace,
      source: 'manual',
      lastSyncedAt: new Date(),
      ...(cat ? { catalogue: cat._id, product: cat.product, linkSource: 'manual' } : {}),
    })
    res.status(201).json({ listing: (await serialize([l]))[0] })
  } catch (err) {
    throw friendlyDuplicate(err, account.label)
  }
}

// PATCH /api/listings/:id  { sellerSku?, listingId?, marketplaceProductId?, title?, status? }
export async function update(req, res) {
  const l = await findListing(req.params.id)
  assertEditable(l)
  l.set(withIds(l.marketplace, defined(req.body)))
  try {
    await l.save()
  } catch (err) {
    const account = await SellerAccount.findById(l.account)
    throw friendlyDuplicate(err, account?.label || 'this account')
  }
  res.json({ listing: (await serialize([l]))[0] })
}

// POST /api/listings/:id/link  { catalogueId }   Tells the app this existing listing IS that catalogue.
export async function link(req, res) {
  const l = await findListing(req.params.id)
  assertEditable(l)
  const cat = await Catalogue.findById(req.body.catalogueId)
  if (!cat) throw ApiError.notFound('Catalogue not found.')
  if (l.catalogue && String(l.catalogue) !== String(cat._id)) {
    throw ApiError.conflict('This listing is already linked to another catalogue. Unlink it first.')
  }
  try {
    const updated = await AccountCatalogue.findOneAndUpdate(
      { _id: l._id, catalogue: { $in: [null, cat._id] } },
      { catalogue: cat._id, product: cat.product, linkSource: 'manual' },
      { returnDocument: 'after' },
    )
    if (!updated) throw ApiError.conflict('This listing was just linked to another catalogue. Reload and try again.')
    res.json({ listing: (await serialize([updated]))[0] })
  } catch (err) {
    const account = await SellerAccount.findById(l.account)
    throw friendlyDuplicate(err, account?.label || 'this account')
  }
}

// POST /api/listings/:id/unlink
export async function unlink(req, res) {
  const l = await findListing(req.params.id)
  assertEditable(l)
  if (l.catalogue) {
    l.catalogue = null
    l.product = null
    l.linkSource = null
    await l.save()
  }
  res.json({ listing: (await serialize([l]))[0] })
}

// DELETE /api/listings/:id
export async function remove(req, res) {
  const l = await findListing(req.params.id)
  assertEditable(l)
  await AccountCatalogue.deleteOne({ _id: l._id })
  res.json({ ok: true })
}

// GET /api/listings/import/template
export function template(_req, res) {
  res.set('Content-Type', 'text/csv; charset=utf-8')
  res.set('Content-Disposition', 'attachment; filename="existing-listings-template.csv"')
  res.send(listingTemplateCsv())
}

// POST /api/listings/import?dryRun=true   multipart: file (CSV, or Excel for Meesho), accountId
export async function importCsv(req, res) {
  if (!req.file) throw ApiError.badRequest('Choose a file to import.')
  const accountId = req.body?.accountId || req.query.accountId
  if (!accountId || !/^[0-9a-fA-F]{24}$/.test(accountId)) throw ApiError.badRequest('Choose the seller account these listings belong to.')
  const account = await SellerAccount.findById(accountId)
  if (!account) throw ApiError.notFound('Seller account not found.')
  const dryRun = ['true', '1', 'yes'].includes(String(req.query.dryRun || req.body?.dryRun || '').toLowerCase())
  const result = await importListings(req.file.buffer, account, { dryRun })
  res.json(result)
}

// GET /api/listings/summary  → listing count per account and status (for the dashboard)
export async function summary(_req, res) {
  const rows = await AccountCatalogue.aggregate([{ $group: { _id: { account: '$account', status: '$status' }, count: { $sum: 1 } } }])
  res.json({ summary: rows.map((r) => ({ accountId: String(r._id.account), status: r._id.status, count: r.count })) })
}
