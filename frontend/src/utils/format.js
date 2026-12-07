export const formatINR = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })

export const formatDate = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export const formatDateTime = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return (
    d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) +
    ', ' +
    d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  )
}

export const discountPct = (price, mrp) => (mrp > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0)

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Accounts are shown by their store name; long names are shortened for small chips.
export const shortLabel = (account) => {
  const name = account.storeName || account.label || ''
  return name.length > 14 ? `${name.slice(0, 13)}…` : name
}
