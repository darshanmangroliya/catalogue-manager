import crypto from 'node:crypto'
import env from '../config/env.js'
import SellerAccount from '../models/SellerAccount.js'
import ApiError from '../utils/ApiError.js'
import { decrypt, encrypt } from '../services/crypto.service.js'
import FlipkartConnection from './models/FlipkartConnection.js'
import { callFlipkart, FlipkartError } from './client.js'

// Connects each Flipkart seller account with its own keys and its own token. The keys are the ones saved for the
// account on Seller Accounts (encrypted); this file only reads them.

const same = (a, b) => Boolean(a && b) && new Date(a).getTime() === new Date(b).getTime()
const idOf = (account) => String(account._id)

/** The Flipkart account with this id, or a clear error. Meesho accounts are never accepted. */
export async function flipkartAccount(accountId, { active = true } = {}) {
  const account = await SellerAccount.findById(accountId).select('+credentialsEncrypted')
  if (!account) throw ApiError.notFound('Seller account not found.')
  if (account.marketplace !== 'Flipkart') throw ApiError.badRequest(`${account.label} is a ${account.marketplace} account. Choose a Flipkart account.`)
  if (active && account.status !== 'active') throw ApiError.badRequest(`${account.label} is switched off. Turn it on in Seller Accounts first.`)
  return account
}

function keysOf(account) {
  if (!account.credentialsEncrypted) throw ApiError.badRequest(`Save the Application ID and Secret of ${account.label} first.`)
  try {
    return decrypt(account.credentialsEncrypted, env.CREDENTIALS_KEY)
  } catch {
    throw ApiError.badRequest(`The saved keys of ${account.label} can't be read on this computer (CREDENTIALS_KEY in backend/.env is different). Enter them again.`)
  }
}

/** Removes connections whose seller account was deleted. */
export async function removeOrphans() {
  await FlipkartConnection.deleteMany({ account: { $nin: await SellerAccount.distinct('_id') } })
}

// Two accounts with the same Application ID would both change the same Flipkart store.
async function accountWithSameKeys(account, clientId) {
  const others = await SellerAccount.find({ marketplace: 'Flipkart', _id: { $ne: account._id }, credentialsEncrypted: { $type: 'string' } }).select('+credentialsEncrypted label')
  return others.find((o) => {
    try {
      return decrypt(o.credentialsEncrypted, env.CREDENTIALS_KEY).clientId === clientId
    } catch {
      return false
    }
  })
}

async function requestToken(account, keys) {
  const basic = Buffer.from(`${keys.clientId}:${keys.clientSecret}`).toString('base64')
  const t = await callFlipkart('token', { accountId: account._id, authorization: `Basic ${basic}`, secrets: [keys.clientId, keys.clientSecret] })
  return { accessToken: t.access_token, expiresAt: new Date(Date.now() + t.expires_in * 1000) }
}

const markOf = (listingId) => crypto.createHmac('sha256', String(env.CREDENTIALS_KEY)).update(listingId).digest('hex').slice(0, 20)

/** Reads the first page of the account's listings, active and inactive. */
async function readStore(account, keys, token) {
  const r = await callFlipkart('listingSearch', {
    accountId: account._id,
    authorization: `Bearer ${token.accessToken}`,
    body: { filters: {}, page_id: null },
    secrets: [keys.clientId, keys.clientSecret],
  })
  return {
    listingCount: r.listings.length,
    moreListings: Boolean(r.has_more),
    listingMarks: r.listings.filter((l) => l?.listing_id).map((l) => markOf(l.listing_id)),
  }
}

// True while the account still has the keys a test started with (they can be replaced while Flipkart answers).
async function keysUnchanged(account) {
  const now = await SellerAccount.findById(account._id).select('credentialsHint')
  return same(now?.credentialsHint?.updatedAt, account.credentialsHint?.updatedAt)
}

const cleared = { tokenEncrypted: null, tokenExpiresAt: null, listingCount: null, moreListings: false, listingMarks: [], changesAllowed: false }

async function saveFailure(account, message) {
  await FlipkartConnection.updateOne(
    { account: account._id },
    { $set: { ...cleared, status: 'error', message, keysSavedAt: account.credentialsHint.updatedAt, lastTestedAt: new Date() } },
  )
}

async function saveConnected(account, token, store) {
  // New keys can open another store, so changes must be allowed again.
  await FlipkartConnection.updateOne({ account: account._id, keysSavedAt: { $ne: account.credentialsHint.updatedAt } }, { $set: { changesAllowed: false, priceRefusedAt: null } })
  const set = {
    status: 'connected',
    message: null,
    tokenEncrypted: encrypt({ accessToken: token.accessToken }, env.CREDENTIALS_KEY),
    tokenExpiresAt: token.expiresAt,
    keysSavedAt: account.credentialsHint.updatedAt,
    ...store,
    lastTestedAt: new Date(),
  }
  await FlipkartConnection.updateOne({ account: account._id }, { $set: set })
}

/**
 * Another account connected to the same Flipkart store. A listing ID belongs to one seller, so one ID in common is
 * enough. A connection made with older keys doesn't count.
 */
