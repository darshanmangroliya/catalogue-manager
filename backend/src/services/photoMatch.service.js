import net from 'node:net'
import sharp from 'sharp'
import env from '../config/env.js'
import PhotoFingerprint from '../models/PhotoFingerprint.js'
import { hammingDistance, perceptualHash } from './image.service.js'

// "Is this main photo the same picture as that one?"
// Two photos count as the same when they have the same link, or when they look the same:
//   - the shapes match (perceptual hash at most PHASH_LIMIT bits apart out of 64): same shot, same angle,
//     even after saving again, resizing, recompressing or a small crop, and
//   - the colours match: the photo is cut into a 4 × 4 grid and no square's colour differs by more than
//     COLOUR_LIMIT (out of 255) once an overall brightness or contrast change is evened out. So the same design in another colour,
//     shot in the same pose, is NOT the same photo, but a slightly brighter copy still is.
export const PHASH_LIMIT = 12
export const COLOUR_LIMIT = 12
const GRID = 4

/** Average colour of each square of a 4 × 4 grid, as 96 hex characters (16 squares × red, green, blue). */
export async function colourSignature(buffer) {
  const px = await sharp(buffer).rotate().flatten({ background: '#ffffff' }).removeAlpha().resize(GRID, GRID, { fit: 'fill' }).raw().toBuffer()
  return Buffer.from(px).toString('hex')
}

/** The fingerprint of one photo file: { phash, colour }. */
export async function fingerprintOf(buffer) {
  const [phash, colour] = await Promise.all([perceptualHash(buffer), colourSignature(buffer)])
  return { phash, colour }
}

/**
 * The biggest colour difference of any grid square, after taking out an overall brightness or contrast change
 * (for each of red, green and blue, the best straight-line fit of one photo's squares to the other's).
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
  return hammingDistance(a.phash, b.phash) <= PHASH_LIMIT && colourDistance(a.colour, b.colour) <= COLOUR_LIMIT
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
 * Fingerprints for a list of photo links: Map(url → { phash, colour } or null when unknown).
 * Known links come from the database; up to MAX_FETCHES_PER_CHECK unknown links are downloaded and saved.
 */
export async function fingerprintsFor(urls) {
  const wanted = [...new Set(urls.filter(Boolean))]
  const out = new Map(wanted.map((u) => [u, null]))
  if (!wanted.length) return out
  const known = await PhotoFingerprint.find({ url: { $in: wanted } }, { url: 1, phash: 1, colour: 1 }).lean()
  for (const k of known) out.set(k.url, { phash: k.phash, colour: k.colour })

  const missing = wanted.filter((u) => !out.get(u) && fetchable(u)).slice(0, MAX_FETCHES_PER_CHECK)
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
