import SellerAccount from '../models/SellerAccount.js'
import FlipkartConnection from './models/FlipkartConnection.js'
import { disconnect as disconnectAccount, flipkartAccount, publicConnection, removeOrphans, testConnection } from './auth.service.js'
import { HOURLY_LIMIT, requestsLastHour } from './client.js'
import * as listings from './listings.service.js'

const describe = async (account, connection) => publicConnection(account, connection, await requestsLastHour(account._id))

async function describeOne(accountId) {
  const account = await flipkartAccount(accountId, { active: false })
  return describe(account, await FlipkartConnection.findOne({ account: account._id }))
}

// GET /api/flipkart-api/connections  — every Flipkart account and its connection
export async function listConnections(_req, res) {
  await removeOrphans()
  const accounts = await SellerAccount.find({ marketplace: 'Flipkart' }).sort({ accountNumber: 1 })
  const saved = await FlipkartConnection.find({ account: { $in: accounts.map((a) => a._id) } })
  const byAccount = new Map(saved.map((c) => [String(c.account), c]))
  res.json({
    connections: await Promise.all(accounts.map((a) => describe(a, byAccount.get(String(a._id))))),
    hourlyLimit: HOURLY_LIMIT,
  })
}

// POST /api/flipkart-api/connections/:accountId/test
export async function test(req, res) {
  await testConnection(req.params.accountId)
  res.json({ connection: await describeOne(req.params.accountId) })
}

// POST /api/flipkart-api/connections/:accountId/disconnect
export async function disconnect(req, res) {
  await disconnectAccount(req.params.accountId)
  res.json({ connection: await describeOne(req.params.accountId) })
}

// POST /api/flipkart-api/accounts/:accountId/listings/search  { status, pageId }
export async function searchListings(req, res) {
  res.set('Cache-Control', 'no-store').json(await listings.searchListings(req.params.accountId, req.body))
}

// POST /api/flipkart-api/accounts/:accountId/listings/details  { skus }
export async function listingDetails(req, res) {
  res.set('Cache-Control', 'no-store').json({ details: await listings.listingDetails(req.params.accountId, req.body.skus) })
}
