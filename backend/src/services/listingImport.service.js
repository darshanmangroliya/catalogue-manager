import { parse } from 'csv-parse/sync'
import Product from '../models/Product.js'
import Catalogue from '../models/Catalogue.js'
import AccountCatalogue from '../models/AccountCatalogue.js'
import ApiError from '../utils/ApiError.js'
import { norm } from './bulkCreate.service.js'
import { skuKey } from './duplicate.service.js'
import { fitMeeshoColumns, isMeeshoHelpRow, joinSizes, meeshoStatus, readMeeshoSheet } from '../meesho/listingSheet.js'

// Import of a seller account's EXISTING listings from a CSV (or, for Meesho, an Excel sheet), so duplicate detection knows what is already in
// each account without any marketplace API. Export the listings from the seller panel (Flipkart: Listings →
// Download; Meesho: Catalog → Download) or fill in the template, then import it into that account.

export const MAX_LISTING_ROWS = 5000

// Headers are matched ignoring case, spaces and symbols, so the seller panel's own column names work.
export const LISTING_COLUMNS = [
  { header: 'Seller SKU', field: 'sellerSku', aliases: ['sku', 'seller sku id', 'sku id', 'sku code', 'seller sku code', 'your sku', 'supplier sku'], example: 'SR-KNJ-SLK-101' },
  { header: 'Listing ID', field: 'listingId', aliases: ['flipkart listing id', 'catalog id', 'catalogue id', 'meesho catalog id', 'meesho catalogue id'], example: 'LSTSARGHJ6Y7KPZQ' },
  { header: 'FSN / Product ID', field: 'marketplaceProductId', aliases: ['fsn', 'flipkart serial number', 'product id', 'meesho product id', 'meesho pid', 'pid'], example: 'SARGHJ6Y7KPZQ' },
  { header: 'Title', field: 'title', aliases: ['product title', 'product name', 'name', 'catalog name', 'catalogue name', 'listing title'], example: 'Kanjivaram Pure Silk Saree with Zari Border' },
  { header: 'Status', field: 'status', aliases: ['listing status', 'qc status', 'catalog status', 'catalogue status'], example: 'Active' },
  { header: 'Internal SKU', field: 'internalSku', aliases: ['my sku', 'app sku'], example: '' },
]
const lookup = new Map()
for (const c of LISTING_COLUMNS) for (const name of [c.header, ...c.aliases]) lookup.set(norm(name), c.field)

export function listingTemplateCsv() {
  const esc = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  return '﻿' + [LISTING_COLUMNS.map((c) => c.header), LISTING_COLUMNS.map((c) => c.example)].map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n'
}

/**
 * Marketplace status text → our listing status. Anything that means the listing exists in the account
 * (active, live, inactive, paused, out of stock, ...) is "Uploaded": it would still be a duplicate.
 */
export function mapListingStatus(value) {
  const k = String(value ?? '').trim().toLowerCase()
  if (!k) return 'Uploaded'
  if (/reject|qc ?fail|failed|error/.test(k)) return 'Rejected'
  if (/pending|progress|processing|review|draft|submitted|qc/.test(k)) return 'Pending'
  return 'Uploaded'
}

/**
 * Flipkart's Seller Hub listings export has a second header row that explains each column
 * ("Your Identifier for a product", "Status of your product", ...). It is not a listing, so it is skipped.
 */
export function isColumnHelpRow(r) {
  return (
    /^your (identifier|sku)\b/i.test(r.sellerSku || '') ||
    /identifier of the (listing|product)/i.test(r.listingId || '') ||
    /identifier of the product/i.test(r.marketplaceProductId || '') ||
    /^status of your/i.test(r.status || '')
  )
}

export function parseListingsCsv(buffer, marketplace = 'Flipkart') {
  let records
  try {
    records = parse(buffer, { bom: true, skip_empty_lines: true, relax_column_count: true, trim: true })
  } catch (err) {
    throw ApiError.badRequest(`Could not read the CSV file: ${err.message}`)
  }
  if (records.length < 2) throw ApiError.badRequest('The CSV file has no listing rows under the header row.')
  if (records.length - 1 > MAX_LISTING_ROWS) {
    throw ApiError.badRequest(`Too many rows (${records.length - 1}). Import at most ${MAX_LISTING_ROWS} listings per file.`)
  }
  const [header, ...rows] = records
  return readListingRows(header, rows.map((cells, i) => ({ rowNumber: i + 2, cells })), marketplace)
}

