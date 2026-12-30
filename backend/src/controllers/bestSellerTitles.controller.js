import AppSetting from '../models/AppSetting.js'

// Titles of listings that sell well, pasted by the seller on New Catalogue ("Best seller style"). Only the order of
// their parts is used. Kept in the database, so every computer has them.
const ID = 'bestSellerTitles'

// GET /api/settings/best-seller-titles
export async function get(_req, res) {
  const doc = await AppSetting.findById(ID).lean()
  res.json({ titles: Array.isArray(doc?.data?.titles) ? doc.data.titles : [] })
}

// PUT /api/settings/best-seller-titles  { titles: ["Soft Silk Saree …", …] }
export async function save(req, res) {
  const doc = await AppSetting.findByIdAndUpdate(ID, { data: { titles: [...new Set(req.body.titles)] } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean()
  res.json({ titles: doc.data.titles })
}
