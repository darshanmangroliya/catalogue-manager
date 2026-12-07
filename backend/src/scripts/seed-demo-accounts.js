// Optional: adds the six sample seller accounts from the mockup so you can try the app.
// Skips any account whose seller ID already exists. Remove them later by dropping the database
// or with `npm run clear:demo-data`.
import env from '../config/env.js'
import { connectDB, disconnectDB } from '../config/db.js'
import SellerAccount from '../models/SellerAccount.js'
import { DEMO_ACCOUNTS } from './demo-data/accounts.js'

const demo = DEMO_ACCOUNTS

try {
  await connectDB(env.MONGODB_URI)
  let added = 0
  for (const d of demo) {
    if (await SellerAccount.exists({ marketplace: d.marketplace, sellerId: d.sellerId })) continue
    const last = await SellerAccount.findOne({ marketplace: d.marketplace }).sort({ accountNumber: -1 })
    const accountNumber = (last?.accountNumber || 0) + 1
    await SellerAccount.create({ ...d, accountNumber, label: `${d.marketplace} Account ${accountNumber}` })
    added++
  }
  console.log(`Added ${added} sample seller account(s).`)
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
} finally {
  await disconnectDB().catch(() => {})
}
