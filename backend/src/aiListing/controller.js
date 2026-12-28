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

// GET /api/ai-listing/:id
export async function getOne(req, res) {
  await send(res, await service.findOr404(req.params.id))
}

// POST /api/ai-listing/analyse  { id?, photos: [{ url, role }], fresh? }
export async function analyse(req, res) {
  await send(res, await service.analyse(req.body, req.user))
}

// POST /api/ai-listing/analyse/prompt and /:id/generate/prompt — the same request as text, for another AI
export async function analysePrompt(req, res) {
  res.json({ prompt: service.analyseByHand(req.body) })
}
export async function generatePrompt(req, res) {
  res.json({ prompt: await service.generateByHand(req.params.id, req.body) })
}

// POST /api/ai-listing/:id/generate  { attributes, content, targets: ["titles", "flipkart.title", …], fresh? }
export async function generate(req, res) {
  await send(res, await service.generate(req.params.id, req.body))
}

// PUT /api/ai-listing/:id  — your edits, and where the text was used
export async function save(req, res) {
  const d = await service.findOr404(req.params.id)
  const { attributes, content, transfers } = req.body
  if (attributes) d.attributes = attributes
  if (content) d.content = { ...d.content, ...content }
  if (transfers?.length) {
    const accounts = await SellerAccount.find({ _id: { $in: transfers.map((t) => t.accountId) } }).select('marketplace').lean()
    if (transfers.some((t) => accounts.find((a) => String(a._id) === t.accountId)?.marketplace !== t.marketplace)) throw ApiError.badRequest('Choose a seller account of this marketplace.')
    d.transfers = [...d.transfers, ...transfers.map((t) => ({ marketplace: t.marketplace, account: t.accountId }))].slice(-20)
  }
  await d.save()
  await send(res, d)
}
