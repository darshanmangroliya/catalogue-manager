import Product from '../models/Product.js'
import AccountCatalogue from '../models/AccountCatalogue.js'
import { productCode } from './catalogue.service.js'
import { sareeColour, skuKey } from './catalogueBuilder.service.js'

const titleCase = (s) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
const money = (v) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/**
 * Every saree saved on New Catalogue becomes a Product, so it is typed once. One Product per SKU, whatever the
 * platform or account: a SKU that already has a Product (made earlier on New Catalogue, on the older form or by an
 * import) is linked to it, never copied. Each saree's listing record in the saved accounts then points at the
 * Product, so the Products page shows where it is listed.
 *
 * rows: the rows as saved ({ sku, productName, price, mrp, images, extra }). accountIds: the accounts saved to.
 * Returns { created, linked }: how many Products were made, and how many sarees found one that already existed.
 */
export async function linkProducts(rows, { accountIds = [], sareeCategory = null, user = null } = {}) {
  const firstOf = new Map()
  for (const r of rows) {
    const k = skuKey(r.sku)
    if (k && !firstOf.has(k)) firstOf.set(k, r)
  }
  if (!firstOf.size) return { created: 0, linked: 0 }

  const existing = await Product.find({ sku: { $in: [...firstOf.keys()] } }).select('_id sku')
  const byKey = new Map(existing.map((p) => [p.sku, p._id]))
  let created = 0
  for (const [k, r] of firstOf) {
    if (byKey.has(k)) continue
    const colour = sareeColour(r)
    try {
      const p = await Product.create({
        productCode: await productCode(),
        name: String(r.productName || '').trim().slice(0, 150) || String(r.sku).trim(),
        sku: k,
        sareeCategory,
        colour: colour ? titleCase(colour) : null,
        price: money(r.price),
        mrp: money(r.mrp),
        mainPhoto: String(r.images?.[0] || '').trim() || null,
        origin: 'newCatalogue',
        createdBy: user?._id,
      })
      byKey.set(k, p._id)
      created += 1
    } catch (err) {
      // Saved at the same moment by another request: use that one.
      if (err?.code !== 11000) throw err
      const p = await Product.findOne({ sku: k }).select('_id')
      if (p) byKey.set(k, p._id)
    }
  }

  if (accountIds.length) {
    await AccountCatalogue.bulkWrite(
      [...byKey].map(([k, id]) => ({
        updateMany: { filter: { account: { $in: accountIds }, sellerSkuKey: k, product: null }, update: { $set: { product: id } } },
      })),
    )
  }
  return { created, linked: firstOf.size - created }
}

/**
 * Catalogues saved on New Catalogue before sarees became Products: gives their sarees a Product (or links the one
 * that exists). Runs when the server starts; does nothing once every saved saree is linked.
 * Returns how many Products were made.
 */
export async function linkEarlierCatalogues() {
  const { default: CatalogueBatch } = await import('../models/CatalogueBatch.js')
  const keys = await AccountCatalogue.distinct('sellerSkuKey', { source: 'app', catalogue: null, product: null })
  if (!keys.length) return 0
  const batches = await CatalogueBatch.find({ 'rows.skuKey': { $in: keys } }).select('account category rows').sort({ createdAt: 1 }).lean()
  let created = 0
  for (const b of batches) {
    const rows = b.rows.filter((r) => keys.includes(r.skuKey)).map((r) => ({ ...r, extra: r.extra || {} }))
    created += (await linkProducts(rows, { accountIds: [b.account], sareeCategory: b.category })).created
  }
  return created
}
