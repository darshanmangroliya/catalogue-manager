import crypto from 'node:crypto'

// AES-256-GCM encryption for seller account credentials.
// Stored format: "v1:<iv base64>:<auth tag base64>:<ciphertext base64>"
// GCM detects tampering: decrypting a modified value throws instead of returning garbage.

const ALGO = 'aes-256-gcm'
const VERSION = 'v1'

function keyFrom(hexKey) {
  const key = Buffer.from(hexKey, 'hex')
  if (key.length !== 32) throw new Error('Encryption key must be 32 bytes (64 hex characters).')
  return key
}

export function encrypt(plainObject, hexKey) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv(ALGO, keyFrom(hexKey), iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(plainObject), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':')
}

export function decrypt(payload, hexKey) {
  const [version, iv, tag, data] = String(payload).split(':')
  if (version !== VERSION || !iv || !tag || !data) throw new Error('Unrecognised encrypted value.')
  const decipher = crypto.createDecipheriv(ALGO, keyFrom(hexKey), Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  const plain = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()])
  return JSON.parse(plain.toString('utf8'))
}

// Shows only the first and last 2 characters, e.g. "ab••••yz". Short values are fully hidden.
export function mask(value) {
  if (!value) return null
  const s = String(value)
  if (s.length <= 6) return '••••••'
  return `${s.slice(0, 2)}••••${s.slice(-2)}`
}
