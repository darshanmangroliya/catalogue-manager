import AccountTemplateFile from '../models/AccountTemplateFile.js'
import CatalogueBatch from '../models/CatalogueBatch.js'
import SellerAccount from '../models/SellerAccount.js'

// Flipkart names each template it hands out C_<vertical>_<seller key>_<time>FK_REQ….xls, where the seller key
// is the account that downloaded it (e.g. C_sari_3c3bf9d5294d42cd_… and C_sari_c3496b2f539d4a81_… are two
// different sellers). Flipkart only takes a filled file back on that same account. On any other account it
// says “File upload failed. Please upload the same file that was downloaded from the seller portal from your
// account”. So the app must never fill one account's file with another account's template.

/** The seller key in a Flipkart template file name, lower case, or null when the name doesn't carry one. */
export function flipkartSellerKey(fileName) {
  const base = String(fileName || '').split(/[\\/]/).pop()
  const m = /^C_[^_]+_([0-9a-z]{6,})_/i.exec(base)
  return m ? m[1].toLowerCase() : null
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The Flipkart account a template file was downloaded on, going by the seller key in its name, or null when
 * that can't be told. Strongest first: an account whose seller ID is the key, then an account whose own template
 * copy (Fresh template box) carries it, then the account of the first catalogue made with a file carrying it.
 * The account being checked doesn't vouch for its own copy: that copy may be the wrong file.
 */
export async function ownerOf(fileName, { ignoreCopyOf = null } = {}) {
  const key = flipkartSellerKey(fileName)
  if (!key) return null
  const accounts = await SellerAccount.find({ marketplace: 'Flipkart' }).select('label sellerId')
  if (accounts.length < 2) return null
  const byId = new Map(accounts.map((a) => [String(a._id), a]))
  const bySellerId = accounts.find((a) => String(a.sellerId || '').trim().toLowerCase() === key)
  if (bySellerId) return bySellerId
  const copies = await AccountTemplateFile.find({ account: { $in: accounts.map((a) => a._id) } }).select('account fileName').sort({ updatedAt: -1 })
  const copy = copies.find((c) => flipkartSellerKey(c.fileName) === key && String(c.account) !== String(ignoreCopyOf || ''))
  if (copy) return byId.get(String(copy.account)) || null
  const first = await CatalogueBatch.findOne({
    marketplace: 'Flipkart',
    account: { $in: accounts.map((a) => a._id) },
    downloadName: new RegExp(`^C_[^_]+_${escapeRe(key)}_`, 'i'),
  }).select('account').sort({ createdAt: 1 })
  return first ? byId.get(String(first.account)) || null : null
}

/** Plain-language problem when `fileName` would fill `account`'s Flipkart file from another account's template. */
// as: 'copy' (its Fresh template box), 'shared' (no copy of its own: the main template), 'upload' (being added now)
export async function wrongAccountProblem(fileName, account, { as = 'copy' } = {}) {
  const owner = await ownerOf(fileName, { ignoreCopyOf: account._id })
  if (!owner || String(owner._id) === String(account._id)) return null
  const key = flipkartSellerKey(fileName)
  const which = {
    copy: `The template in ${account.label}'s Fresh template box`,
    shared: `${account.label} has no Flipkart template of its own yet. The shared one`,
    upload: 'This template',
  }[as]
  return `${which} (${fileName}) was downloaded on ${owner.label}'s Flipkart account (seller ${key}). Flipkart refuses it on ${account.label} with “Please upload the same file that was downloaded from the seller portal from your account”. Sign in to Seller Hub as ${account.label}, download a fresh Sari template there, and drop it in the Fresh template box next to ${account.label}.`
}
