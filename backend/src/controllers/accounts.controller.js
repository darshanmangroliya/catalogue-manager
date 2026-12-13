import env from '../config/env.js'
import SellerAccount from '../models/SellerAccount.js'
import AccountCatalogue from '../models/AccountCatalogue.js'
import CatalogueBatch from '../models/CatalogueBatch.js'
import ApiError from '../utils/ApiError.js'
import { encrypt, mask } from '../services/crypto.service.js'

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

async function findOr404(id, select) {
  const q = SellerAccount.findById(id)
  if (select) q.select(select)
  const account = await q
  if (!account) throw ApiError.notFound('Seller account not found.')
  return account
}

async function assertSellerIdFree(marketplace, sellerId, exceptId) {
  const clash = await SellerAccount.findOne({
    marketplace,
    sellerId: new RegExp(`^${escapeRegex(sellerId)}$`, 'i'),
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  })
  if (clash) {
    const message = `${clash.label} already uses this ${marketplace} seller ID.`
    throw ApiError.conflict(message, { sellerId: message })
  }
}

// GET /api/accounts?marketplace=&status=&q=
export async function list(req, res) {
  const { marketplace, status, q } = req.validQuery
  const filter = {}
  if (marketplace) filter.marketplace = marketplace
  if (status) filter.status = status
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i')
    filter.$or = [{ label: re }, { storeName: re }, { sellerId: re }, { email: re }]
  }
  const accounts = await SellerAccount.find(filter).sort({ marketplace: 1, accountNumber: 1 })
  res.json({ accounts: accounts.map((a) => a.toPublic()) })
}

// GET /api/accounts/:id
export async function getOne(req, res) {
  const account = await findOr404(req.params.id)
  res.json({ account: account.toPublic() })
}

// POST /api/accounts
export async function create(req, res) {
  const data = req.body
  await assertSellerIdFree(data.marketplace, data.sellerId)

  // Next free number for this marketplace: Flipkart Account 1, 2, 3...
  // Two accounts added at the same moment can both pick the same number; the unique index refuses the
  // second one, so it picks again. Any other clash (such as the same seller ID) is reported as usual.
  for (let attempt = 1; ; attempt++) {
    const last = await SellerAccount.findOne({ marketplace: data.marketplace }).sort({ accountNumber: -1 })
    const accountNumber = (last?.accountNumber || 0) + 1
    try {
      const account = await SellerAccount.create({
        ...data,
        accountNumber,
        label: data.storeName,
        connection: 'csv_only',
        createdBy: req.user._id,
      })
      return res.status(201).json({ account: account.toPublic() })
    } catch (err) {
      if (err?.code !== 11000 || !err.keyPattern?.accountNumber || attempt >= 10) throw err
    }
  }
}

// PATCH /api/accounts/:id
export async function update(req, res) {
  const account = await findOr404(req.params.id)
  if (req.body.sellerId && req.body.sellerId !== account.sellerId) {
    await assertSellerIdFree(account.marketplace, req.body.sellerId, account._id)
  }
  account.set(req.body)
  await account.save()
  res.json({ account: account.toPublic() })
}

// PATCH /api/accounts/:id/status  { status: "active" | "inactive" }
export async function setStatus(req, res) {
  const account = await findOr404(req.params.id)
  account.status = req.body.status
  await account.save()
  res.json({ account: account.toPublic() })
}

// PUT /api/accounts/:id/credentials  { clientId, clientSecret }
// Encrypted with AES-256-GCM before saving. The response only says "configured" and shows a masked hint.
export async function saveCredentials(req, res) {
  const account = await findOr404(req.params.id)
  const now = new Date()
  account.credentialsEncrypted = encrypt({ ...req.body, savedAt: now.toISOString() }, env.CREDENTIALS_KEY)
  account.credentialsHint = { clientId: mask(req.body.clientId), updatedAt: now }
  await account.save()
  res.json({ account: account.toPublic() })
}

// DELETE /api/accounts/:id/credentials
export async function removeCredentials(req, res) {
  const account = await findOr404(req.params.id)
  account.credentialsEncrypted = null
  account.credentialsHint = { clientId: null, updatedAt: null }
  if (account.connection === 'connected') account.connection = 'csv_only'
  await account.save()
  res.json({ account: account.toPublic() })
}

// POST /api/accounts/:id/check-connection
// Phase 2: no marketplace API integration exists yet, so this reports how the account will be used
// and records when it was checked. A real API test is added only if an official API is confirmed.
export async function checkConnection(req, res) {
  const account = await findOr404(req.params.id)
  account.lastCheckedAt = new Date()
  await account.save()

  let message
  if (account.status === 'inactive') message = 'This account is inactive. Activate it to include it in uploads.'
  else if (account.credentialsHint?.updatedAt)
    message = 'Credentials are saved (encrypted). No official API integration is built yet, so uploads use Excel/CSV files.'
  else message = 'No API configured. This account uses Excel/CSV upload files, which need no connection.'

  res.json({ account: account.toPublic(), result: { ok: account.connection !== 'error', message } })
}

// What is tied to an account, to decide whether it can be deleted.
//   madeHere  listings this app created or linked to a catalogue, and catalogues made with the New Catalogue screen:
//             these are the history of real uploads, so the account can only be switched off, not deleted.
//   imported  listings imported from the account's CSV or typed in by hand: removed together with the account.
async function usageOf(accountId) {
  const [madeListings, imported, batches] = await Promise.all([
    AccountCatalogue.countDocuments({ account: accountId, $or: [{ source: 'app' }, { catalogue: { $ne: null } }] }),
    AccountCatalogue.countDocuments({ account: accountId, source: { $ne: 'app' }, catalogue: null }),
    CatalogueBatch.countDocuments({ account: accountId }),
  ])
  return { madeHere: madeListings + batches, madeListings, batches, imported }
}

// GET /api/accounts/:id/usage
export async function usage(req, res) {
  const account = await findOr404(req.params.id)
  res.json({ usage: await usageOf(account._id) })
}

// DELETE /api/accounts/:id?removeListings=true
export async function remove(req, res) {
  const account = await findOr404(req.params.id)
  const u = await usageOf(account._id)
  if (u.madeHere > 0) {
    throw ApiError.conflict(
      `${account.label} has catalogues made or listed through this app, so it can't be deleted (their duplicate checks depend on it). Switch it off instead.`,
    )
  }
  if (u.imported > 0 && req.query.removeListings !== 'true') {
    throw ApiError.conflict(`${account.label} has ${u.imported} imported listing${u.imported === 1 ? '' : 's'}. Delete them together with the account?`)
  }
  await AccountCatalogue.deleteMany({ account: account._id })
  await account.deleteOne()
  res.json({ ok: true, removedListings: u.imported })
}
