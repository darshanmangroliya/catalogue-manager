import SellerAccount from '../models/SellerAccount.js'
import AiListing from './models/AiListing.js'
import { aiStatus } from './providers/index.js'
import * as service from './service.js'
import ApiError from '../utils/ApiError.js'

const send = async (res, d, status = 200) => res.status(status).json({ listing: await service.toPublic(d) })

// GET /api/ai-listing/status
export async function status(_req, res) {
  res.json({ status: await aiStatus() })
}

// GET /api/ai-listing  — the latest ones, for "Earlier listings"
export async function list(_req, res) {
  const docs = await AiListing.find().select('photos content.titles.best content.meesho.productName content.flipkart.title updatedAt').sort({ updatedAt: -1 }).limit(30).lean()
  res.json({
    listings: docs.map((d) => ({
      id: String(d._id),
      name: d.content?.meesho?.productName || d.content?.flipkart?.title || d.content?.titles?.best || '',
      photo: d.photos?.[0]?.url || '',
      updatedAt: d.updatedAt,
    })),
  })
}

// GET /api/ai-listing/:id
export async function getOne(req, res) {
  await send(res, await service.findOr404(req.params.id))
}

// POST /api/ai-listing/analyse  { id?, photos: [{ url, role }], fresh? }
export async function analyse(req, res) {
  await send(res, await service.analyse(req.body, req.user))
}

// POST /api/ai-listing/:id/generate  { attributes, content, targets: ["titles", "flipkart.title", …], fresh? }
export async function generate(req, res) {
  await send(res, await service.generate(req.params.id, req.body))
}

// PUT /api/ai-listing/:id  — your edits, the marketplace and account picked, or a transfer to New Catalogue
export async function save(req, res) {
  const d = await service.findOr404(req.params.id)
  const { attributes, content, marketplace, accountId, transfer } = req.body
  if (attributes) d.attributes = attributes
  if (content) d.content = { ...d.content, ...content }
  if (marketplace !== undefined) d.marketplace = marketplace
  if (accountId !== undefined) d.account = accountId || null
  if (transfer) {
    const account = await SellerAccount.findById(transfer.accountId)
    if (account?.marketplace !== transfer.marketplace) throw ApiError.badRequest('Choose a seller account of this marketplace.')
    d.transfers = [...d.transfers, { draftId: transfer.draftId, marketplace: transfer.marketplace, account: account._id }].slice(-20)
  }
  await d.save()
  await send(res, d)
}

// DELETE /api/ai-listing/:id  — the photos stay in Cloudinary: a catalogue may use them
export async function remove(req, res) {
  await (await service.findOr404(req.params.id)).deleteOne()
  res.json({ ok: true })
}