async function accountOfSameStore(account, { listingMarks }) {
  if (!listingMarks.length) return null
  const others = await FlipkartConnection.find({ account: { $ne: account._id }, status: 'connected', listingMarks: { $in: listingMarks } }).populate('account', 'label credentialsHint')
  return others.find((o) => o.account && same(o.keysSavedAt, o.account.credentialsHint?.updatedAt))?.account || null
}

/**
 * Tests an account's keys: gets a token, then reads one page of listings to see that the keys work and that
 * the store isn't connected already. Nothing is changed on Flipkart. The result is saved; a failed test is a result, not an error.
 */
export async function testConnection(accountId) {
  const account = await flipkartAccount(accountId)
  const keys = keysOf(account)
  await removeOrphans()
  await FlipkartConnection.updateOne({ account: account._id }, { $setOnInsert: { account: account._id } }, { upsert: true })

  const twin = await accountWithSameKeys(account, keys.clientId)
  if (twin) {
    await saveFailure(account, `${twin.label} has the same Application ID. Each Flipkart account needs its own keys.`)
    return
  }

  let token
  let store
  try {
    token = await requestToken(account, keys)
    store = await readStore(account, keys, token)
  } catch (err) {
    if (!(err instanceof FlipkartError)) throw err
    // No internet or a Flipkart outage says nothing about the keys: a working connection stays as it was.
    if (['network', 'server', 'rate'].includes(err.kind)) throw new ApiError(503, err.message)
    const message = !token && err.kind === 'auth'
      ? 'Flipkart did not accept these keys. Copy the Application ID and Secret again from Developer Access.'
      : token && ['auth', 'forbidden'].includes(err.kind)
        ? 'Flipkart accepted the keys but does not let them read listings. Check the application in Developer Access.'
        : err.message
    if (await keysUnchanged(account)) await saveFailure(account, message)
    return
  }

  if (!(await keysUnchanged(account))) throw ApiError.conflict(`The keys of ${account.label} changed during the test. Test again.`)
  // Saved first and compared after, so two accounts tested at the same moment can't both miss each other.
  await saveConnected(account, token, store)
  const other = await accountOfSameStore(account, store)
  if (other) {
    await saveFailure(account, `These keys open the store already connected as ${other.label}. Sign in to this account's own Seller Dashboard and create its keys there.`)
  }
}

/** What a call for a connected account needs. Refuses an account whose keys were not tested, or whose token expired. */
export async function connectedAccount(accountId) {
  const account = await flipkartAccount(accountId)
  const connection = await FlipkartConnection.findOne({ account: account._id }).select('+tokenEncrypted')
  if (publicConnection(account, connection, 0).status !== 'connected') {
    throw ApiError.badRequest(`${account.label} is not connected to Flipkart. Open Connections and test it first.`)
  }
  const keys = keysOf(account)
  const { accessToken } = decrypt(connection.tokenEncrypted, env.CREDENTIALS_KEY)
  return { accountId: account._id, authorization: `Bearer ${accessToken}`, secrets: [keys.clientId, keys.clientSecret] }
}

/** The same for a call that changes listings. Refuses an account where changes are not allowed. */
export async function changingAccount(accountId) {
  const access = await connectedAccount(accountId)
  if (!(await FlipkartConnection.exists({ account: access.accountId, changesAllowed: true }))) {
    throw ApiError.badRequest('Price and stock changes are off for this store. Allow them in Connections first.')
  }
  return access
}

/** Allows or stops price and stock changes for one account. */
export async function allowChanges(accountId, allowed) {
  const { accountId: account } = allowed ? await connectedAccount(accountId) : { accountId: (await flipkartAccount(accountId, { active: false }))._id }
  await FlipkartConnection.updateOne({ account }, { $set: { changesAllowed: allowed } })
}

/** Forgets the token. The saved keys stay on the seller account until they are removed. */
export async function disconnect(accountId) {
  const account = await flipkartAccount(accountId, { active: false })
  await FlipkartConnection.updateOne(
    { account: account._id },
    { $set: { ...cleared, status: 'not_connected', message: null, keysSavedAt: null } },
  )
}

/** What the browser may see of an account's connection: never the keys or the token. */
export function publicConnection(account, connection, requests) {
  const keysSaved = Boolean(account.credentialsHint?.updatedAt)
  // Keys replaced or removed on Seller Accounts since the last test: that result no longer counts.
  const current = keysSaved && same(connection?.keysSavedAt, account.credentialsHint.updatedAt)
  const expired = current && connection.status === 'connected' && connection.tokenExpiresAt <= new Date()
  return {
    accountId: idOf(account),
    label: account.label,
    sellerId: account.sellerId,
    active: account.status === 'active',
    keysSaved,
    applicationIdHint: account.credentialsHint?.clientId || null,
    status: !current ? 'not_connected' : expired ? 'error' : connection.status,
    message: !current ? null : expired ? 'The connection has expired. Test it again to renew it.' : connection.message,
    listingCount: current ? connection.listingCount : null,
    moreListings: current ? connection.moreListings : false,
    tokenExpiresAt: current && !expired ? connection.tokenExpiresAt : null,
    lastTestedAt: current ? connection.lastTestedAt : null,
    changesAllowed: Boolean(current && !expired && connection.status === 'connected' && connection.changesAllowed),
    priceRefusedAt: current ? connection.priceRefusedAt : null,
    requestsLastHour: requests,
  }
}
