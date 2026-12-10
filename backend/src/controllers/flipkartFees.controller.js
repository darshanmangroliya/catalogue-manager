import AppSetting from '../models/AppSetting.js'

// The seller's Flipkart rate card (fixed fee slabs, shipping by zone …) for the bank settlement estimate
// on New Catalogue. Saved once for the app; null until saved, so the screen uses its own defaults.
const ID = 'flipkartFees'

// GET /api/settings/flipkart-fees
export async function get(_req, res) {
  const doc = await AppSetting.findById(ID).lean()
  res.json({ fees: doc?.data && Object.keys(doc.data).length ? doc.data : null })
}

// PUT /api/settings/flipkart-fees
export async function save(req, res) {
  const doc = await AppSetting.findByIdAndUpdate(ID, { data: req.body }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean()
  res.json({ fees: doc.data })
}
