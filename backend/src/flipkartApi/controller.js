import SellerAccount from '../models/SellerAccount.js'
import FlipkartConnection from './models/FlipkartConnection.js'
import { allowChanges as allowAccountChanges, disconnect as disconnectAccount, flipkartAccount, publicConnection, removeOrphans, testConnection } from './auth.service.js'
import { HOURLY_LIMIT, requestsLastHour } from './client.js'
import * as listings from './listings.service.js'
import * as orders from './orders.service.js'
import * as changes from './changes.service.js'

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

// PUT /api/flipkart-api/connections/:accountId/changes  { allowed }
export async function allowChanges(req, res) {
  await allowAccountChanges(req.params.accountId, req.body.allowed)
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

// POST /api/flipkart-api/accounts/:accountId/orders/search  { show, from, to, next }
export async function searchOrders(req, res) {
  res.set('Cache-Control', 'no-store').json(await orders.searchOrders(req.params.accountId, req.body))
}

// POST /api/flipkart-api/accounts/:accountId/returns/search  { show, from, to, next }
export async function searchReturns(req, res) {
  res.set('Cache-Control', 'no-store').json(await orders.searchReturns(req.params.accountId, req.body))
}

// POST /api/flipkart-api/accounts/:accountId/changes/review  { items: [{ sku, mrp, sellingPrice, stock }] }
export async function reviewChanges(req, res) {
  res.set('Cache-Control', 'no-store').json(await changes.reviewChanges(req.params.accountId, req.body.items))
}

// POST /api/flipkart-api/accounts/:accountId/changes  { batch, items: [{ sku, mrp, sellingPrice, stock, reviewed }] }
export async function sendChanges(req, res) {
  res.set('Cache-Control', 'no-store').json({ results: await changes.sendChanges(req.params.accountId, req.body) })
}

// GET /api/flipkart-api/changes?page=1&limit=20
export async function listChanges(req, res) {
  res.json(await changes.listChanges(req.validQuery))
}

// POST /api/flipkart-api/changes/:changeId/check
export async function checkChange(req, res) {
  res.set('Cache-Control', 'no-store').json(await changes.checkChange(req.params.changeId))
}
