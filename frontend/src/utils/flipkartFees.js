// Flipkart bank settlement: what reaches your bank for one delivered order at a given selling price,
// after Flipkart's fees, 18% GST on those fees, and the TCS and TDS that Flipkart holds back.
// Flipkart does not publish its rate card; every seller sees their own in Seller Hub (it depends on the
// seller tier). So the numbers below are only starting values: the seller copies theirs in once, under
// Fee settings, and every result here is an estimate.

export const ZONES = [
  ['local', 'Local', 'same city'],
  ['zonal', 'Zonal', 'same region'],
  ['national', 'National', 'rest of India'],
]

export const DEFAULT_FEES = {
  // Sarees are fashion: Flipkart charges 0% commission on all fashion, at any price, since 8 July 2026.
  commissionPct: 0,
  // Fixed (closing) fee per order, by selling price. The last slab has no upper limit.
  fixedFee: [
    { upTo: 300, fee: 20 },
    { upTo: 500, fee: 25 },
    { upTo: 1000, fee: 35 },
    { upTo: null, fee: 60 },
  ],
  // Payment collection fee, as a % of the selling price.
  collectionPct: 2,
  // Shipping: the first 0.5 kg, then each further 0.5 kg (or part of it).
  shipping: {
    first: { local: 30, zonal: 45, national: 60 },
    extra: { local: 15, zonal: 20, national: 25 },
  },
  // Packed weight of one saree. Flipkart charges the higher of the real and the box-size weight.
  weightKg: 0.5,
  gstOnFeesPct: 18,
  // GST on the saree itself (5% for sarees). The selling price includes it; TCS and TDS are on the price without it.
  productGstPct: 5,
  tcsPct: 0.5,
  tdsPct: 0.1,
}

const num = (v, fallback) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : fallback
}
const round2 = (n) => Math.round(n * 100) / 100

/** Fee settings saved earlier (maybe partly, maybe from an older version) on top of the defaults. */
export function normaliseFees(saved) {
  const s = saved && typeof saved === 'object' ? saved : {}
  const d = DEFAULT_FEES
  const slabs = Array.isArray(s.fixedFee) && s.fixedFee.length ? s.fixedFee : d.fixedFee
  const fixedFee = slabs
    .map((x) => ({ upTo: x?.upTo === null || x?.upTo === '' || x?.upTo === undefined ? null : num(x.upTo, null), fee: num(x?.fee, 0) }))
    .sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity))
  if (fixedFee[fixedFee.length - 1].upTo !== null) fixedFee.push({ upTo: null, fee: fixedFee[fixedFee.length - 1].fee })
  const zones = (obj, def) => Object.fromEntries(ZONES.map(([z]) => [z, num(obj?.[z], def[z])]))
  return {
    commissionPct: num(s.commissionPct, d.commissionPct),
    fixedFee,
    collectionPct: num(s.collectionPct, d.collectionPct),
    shipping: { first: zones(s.shipping?.first, d.shipping.first), extra: zones(s.shipping?.extra, d.shipping.extra) },
    weightKg: num(s.weightKg, d.weightKg) || d.weightKg,
    gstOnFeesPct: num(s.gstOnFeesPct, d.gstOnFeesPct),
    productGstPct: num(s.productGstPct, d.productGstPct),
    tcsPct: num(s.tcsPct, d.tcsPct),
    tdsPct: num(s.tdsPct, d.tdsPct),
  }
}

/** The fixed fee for a selling price: the first slab whose limit the price is within. */
export function fixedFeeFor(price, fees) {
  return (fees.fixedFee.find((s) => s.upTo === null || price <= s.upTo) || fees.fixedFee[fees.fixedFee.length - 1]).fee
}

/** Shipping for one zone: the first 0.5 kg, then each further 0.5 kg or part of it. */
export function shippingFor(zone, fees, weightKg = fees.weightKg) {
  const halves = Math.max(1, Math.ceil(round2(weightKg) / 0.5 - 1e-9))
  return fees.shipping.first[zone] + (halves - 1) * fees.shipping.extra[zone]
}

/**
 * Bank settlement for one delivered order. Returns every line so the screen can show how it was worked out.
 * Null when there is no price yet.
 */
export function settlement(price, fees, zone = 'national') {
  const p = Number(price)
  if (!Number.isFinite(p) || p <= 0) return null
  const commission = (p * fees.commissionPct) / 100
  const fixed = fixedFeeFor(p, fees)
  const collection = (p * fees.collectionPct) / 100
  const shipping = shippingFor(zone, fees)
  const totalFees = commission + fixed + collection + shipping
  const gstOnFees = (totalFees * fees.gstOnFeesPct) / 100
  const taxable = p / (1 + fees.productGstPct / 100)
  const tcs = (taxable * fees.tcsPct) / 100
  const tds = (taxable * fees.tdsPct) / 100
  const bank = p - totalFees - gstOnFees - tcs - tds
  return {
    price: p,
    commission: round2(commission),
    fixed: round2(fixed),
    collection: round2(collection),
    shipping: round2(shipping),
    gstOnFees: round2(gstOnFees),
    tcs: round2(tcs),
    tds: round2(tds),
    bank: round2(bank),
  }
}

/**
 * The lowest whole-rupee selling price whose settlement in this zone is at least `target`.
 * Searched price by price because the fixed fee jumps at each slab, so a higher price can settle less.
 */
export function priceForSettlement(target, fees, zone = 'national') {
  const t = Number(target)
  if (!Number.isFinite(t) || t <= 0) return null
  for (let p = Math.max(1, Math.floor(t)); p <= 1000000; p++) {
    if (settlement(p, fees, zone).bank >= t) return p
  }
  return null
}
