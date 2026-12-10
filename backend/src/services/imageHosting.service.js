import crypto from 'node:crypto'
import env from '../config/env.js'
import AppSetting from '../models/AppSetting.js'
import ApiError from '../utils/ApiError.js'
import { decrypt, encrypt, mask } from './crypto.service.js'
import { processImage } from './image.service.js'
import { rememberPhoto } from './photoMatch.service.js'

// Photos for marketplace files must be public web links. They are uploaded to the user's own free
// Cloudinary account. Each photo is named after a fingerprint (sha256) of its file, so the same photo
// always gets the same link. What the photo looks like is saved too (photoMatch.service.js), so the duplicate
// check also spots the same main photo saved again, resized or slightly cropped.

const SETTING_ID = 'cloudinary'
const FOLDER = 'catalogue-manager'

export async function getCloudinaryConfig({ withSecret = false } = {}) {
  const doc = await AppSetting.findById(SETTING_ID).select(withSecret ? '+secretEncrypted' : '')
  if (!doc?.data?.cloudName) return null
  const out = { cloudName: doc.data.cloudName, apiKey: doc.data.apiKey, updatedAt: doc.updatedAt }
  if (withSecret) out.apiSecret = decrypt(doc.secretEncrypted, env.CREDENTIALS_KEY).apiSecret
  return out
}

export async function publicCloudinaryStatus() {
  const cfg = await getCloudinaryConfig()
  return cfg
    ? { configured: true, cloudName: cfg.cloudName, apiKeyHint: mask(cfg.apiKey), updatedAt: cfg.updatedAt }
    : { configured: false }
}

const sign = (params, secret) =>
  crypto
    .createHash('sha1')
    .update(Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&') + secret)
    .digest('hex')

/** Checks the keys with Cloudinary, then saves them. */
export async function saveCloudinaryConfig({ cloudName, apiKey, apiSecret }) {
  let res
  try {
    res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/usage`, {
      headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` },
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw ApiError.badRequest("Couldn't reach Cloudinary. Check your internet connection and try again.")
  }
  if (res.status === 401 || res.status === 404) {
    throw ApiError.badRequest('Cloudinary did not accept these keys. Copy the Cloud name, API Key and API Secret again from your Cloudinary dashboard.')
  }
  if (!res.ok) throw ApiError.badRequest(`Cloudinary answered with an error (${res.status}). Try again in a minute.`)
  await AppSetting.findByIdAndUpdate(
    SETTING_ID,
    { data: { cloudName, apiKey }, secretEncrypted: encrypt({ apiSecret }, env.CREDENTIALS_KEY) },
    { upsert: true },
  )
  return publicCloudinaryStatus()
}

export async function removeCloudinaryConfig() {
  await AppSetting.deleteOne({ _id: SETTING_ID })
}

/**
 * Uploads an already processed JPEG to the user's Cloudinary account under catalogue-manager/<sha256>.
 * The same photo always gets the same link. Returns the https link.
 */
export async function uploadJpeg(jpeg, sha256, label = 'photo') {
  const cfg = await getCloudinaryConfig({ withSecret: true })
  if (!cfg) {
    throw ApiError.badRequest('Photo uploads are not set up yet. Open Settings → Photo hosting and add your Cloudinary keys.')
  }
  const params = { overwrite: 'false', public_id: `${FOLDER}/${sha256.slice(0, 32)}`, timestamp: Math.floor(Date.now() / 1000) }
  const form = new FormData()
  form.append('file', new Blob([jpeg], { type: 'image/jpeg' }), 'photo.jpg')
  for (const [k, v] of Object.entries(params)) form.append(k, String(v))
  form.append('api_key', cfg.apiKey)
  form.append('signature', sign(params, cfg.apiSecret))
  let res
  try {
    res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image/upload`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(60000),
    })
  } catch {
    throw ApiError.badRequest(`${label}: couldn't reach Cloudinary. Check your internet connection and try again.`)
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.secure_url) {
    throw ApiError.badRequest(`${label}: Cloudinary refused the photo (${body.error?.message || res.status}).`)
  }
  return body.secure_url
}

/** A small (400 px wide) version of a Cloudinary photo link, made by Cloudinary on the fly. */
export function cloudThumbUrl(url) {
  return String(url).replace('/image/upload/', '/image/upload/c_limit,w_400,q_auto,f_auto/')
}

/** Processes one photo (checks, straightens, resizes) and uploads it. Returns its public link. */
export async function hostImage(buffer, originalName) {
  if (!(await getCloudinaryConfig())) {
    throw ApiError.badRequest('Photo uploads are not set up yet. Open Settings → Photo hosting and add your Cloudinary keys.')
  }
  const img = await processImage(buffer, originalName)
  const url = await uploadJpeg(img.full, img.sha256, originalName)
  await rememberPhoto(url, img.full)
  return { url, width: img.width, height: img.height, sha256: img.sha256, name: originalName }
}
