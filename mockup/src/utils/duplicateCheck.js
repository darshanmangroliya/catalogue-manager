// Mock duplicate detection. Every check is per seller account: a listing in
// one account never blocks another account, even on the same marketplace.
// Phase 4 replaces this with real checks (SKU, listing ID, image hash, similarity).

export const DUP = {
  EXISTS: 'Already Exists',
  NEW: 'New Catalogue',
  POSSIBLE: 'Possible Duplicate',
}

const LIVE_STATUSES = ['Uploaded', 'Pending', 'Processing']

export function checkAccount({ catalogue, product, account, override }) {
  const listing = catalogue.listings.find((l) => l.accountId === account.id)
  const possible = catalogue.possibleMatches?.find((m) => m.accountId === account.id)

  let result
  if (listing && LIVE_STATUSES.includes(listing.status)) {
    const bySku = listing.sellerSku === product.sku
    result = {
      status: DUP.EXISTS,
      action: 'Block',
      matchedBy: listing.listingId
        ? bySku
          ? 'Internal SKU + Listing ID'
          : 'Marketplace Listing ID'
        : 'Internal SKU (upload in progress)',
      detail: listing.listingId
        ? `Listing ${listing.listingId} · seller SKU ${listing.sellerSku}`
        : `Earlier upload is ${listing.status.toLowerCase()} for SKU ${listing.sellerSku}`,
    }
  } else if (possible) {
    result = {
      status: DUP.POSSIBLE,
      action: 'Review',
      matchedBy: possible.reason,
      detail: `Similar to "${possible.matchedTitle}" (SKU ${possible.matchedSku})`,
      score: possible.score,
    }
  } else {
    result = {
      status: DUP.NEW,
      action: 'Allow',
      matchedBy: 'No match on SKU, listing ID or image hash',
      detail:
        listing && ['Failed', 'Rejected'].includes(listing.status)
          ? `Previous attempt ${listing.status.toLowerCase()}. Status reconciled, safe to retry.`
          : 'Not found in this account',
    }
  }

  if (override === 'duplicate') {
    return { ...result, status: DUP.EXISTS, action: 'Block', manual: true, matchedBy: 'Manually marked as duplicate' }
  }
  if (override === 'new') {
    return { ...result, status: DUP.NEW, action: 'Allow', manual: true, matchedBy: 'Manually verified as new' }
  }
  return result
}

export function runChecks({ catalogues, products, accounts, overrides = {} }) {
  const rows = []
  for (const catalogue of catalogues) {
    const product = products.find((p) => p.id === catalogue.productId)
    for (const account of accounts) {
      const key = `${catalogue.id}:${account.id}`
      rows.push({
        key,
        catalogue,
        product,
        account,
        ...checkAccount({ catalogue, product, account, override: overrides[key] }),
      })
    }
  }
  return rows
}
