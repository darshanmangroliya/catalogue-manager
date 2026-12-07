import { publicCloudinaryStatus, removeCloudinaryConfig, saveCloudinaryConfig } from '../services/imageHosting.service.js'

// GET /api/settings/photo-hosting
export async function get(_req, res) {
  res.json({ photoHosting: await publicCloudinaryStatus() })
}
// PUT /api/settings/photo-hosting  { cloudName, apiKey, apiSecret }
export async function save(req, res) {
  res.json({ photoHosting: await saveCloudinaryConfig(req.body) })
}
// DELETE /api/settings/photo-hosting
export async function remove(_req, res) {
  await removeCloudinaryConfig()
  res.json({ photoHosting: { configured: false } })
}