const isExcel = (buffer) => buffer.subarray(0, 2).toString('latin1') === 'PK' || buffer.subarray(0, 4).toString('hex') === 'd0cf11e0'

/** Rows of an account's listings file: CSV for both marketplaces, and Excel for Meesho. */
export async function parseListingsFile(buffer, marketplace) {
  if (!isExcel(buffer)) return parseListingsCsv(buffer, marketplace)
  if (marketplace !== 'Meesho') throw ApiError.badRequest('Choose a .csv file. In Excel use File → Save As → "CSV UTF-8 (Comma delimited)".')
  const { header, rows, sheet, otherSheets } = await readMeeshoSheet(buffer, (h) => lookup.get(norm(h)) === 'sellerSku')
  if (!rows.length) throw ApiError.badRequest('The Excel file has no listing rows under the header row.')
  if (rows.length > MAX_LISTING_ROWS) throw ApiError.badRequest(`Too many rows (${rows.length}). Import at most ${MAX_LISTING_ROWS} listings per file.`)
  return { ...readListingRows(header, rows, marketplace), sheet, otherSheets }
}

// rows: [{ rowNumber, cells }] under the header row.
function readListingRows(header, rows, marketplace) {
  const isMeesho = marketplace === 'Meesho'
  const columns = header.map((h) => ({ header: h, field: lookup.get(norm(h)) || null }))
  if (isMeesho) fitMeeshoColumns(columns)
  // Only the first column for each field counts (seller panels sometimes repeat a column).
  const seen = new Set()
  for (const c of columns) {
    if (!c.field) continue
    if (seen.has(c.field)) c.field = null
    else seen.add(c.field)
  }
  if (!seen.has('sellerSku')) {
    throw ApiError.badRequest('The header row needs a "Seller SKU" column (also accepted: "SKU", "SKU ID"). Download the template to see all columns.')
  }
  const ignoredColumns = columns.filter((c) => !c.field && c.header).map((c) => c.header)
  const parsed = rows
    .map(({ rowNumber, cells }) => {
      const r = { rowNumber }
      columns.forEach((c, j) => {
        if (c.field) r[c.field] = String(cells[j] ?? '').trim()
      })
      r.empty = cells.every((c) => String(c).trim() === '')
      return r
    })
    .filter((r, i) => !r.empty && !(i < 2 && (isColumnHelpRow(r) || (isMeesho && isMeeshoHelpRow(r)))))
  if (!isMeesho) return { rows: parsed, ignoredColumns }
  const joined = joinSizes(parsed)
  // Without a status column, the stock is the only thing the file says about a listing's state.
  const statusFromStock = !seen.has('status') && seen.has('stock')
  if (statusFromStock) for (const r of joined) if (r.stock !== null) r.panelStatus = r.stock > 0 ? 'In stock' : 'Out of stock'
  return { rows: joined, ignoredColumns, joinedRows: parsed.length - joined.length, statusFromStock }
}

const LIMITS = { sellerSku: 100, listingId: 100, marketplaceProductId: 100, title: 300 }

// One import per account at a time; a second click while one runs gets a clear message instead of racing it.
const running = new Set()

/**
 * Imports (or with dryRun, previews) an account's existing listings.
 * - New seller SKUs are added; known ones are updated (listing ID, FSN, title, status).
 * - A listing whose seller SKU equals a product's internal SKU (or whose "Internal SKU" column names one) is
 *   linked to that product's catalogue automatically.
 * - Listings created by this app that are Pending/Processing/Failed and appear in the file are reconciled:
 *   the file proves they exist, so they take the file's status and listing ID.
 * - Meesho: one Catalog ID can hold several sarees, so it may repeat, and the panel's own status is kept too.
 * - Nothing is deleted. Listings missing from the file are only reported.
 */
export async function importListings(buffer, account, { dryRun = false } = {}) {
  const key = String(account._id)
  if (!dryRun && running.has(key)) throw ApiError.conflict(`An import for ${account.label} is already running. Wait for it to finish.`)
  if (!dryRun) running.add(key)
  try {
    return await doImport(buffer, account, dryRun)
  } finally {
    if (!dryRun) running.delete(key)
  }
}

