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

// The seller Flipkart says the token belongs to, or null when the account has no active listings to tell from.
async function readSellerId(account, keys, token) {
  const r = await callFlipkart('productSearch', {
    accountId: account._id,
    authorization: `Bearer ${token.accessToken}`,
    body: { batchNo: 0, internalState: 'ACTIVE' },
    secrets: [keys.clientId, keys.clientSecret],
  })
  const sellerId = r.listingData?.find((l) => l?.sellerId)?.sellerId
  return sellerId ? String(sellerId) : null
}

// True while the account still has the keys a test started with (they can be replaced while Flipkart answers).
async function keysUnchanged(account) {
  const now = await SellerAccount.findById(account._id).select('credentialsHint')
  return same(now?.credentialsHint?.updatedAt, account.credentialsHint?.updatedAt)
}

const cleared = { tokenEncrypted: null, tokenExpiresAt: null, flipkartSellerId: null }

async function saveFailure(account, message) {
  await FlipkartConnection.updateOne(
    { account: account._id },
    { $set: { ...cleared, status: 'error', message, keysSavedAt: account.credentialsHint.updatedAt, lastTestedAt: new Date() } },
  )
}

async function saveConnected(account, token, flipkartSellerId) {
  const set = {
    status: 'connected',
    message: null,
    tokenEncrypted: encrypt({ accessToken: token.accessToken }, env.CREDENTIALS_KEY),
    tokenExpiresAt: token.expiresAt,
    keysSavedAt: account.credentialsHint.updatedAt,
    flipkartSellerId,
    lastTestedAt: new Date(),
  }
  await FlipkartConnection.updateOne({ account: account._id }, { $set: set })
}

/** Another account already connected to this Flipkart seller. A connection made with older keys doesn't count. */
async function otherAccountOf(flipkartSellerId, account) {
  const other = await FlipkartConnection.findOne({ flipkartSellerId, account: { $ne: account._id } }).populate('account', 'label credentialsHint')
  if (!other) return null
  if (other.account && same(other.keysSavedAt, other.account.credentialsHint?.updatedAt)) return other.account
  await FlipkartConnection.updateOne({ _id: other._id }, { $set: { ...cleared, status: 'not_connected' } })
  return null
}

const sameSeller = (label) => `Flipkart says these keys belong to the store already connected as ${label}. Sign in to this account's own Seller Dashboard and create its keys there.`

/**
 * Tests an account's keys: gets a token, then reads one page of listings to see that the keys work and whose they
 * are. Nothing is changed on Flipkart. The result is saved; a failed test is a result, not an error.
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
  let sellerId
  try {
    token = await requestToken(account, keys)
    sellerId = await readSellerId(account, keys, token)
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
  const other = sellerId && (await otherAccountOf(sellerId, account))
  if (other) {
    await saveFailure(account, sameSeller(other.label))
    return
  }
  try {
    await saveConnected(account, token, sellerId)
  } catch (err) {
    // Both accounts were tested at the same moment: the unique index lets only one have the seller.
    if (err?.code !== 11000) throw err
    await saveFailure(account, sameSeller('another account'))
  }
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
    flipkartSellerId: current ? connection.flipkartSellerId : null,
    tokenExpiresAt: current && !expired ? connection.tokenExpiresAt : null,
    lastTestedAt: current ? connection.lastTestedAt : null,
    requestsLastHour: requests,
  }
}
