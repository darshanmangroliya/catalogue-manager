import net from 'node:net'
import sharp from 'sharp'
import env from '../config/env.js'
import PhotoFingerprint from '../models/PhotoFingerprint.js'
import { hammingDistance, perceptualHash } from './image.service.js'

// "Is this main photo the same picture as that one?"
// Two photos count as the same when they have the same link, or when they look the same:
//   - the shapes match (perceptual hash at most PHASH_LIMIT bits apart out of 64): same shot, same angle,
//     even after saving again, resizing, recompressing or a small crop, and
//   - the colours match (tonesDistance): the photo's pixels are sorted by lightness, by red-against-green and
//     by yellow-against-blue, and the two photos' sorted lists must line up. A recompressed, resized, slightly
//     cropped or slightly brighter copy lines up; the same pose in another colour does not, even for two dark
//     colours such as navy and black, because every navy pixel is bluer than the matching black one.
//     Sorting (rather than comparing squares of the picture) means a crop that moves the picture a little
//     doesn't count as a colour change, and a coloured area that fills only part of the frame still does.
export const PHASH_LIMIT = 12
// Allowed gap between the two sorted lists: lightness (0–255), and colour as a fixed part plus a share of how
// colourful the pixel is (a brighter copy makes colourful pixels a little more colourful).
export const LIGHTNESS_LIMIT = 18
export const CHROMA_LIMIT = 9
export const CHROMA_SHARE = 0.1
// The older 4 × 4 colour grid, still read for fingerprints saved before `tones` existed.
export const COLOUR_LIMIT = 12
const GRID = 4
const SIDE = 64 // pixels are sorted from a 64 × 64 copy
const STEPS = 32 // 31 points along each sorted list (every 1/32)

/** Average colour of each square of a 4 × 4 grid, as 96 hex characters (16 squares × red, green, blue). */
export async function colourSignature(buffer) {
  const px = await sharp(buffer).rotate().flatten({ background: '#ffffff' }).removeAlpha().resize(GRID, GRID, { fit: 'fill' }).raw().toBuffer()
  return Buffer.from(px).toString('hex')
}

/**
 * The photo's colours as three sorted lists (lightness, red − green, yellow − blue), 31 points each, stored as
 * 93 bytes (186 hex characters): each value halved and moved up by 128 so it fits in a byte.
 */
export async function toneSignature(buffer) {
  const px = await sharp(buffer).rotate().flatten({ background: '#ffffff' }).removeAlpha().resize(SIDE, SIDE, { fit: 'fill' }).raw().toBuffer()
  const n = px.length / 3
  const light = new Float64Array(n)
  const rg = new Float64Array(n)
  const yb = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const r = px[i * 3]
    const g = px[i * 3 + 1]
    const b = px[i * 3 + 2]
    light[i] = 0.299 * r + 0.587 * g + 0.114 * b
    rg[i] = r - g
    yb[i] = (r + g) / 2 - b
  }
  const out = []
  for (const list of [light, rg, yb]) {
    list.sort()
    for (let k = 1; k < STEPS; k++) {
      const v = list[Math.min(n - 1, Math.floor((k * n) / STEPS))]
      out.push(Math.max(0, Math.min(255, Math.round(v / 2) + 128)))
    }
  }
  return Buffer.from(out).toString('hex')
}

/** The fingerprint of one photo file: { phash, colour, tones }. */
export async function fingerprintOf(buffer) {
  const [phash, colour, tones] = await Promise.all([perceptualHash(buffer), colourSignature(buffer), toneSignature(buffer)])
  return { phash, colour, tones }
}

/**
 * How far apart two photos' colours are: the biggest gap between their sorted lists, as a share of what is
 * allowed (1 = just at the limit, above 1 = a different colour). Infinity when either is missing.
 * Each point only has to fall within the other list's range from SLACK steps before to SLACK steps after, so a crop or resize that changes how much of the
 * picture one flat colour fills (say the background) doesn't count as a colour change. An overall brightness
 * change of up to BRIGHTNESS_SHIFT is taken out of the lightness list first.
 */
const SLACK = 2
export const BRIGHTNESS_SHIFT = 10
export function tonesDistance(a, b) {
  const x = Buffer.from(a || '', 'hex')
  const y = Buffer.from(b || '', 'hex')
  const per = STEPS - 1
  if (x.length !== 3 * per || y.length !== x.length) return Infinity
  const val = (buf, i) => (buf[i] - 128) * 2
  const shifts = []
  for (let i = 0; i < per; i++) shifts.push(val(y, i) - val(x, i))
  shifts.sort((p, q) => p - q)
  const shift = Math.max(-BRIGHTNESS_SHIFT, Math.min(BRIGHTNESS_SHIFT, shifts[per >> 1]))
  // Both ways round, so neither photo's sorted list can hide a colour the other doesn't have.
  const oneWay = (from, to, fromShift) => {
    let worst = 0
    for (let list = 0; list < 3; list++) {
      for (let k = 0; k < per; k++) {
        const p = val(from, list * per + k) + (list === 0 ? fromShift : 0)
        // The range the other list covers around this point (it is sorted, so its ends are enough).
        const lo = val(to, list * per + Math.max(0, k - SLACK))
        const hi = val(to, list * per + Math.min(per - 1, k + SLACK))
        const q = Math.min(hi, Math.max(lo, p))
        const limit = list === 0 ? LIGHTNESS_LIMIT : CHROMA_LIMIT + CHROMA_SHARE * Math.max(Math.abs(p), Math.abs(q))
        worst = Math.max(worst, Math.abs(p - q) / limit)
      }
    }
    return worst
  }
  return Math.max(oneWay(x, y, shift), oneWay(y, x, -shift))
}