async function doImport(buffer, account, dryRun) {
  const isMeesho = account.marketplace === 'Meesho'
  const { rows, ignoredColumns, sheet = null, otherSheets = [], joinedRows = 0, statusFromStock = false } = await parseListingsFile(buffer, account.marketplace)
  const now = new Date()

  const existing = await AccountCatalogue.find({ account: account._id })
  const bySku = new Map(existing.map((l) => [l.sellerSkuKey, l]))
  const byListingId = new Map(existing.filter((l) => l.listingId).map((l) => [l.listingId, l]))
  const byCatalogue = new Map(existing.filter((l) => l.catalogue).map((l) => [String(l.catalogue), l]))

  // Products that rows could link to: by seller SKU or the Internal SKU column.
  const wanted = new Set()
  for (const r of rows) {
    if (r.sellerSku) wanted.add(skuKey(r.sellerSku))
    if (r.internalSku) wanted.add(skuKey(r.internalSku))
  }
  const products = await Product.find({ sku: { $in: [...wanted] } }, { sku: 1 })
  const cats = await Catalogue.find({ product: { $in: products.map((p) => p._id) } }, { product: 1, catalogueCode: 1 })
  const catByProduct = new Map(cats.map((c) => [String(c.product), c]))
  const catBySku = new Map(products.map((p) => [p.sku, catByProduct.get(String(p._id))]).filter(([, c]) => c))

  const seenSku = new Map()
  const seenListing = new Map()
  const results = []

  for (const r of rows) {
    const out = { row: r.rowNumber, sellerSku: r.sellerSku || '', listingId: r.listingId || null, title: r.title || null, panelStatus: null, action: null, error: null, warning: null, linkedTo: null }
    results.push(out)

    // Row-level checks.
    if (!r.sellerSku) {
      out.error = 'Seller SKU is empty'
      continue
    }
    const tooLong = Object.entries(LIMITS).find(([f, max]) => (r[f] || '').length > max)
    if (tooLong) {
      out.error = `${LISTING_COLUMNS.find((c) => c.field === tooLong[0]).header} is too long (max ${tooLong[1]} characters)`
      continue
    }
    const k = skuKey(r.sellerSku)
    if (seenSku.has(k)) {
      out.error = isMeesho
        ? `Same SKU as row ${seenSku.get(k)}, but another listing on Meesho. Only the first is saved`
        : `Same seller SKU as row ${seenSku.get(k)} in this file`
      continue
    }
    seenSku.set(k, r.rowNumber)
    if (r.listingId && !isMeesho) {
      if (seenListing.has(r.listingId)) {
        out.error = `Same listing ID as row ${seenListing.get(r.listingId)} in this file`
        continue
      }
      seenListing.set(r.listingId, r.rowNumber)
    }

    const rec = bySku.get(k)
    const owner = r.listingId && !isMeesho ? byListingId.get(r.listingId) : null
    if (owner && owner !== rec) {
      out.error = `Listing ID ${r.listingId} already belongs to seller SKU ${owner.sellerSku} in this account`
      continue
    }

    // Which catalogue (if any) this listing should be linked to.
    let target = null
    if (r.internalSku) {
      target = catBySku.get(skuKey(r.internalSku)) || null
      if (!target) out.warning = `Internal SKU ${skuKey(r.internalSku)} not found; imported without a link`
    } else {
      target = catBySku.get(k) || null
    }
    if (target) {
      const holder = byCatalogue.get(String(target._id))
      if (holder && holder !== rec) {
        out.warning = `${target.catalogueCode} is already linked to seller SKU ${holder.sellerSku} here; imported without a link`
        target = null
      }
    }

    const status = mapListingStatus(r.status)
    const fields = {}
    if (r.listingId) fields[isMeesho ? 'catalogId' : 'listingId'] = r.listingId
    if (r.marketplaceProductId) fields.marketplaceProductId = r.marketplaceProductId
    if (r.title) fields.title = r.title
    const panelStatus = isMeesho ? r.panelStatus || meeshoStatus(r.status) : null
    if (panelStatus) fields.panelStatus = out.panelStatus = panelStatus

    if (!rec) {
      out.action = 'new'
      out.status = status
      if (target) out.linkedTo = target.catalogueCode
      if (!dryRun) {
        try {
          const created = await AccountCatalogue.create({
            account: account._id,
            marketplace: account.marketplace,
            sellerSku: r.sellerSku,
            ...fields,
            status,
            source: 'imported',
            lastSyncedAt: now,
            ...(target ? { catalogue: target._id, product: target.product, linkSource: 'sku' } : {}),
          })
          bySku.set(k, created)
          if (created.listingId) byListingId.set(created.listingId, created)
          if (target) byCatalogue.set(String(target._id), created)
        } catch (err) {
          if (err?.code !== 11000) throw err
          out.action = null
          out.error = 'Another change saved this listing at the same moment. Import the file again.'
          continue
        }
      } else {
        // Keep the preview consistent with what a real import would do for later rows.
        if (target) byCatalogue.set(String(target._id), { sellerSku: r.sellerSku })
      }
      continue
    }

    // Existing record: update what the file knows.
    const changes = {}
    for (const [f, v] of Object.entries(fields)) if (rec[f] !== v) changes[f] = v
    if (rec.source === 'app') {
      // Reconcile uncertain uploads: the listing is in the marketplace's file, so it exists.
      if (['Pending', 'Processing', 'Failed'].includes(rec.status) && rec.status !== status) {
        changes.status = status
        out.reconciled = true
      }
    } else if (rec.status !== status) {
      changes.status = status
    }
    if (target && !rec.catalogue) {
      changes.catalogue = target._id
      changes.product = target.product
      changes.linkSource = 'sku'
      out.linkedTo = target.catalogueCode
    }
    out.status = changes.status || rec.status
    out.action = Object.keys(changes).length ? 'updated' : 'unchanged'
    if (!dryRun) {
      try {
        await AccountCatalogue.updateOne({ _id: rec._id }, { $set: { ...changes, lastSyncedAt: now } })
        if (changes.listingId) byListingId.set(changes.listingId, rec)
        if (changes.catalogue) byCatalogue.set(String(changes.catalogue), rec)
      } catch (err) {
        if (err?.code !== 11000) throw err
        out.action = null
        out.error = 'This listing ID or catalogue is already used by another listing in this account'
      }
    } else if (changes.catalogue) {
      byCatalogue.set(String(changes.catalogue), rec)
    }
  }

  // Listings we know as live in this account that the file does not mention (deleted in the seller panel?).
  const notInFile = existing.filter((l) => BLOCKING.includes(l.status) && !seenSku.has(l.sellerSkuKey))

  if (!dryRun && results.some((r) => r.action === 'new' || r.action === 'updated' || r.action === 'unchanged')) {
    account.lastSync = now
    await account.save()
  }

  const otherStore = isMeesho ? await storeWithTheseCatalogues(account, rows) : null

  const count = (a) => results.filter((r) => r.action === a).length
  return {
    dryRun,
    accountId: String(account._id),
    total: results.length,
    new: count('new'),
    updated: count('updated'),
    unchanged: count('unchanged'),
    linked: results.filter((r) => r.linkedTo).length,
    reconciled: results.filter((r) => r.reconciled).length,
    errors: results.filter((r) => r.error).length,
    warnings: results.filter((r) => r.warning).length,
    notInFile: { count: notInFile.length, sample: notInFile.slice(0, 20).map((l) => ({ sellerSku: l.sellerSku, listingId: l.listingId, status: l.status })) },
    ignoredColumns,
    sheet,
    otherSheets,
    joinedRows,
    statusFromStock,
    otherStore,
    rows: results,
  }
}

const BLOCKING = ['Uploaded', 'Pending', 'Processing']

// A Meesho Catalog ID belongs to one store. When the file's IDs are already recorded for another Meesho account, it was
// probably downloaded there. SKUs can't tell, because stores can use the same ones. → { label, count } or null.
async function storeWithTheseCatalogues(account, rows) {
  const ids = [...new Set(rows.map((r) => r.listingId).filter(Boolean))]
  if (!ids.length) return null
  const others = await AccountCatalogue.find({ marketplace: 'Meesho', account: { $ne: account._id }, $or: [{ catalogId: { $in: ids } }, { listingId: { $in: ids } }] })
    .populate('account', 'label')
    .lean()
  if (!others.length) return null
  const shared = new Set(others.map((l) => l.catalogId || l.listingId))
  return { label: others[0].account?.label || 'another Meesho account', count: shared.size }
}
