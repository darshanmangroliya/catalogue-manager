// Optional: adds the six sample seller accounts from the mockup so you can try the app.
// Skips any account whose seller ID already exists. Remove them later by dropping the database
// or editing them into your real accounts.
import env from '../config/env.js'
import { connectDB, disconnectDB } from '../config/db.js'
import SellerAccount from '../models/SellerAccount.js'

const demo = [
  { marketplace: 'Flipkart', storeName: 'Kanchi Weaves', sellerId: 'FK-SELL-7A21C9', email: 'kanchiweaves.seller@example.com', phone: '+91 98450 11223', gstin: '29ABCDE1234F1Z5', pickupPincode: '560034', notes: 'Sample account' },
  { marketplace: 'Flipkart', storeName: 'Silk Route Ethnic', sellerId: 'FK-SELL-3D88E1', email: 'silkroute.seller@example.com', phone: '+91 98450 44556', gstin: '29PQRSX5678K1Z2', pickupPincode: '560068', notes: 'Sample account' },
  { marketplace: 'Flipkart', storeName: 'Rangoli Drapes', sellerId: 'FK-SELL-9C04B7', email: 'rangoli.seller@example.com', phone: '+91 99000 77881', gstin: '29LMNOP4321Q1Z8', pickupPincode: '560011', notes: 'Sample account' },
  { marketplace: 'Meesho', storeName: 'Banaras Bazaar', sellerId: 'MS-SUP-448210', email: 'banarasbazaar@example.com', phone: '+91 97400 33112', gstin: '29ABCDE1234F1Z5', pickupPincode: '560034', notes: 'Sample account' },
  { marketplace: 'Meesho', storeName: 'Saree Studio', sellerId: 'MS-SUP-519077', email: 'sareestudio@example.com', phone: '+91 97400 99001', gstin: '29PQRSX5678K1Z2', pickupPincode: '560068', notes: 'Sample account' },
  { marketplace: 'Meesho', storeName: 'Ethnic Threads', sellerId: 'MS-SUP-602345', email: 'ethnicthreads@example.com', phone: '+91 96860 12121', gstin: '29LMNOP4321Q1Z8', pickupPincode: '560011', status: 'inactive', notes: 'Sample account' },
]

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