/**
 * The biggest colour difference of any grid square, after taking out an overall brightness or contrast change
 * (for each of red, green and blue, the best straight-line fit of one photo's squares to the other's).
 * Only used for fingerprints saved before `tones` existed.
 */
export function colourDistance(a, b) {
  const x = Buffer.from(a, 'hex')
  const y = Buffer.from(b, 'hex')
  if (x.length !== y.length || !x.length) return Infinity
  let max = 0
  for (let c = 0; c < 3; c++) {
    const xs = []
    const ys = []
    for (let i = c; i < x.length; i += 3) {
      xs.push(x[i])
      ys.push(y[i])
    }
    const n = xs.length
    const mx = xs.reduce((s, v) => s + v, 0) / n
    const my = ys.reduce((s, v) => s + v, 0) / n
    let sxy = 0
    let sxx = 0
    for (let i = 0; i < n; i++) {
      sxy += (xs[i] - mx) * (ys[i] - my)
      sxx += (xs[i] - mx) ** 2
    }
    // Only a mild change counts as "brightness": between 0.8× and 1.25× contrast.
    const gain = sxx ? Math.min(1.25, Math.max(0.8, sxy / sxx)) : 1
    for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(ys[i] - (my + gain * (xs[i] - mx))))
  }
  return max
}

/** True when two fingerprints are the same picture (same shot and same colours). */
export function samePhoto(a, b) {
  if (!a || !b) return false
  if (hammingDistance(a.phash, b.phash) > PHASH_LIMIT) return false
  if (a.tones && b.tones) return tonesDistance(a.tones, b.tones) <= 1
  return colourDistance(a.colour, b.colour) <= COLOUR_LIMIT
}

// "Looks close": not the same picture, but a near shot of the same saree (same view, a little moved or posed
// differently). Marketplaces (Flipkart's "matches an existing product of yours") may call two listings whose main
// photos look this close the same product, so it is a warning, never a block.
export const LOOKALIKE_PHASH_LIMIT = 20
export const LOOKALIKE_TONES_LIMIT = 1.6
export function lookalikePhoto(a, b) {
  if (!a || !b) return false
  if (hammingDistance(a.phash, b.phash) > LOOKALIKE_PHASH_LIMIT) return false
  if (a.tones && b.tones) return tonesDistance(a.tones, b.tones) <= LOOKALIKE_TONES_LIMIT
  return colourDistance(a.colour, b.colour) <= COLOUR_LIMIT * 1.5
}

/** Saves the fingerprint of a photo the app just uploaded, so it never has to be downloaded again. */
export async function rememberPhoto(url, buffer) {
  const fp = await fingerprintOf(buffer)
  await PhotoFingerprint.updateOne({ url }, { $set: { url, ...fp } }, { upsert: true })
  return fp
}

// ---- Photos typed in as links ----------------------------------------------------------------------------
// A link the app didn't upload (or uploaded before fingerprints existed) is downloaded once to work out its
// fingerprint. Only public https links are fetched; anything else is compared by its link only.

const MAX_BYTES = 20 * 1024 * 1024
const MAX_FETCHES_PER_CHECK = 40

function fetchable(url) {
  let u
  try {
    u = new URL(url)
  } catch {
    return false
  }
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  return u.protocol === 'https:' && !net.isIP(host) && host !== 'localhost' && !/\.(local|internal|localhost)$/.test(host)
}

async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'follow' })
  if (!res.ok) return null
  if (Number(res.headers.get('content-length')) > MAX_BYTES) return null
  const buf = Buffer.from(await res.arrayBuffer())
  return buf.length > MAX_BYTES ? null : buf
}

// Tests replace the downloader; in tests nothing is downloaded unless they do.
let downloader = env.NODE_ENV === 'test' ? async () => null : download
export function setPhotoDownloader(fn) {
  downloader = fn
}

/**
 * Fingerprints for a list of photo links: Map(url → { phash, colour, tones } or null when unknown).
 * Known links come from the database; up to MAX_FETCHES_PER_CHECK unknown links are downloaded and saved.
 */
export async function fingerprintsFor(urls) {
  const wanted = [...new Set(urls.filter(Boolean))]
  const out = new Map(wanted.map((u) => [u, null]))
  if (!wanted.length) return out
  const known = await PhotoFingerprint.find({ url: { $in: wanted } }, { url: 1, phash: 1, colour: 1, tones: 1 }).lean()
  for (const k of known) out.set(k.url, { phash: k.phash, colour: k.colour, tones: k.tones || '' })

  // Unknown links, and links saved before `tones` existed (worked out again so they get the better colour check).
  const missing = wanted.filter((u) => !out.get(u)?.tones && fetchable(u)).slice(0, MAX_FETCHES_PER_CHECK)
  for (let i = 0; i < missing.length; i += 4) {
    await Promise.all(
      missing.slice(i, i + 4).map(async (url) => {
        try {
          const buf = await downloader(url)
          if (buf) out.set(url, await rememberPhoto(url, buf))
        } catch {
          // Not reachable or not an image: this link is compared by its link only.
        }
      }),
    )
  }
  return out
}
