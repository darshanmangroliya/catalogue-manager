// Deletes ONLY the sample data that `npm run seed:demo-accounts` and `npm run seed:demo-catalogues` added.
// Anything you entered yourself stays. It lists what it found and asks before deleting.
//   npm run clear:demo-data            (asks "Type yes")
//   node src/scripts/clear-demo-data.js --yes   (from the backend folder, no question)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import readline from 'node:readline/promises'
import env, { paths } from '../config/env.js'
import { connectDB, disconnectDB } from '../config/db.js'
import Product from '../models/Product.js'
import Catalogue from '../models/Catalogue.js'
import CatalogueImage from '../models/CatalogueImage.js'
import SellerAccount from '../models/SellerAccount.js'
import AccountCatalogue from '../models/AccountCatalogue.js'
import DuplicateDecision from '../models/DuplicateDecision.js'
import { deleteCatalogueCompletely } from '../services/catalogue.service.js'
import { DEMO_ACCOUNTS } from './demo-data/accounts.js'

const SAMPLE_IMAGE = /^sample-\d+\.jpg$/

/** Demo sarees: a sample SKU whose photos are all the seed script's placeholder images. */
export async function findDemoCatalogues() {
  const samples = JSON.parse(fs.readFileSync(path.join(paths.backendRoot, 'src', 'scripts', 'demo-data', 'sarees.json'), 'utf8'))
  const products = await Product.find({ sku: { $in: samples.map((s) => s.sku.toUpperCase()) } })
  const cats = await Catalogue.find({ product: { $in: products.map((p) => p._id) } }).populate('product')
  const demo = []
  for (const c of cats) {
    const images = await CatalogueImage.find({ catalogue: c._id }, { originalName: 1 })
    if (images.every((i) => SAMPLE_IMAGE.test(i.originalName || ''))) demo.push(c)
  }
  return demo
}

export const findDemoAccounts = () =>
  SellerAccount.find({ $or: DEMO_ACCOUNTS.map((d) => ({ marketplace: d.marketplace, sellerId: d.sellerId })) })

export async function clearDemoData({ catalogues, accounts }) {
  const accountIds = accounts.map((a) => a._id)
  const catIds = catalogues.map((c) => c._id)
  // Listing records and duplicate answers that belong to demo accounts or demo sarees go with them.
  const listings = await AccountCatalogue.deleteMany({ $or: [{ account: { $in: accountIds } }, { catalogue: { $in: catIds } }] })
  await DuplicateDecision.deleteMany({
    $or: [{ account: { $in: accountIds } }, { catalogue: { $in: catIds } }, { matchKey: { $in: catIds.map((id) => `catalogue:${id}`) } }],
  })
  for (const c of catalogues) await deleteCatalogueCompletely(c)
  await SellerAccount.deleteMany({ _id: { $in: accountIds } })
  return { catalogues: catalogues.length, accounts: accounts.length, listings: listings.deletedCount }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  try {
    await connectDB(env.MONGODB_URI)
    const [catalogues, accounts] = await Promise.all([findDemoCatalogues(), findDemoAccounts()])
    if (!catalogues.length && !accounts.length) {
      console.log('No demo data found. Nothing to delete.')
    } else {
      console.log(`\nFound ${accounts.length} demo seller account(s):`)
      for (const a of accounts) console.log(`  - ${a.label} · ${a.storeName} (${a.sellerId})`)
      console.log(`Found ${catalogues.length} demo saree(s):`)
      for (const c of catalogues) console.log(`  - ${c.catalogueCode} · ${c.product?.name} (${c.product?.sku})`)
      console.log('\nYour own accounts, catalogues and listings are not touched.')

      let ok = process.argv.includes('--yes')
      if (!ok) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
        ok = (await rl.question('Type yes to delete them: ')).trim().toLowerCase() === 'yes'
        rl.close()
      }
      if (!ok) console.log('Cancelled. Nothing was deleted.')
      else {
        const r = await clearDemoData({ catalogues, accounts })
        console.log(`Deleted ${r.accounts} account(s), ${r.catalogues} saree(s) with their images, and ${r.listings} listing record(s).`)
      }
    }
  } catch (err) {
    console.error(err.message)
    process.exitCode = 1
  } finally {
    await disconnectDB().catch(() => {})
  }
}
